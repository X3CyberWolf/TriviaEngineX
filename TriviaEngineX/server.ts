import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type { GameRoom, Player, ClientMessage, ServerMessage, AnswerRecord, Quiz, Team, Competitor } from './src/types/quiz.js';
import { recordAnswer, recordMisses, rememberRound, restoreRound, hasRoundSnapshot } from './src/server/roundScoring.js';
import { BOT_NAMES, FUN_AVATARS } from './src/data/playerOptions.js';
import { publicPlayer, roomSnapshot, diffRoom } from './src/server/roomSnapshot.js';
import { installLobbyMusic } from './src/server/lobbyMusic.js';
import { installQuestionImages } from './src/server/questionImages.js';
import { validQuiz } from './src/server/validateQuiz.js';
import { rankedEntries, startIssue, teamForPlayer } from './src/utils/teams.js';
import { changePair, chooseOption, closeTeamRound, discardTeamRound, currentTurn, lockOption, matchReport, openTeamRound,
  pairRemaining, pairBots, splitBotTeam, removeLobbyMember, resetTeams, setMode, singleTeam } from './src/server/teams.js';
import { orderQuiz } from './src/utils/quizSections.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const portArgument = process.argv.indexOf('--port');
const PORT = Number(process.env.PORT ?? (portArgument >= 0 ? process.argv[portArgument + 1] : 3000));
const app = express();
app.disable('x-powered-by');
let questionImages: Awaited<ReturnType<typeof installQuestionImages>>;
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 * 1024, perMessageDeflate: false });
const rooms = new Map<string, GameRoom>();
interface ClientMeta {
  roomCode?: string;
  playerId?: string;
  isHost?: boolean;
  token?: string;
  alive: boolean;
  compact?: boolean;
}
const lastSnapshots = new WeakMap<WebSocket, GameRoom>();
const socketMeta = new Map<WebSocket, ClientMeta>();
const roomClients = new Map<string, Set<WebSocket>>();
const sessions = new Map<string, Omit<ClientMeta, 'alive'>>();
const sessionSockets = new Map<string, WebSocket>();
const pendingBotPicks = new WeakMap<GameRoom, Map<string, { option: number; fixedTarget: boolean }>>();
const botTimers = new Map<string, NodeJS.Timeout[]>();
const questionTimers = new Map<string, NodeJS.Timeout>();
const revealTimers = new Map<string, NodeJS.Timeout>();
const lastActivity = new Map<string, number>();
const progressTimers = new Map<string, NodeJS.Timeout>();
const rapidTimers = new Map<string, NodeJS.Timeout>();
let musicStore: Awaited<ReturnType<typeof installLobbyMusic>>;

function send(ws: WebSocket, message: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...message, serverNow: Date.now() }));
}

function broadcast(code: string, message: ServerMessage, hostMessage?: ServerMessage) {
  // Encode once per audience; host music details never reach player devices.
  const serverNow = Date.now();
  const encoded = JSON.stringify({ ...message, serverNow });
  const hostEncoded = hostMessage ? JSON.stringify({ ...hostMessage, serverNow }) : encoded;
  for (const ws of roomClients.get(code) ?? []) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    // Drop broken connections rather than queueing unlimited state on a slow phone.
    if (ws.bufferedAmount > 4 * 1024 * 1024) {
      ws.terminate();
      continue;
    }
    ws.send(socketMeta.get(ws)?.isHost ? hostEncoded : encoded);
  }
}

function notifyTeam(room: GameRoom, team: Team) {
  const turn = currentTurn(room, team);
  if (!turn) return;
  for (const client of roomClients.get(room.code) ?? []) {
    const id = socketMeta.get(client)?.playerId;
    if (id && team.memberIds.includes(id)) send(client, { type: 'TEAM_TURN', turn });
  }
}

function finalPlayer(room: GameRoom, player: Player): Player {
  const team = teamForPlayer(room, player.id);
  return team ? { ...player, answerHistory: team.answerHistory } : player;
}

function updateRoom(code: string) {
  const room = rooms.get(code);
  if (!room) return;
  const playerSnapshot = structuredClone(roomSnapshot(room)), hostSnapshot = structuredClone(roomSnapshot(room, true));
  const encodings = new Map<GameRoom, Map<GameRoom | undefined, string>>();
  for (const ws of roomClients.get(code) ?? []) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (ws.bufferedAmount > 4 * 1024 * 1024) { ws.terminate(); continue; }
    const meta = socketMeta.get(ws), snapshot = meta?.isHost ? hostSnapshot : playerSnapshot;
    const previous = meta?.compact ? lastSnapshots.get(ws) : undefined;
    let cache = encodings.get(snapshot); if (!cache) encodings.set(snapshot, cache = new Map());
    let encoded = cache.get(previous);
    if (!encoded) {
      if (!previous || previous.code !== code) encoded = JSON.stringify({type:'ROOM_UPDATED',room:snapshot,serverNow:Date.now()});
      else {
        encoded = JSON.stringify({type:'ROOM_PATCH',...diffRoom(previous,snapshot),serverNow:Date.now()});
      }
      cache.set(previous, encoded);
    }
    ws.send(encoded);
    // All connections in one audience share a single immutable snapshot.
    lastSnapshots.set(ws, snapshot);

  }
  // Only a player's own final history is sent to their device, once at the podium.
  if (room.status === 'PODIUM') {
    for (const ws of roomClients.get(code) ?? []) {
      const id = socketMeta.get(ws)?.playerId;
      if (id && room.players[id]) send(ws, { type: 'SELF_UPDATED', player: finalPlayer(room, room.players[id]) });
    }
  }
}

function attach(ws: WebSocket, meta: ClientMeta, code: string) {
  if (meta.roomCode && meta.roomCode !== code) detach(ws, meta);
  lastSnapshots.delete(ws);
  meta.roomCode = code;
  let clients = roomClients.get(code);
  if (!clients) roomClients.set(code, clients = new Set());
  clients.add(ws);
  if (meta.token) {
    sessions.set(meta.token, { roomCode: code, playerId: meta.playerId, isHost: meta.isHost, token: meta.token });
    sessionSockets.set(meta.token, ws);
  }
  lastActivity.set(code, Date.now());
}

function detach(ws: WebSocket, meta: ClientMeta) {
  if (!meta.roomCode) return;
  roomClients.get(meta.roomCode)?.delete(ws);
  // An older socket closing must not disconnect a session that already resumed.
  if (meta.token && sessionSockets.get(meta.token) !== ws) return;
  const room = rooms.get(meta.roomCode);
  if (room && meta.playerId && room.players[meta.playerId]) {
    room.players[meta.playerId].connected = false;
    broadcast(room.code, { type: 'PLAYER_CONNECTION', playerId: meta.playerId, connected: false });
    const team = teamForPlayer(room, meta.playerId);
    if (team) {
      team.connected = team.memberIds.some(id => room.players[id]?.connected);
      if (room.status === 'QUESTION') { notifyTeam(room, team); checkAllAnswered(room); }
      if (room.status === 'LOBBY') updateRoom(room.code);
    }
  }
  if (meta.token) sessionSockets.delete(meta.token);
}

function validBotTarget(target: number, count: number) {
  return Number.isInteger(target) && target >= 0 && target <= count;
}

function generateRoomCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code: string;
  do { code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (rooms.has(code));
  return code;
}

function clearQuestionTimers(code: string) {
  clearTimeout(rapidTimers.get(code)); rapidTimers.delete(code);
  clearTimeout(progressTimers.get(code));
  progressTimers.delete(code);
  for (const timer of botTimers.get(code) ?? []) clearTimeout(timer);
  botTimers.delete(code);
  clearTimeout(questionTimers.get(code));
  questionTimers.delete(code);
  clearTimeout(revealTimers.get(code));
  revealTimers.delete(code);
}

function progress(room: GameRoom) {
  // A burst of answers needs one host counter update, never a delay to scoring.
  if (progressTimers.has(room.code)) return;
  progressTimers.set(room.code, setTimeout(() => {
    progressTimers.delete(room.code);
    if (rooms.get(room.code) !== room || room.status !== 'QUESTION') return;
    const answeredCount = room.teams ? room.answeredCount : Object.keys(room.answers).length;
    const encoded = JSON.stringify({ type: 'ANSWER_PROGRESS', answeredCount,
      questionIndex: room.currentQuestionIndex, startedAt: room.questionStartedAt });
    for (const ws of roomClients.get(room.code) ?? []) {
      if (socketMeta.get(ws)?.isHost && ws.readyState === WebSocket.OPEN) ws.send(encoded);
    }
  }, 50));
}


function rankCompetitors(room: GameRoom) {
  const sorted = rankedEntries(room);
  sorted.forEach((player, index) => { if (player.answersCount) player.rank = index + 1; else delete player.rank; });
  return sorted;
}

function submitBotPick(room: GameRoom, bot: Player, option: number) {
  const elapsed = Math.max(1, Math.min(room.timeLimit * 1000, Date.now() - room.questionStartedAt));
  const team = teamForPlayer(room, bot.id);
  if (team) {
    const turn = currentTurn(room, team);
    if (!turn || turn.locked || turn.captainId !== bot.id) return;
    const question = room.quiz.questions[room.currentQuestionIndex];
    const wrong = question.options.map((_, i) => i).filter(i => i !== question.correctOptionIndex);
    for (const id of team.memberIds) {
      if (id === bot.id || !room.players[id]?.isSimulated) continue;
      const suggestion = Math.random() < 0.75 ? question.correctOptionIndex : wrong[Math.floor(Math.random() * wrong.length)];
      chooseOption(room, team, id, suggestion, elapsed);
    }
    chooseOption(room, team, bot.id, option, elapsed);
    lockOption(room, team, bot.id, option, elapsed);
  } else recordAnswer(room, bot, option, elapsed);
}

function revealQuestion(code: string) {
  const room = rooms.get(code);
  if (!room || room.status !== 'QUESTION') return;
  clearQuestionTimers(code);
  // Fixed targets still count when the host reveals before a simulated response timer fires.
  for (const [id, pick] of pendingBotPicks.get(room) ?? []) {
    if (pick.fixedTarget && room.players[id]?.isSimulated) submitBotPick(room, room.players[id], pick.option);
  }
  pendingBotPicks.delete(room);
  room.status = 'REVEAL';
  if (room.teams) closeTeamRound(room, (team, option, elapsed) => recordAnswer(room, team, option, elapsed));
  recordMisses(room);
  rankCompetitors(room);
  updateRoom(code);
  scheduleRapid(room);
}

function allAnswered(room: GameRoom) {
  if (room.teams) {
    const active = Object.values(room.teams).filter(team => team.memberIds.some(id => room.players[id]?.connected));
    return active.length > 0 && active.every(team => currentTurn(room, team)?.locked);
  }
  const active = Object.values(room.players).filter(player => player.connected || player.isSimulated);
  return active.length > 0 && active.every(player => room.answers[player.id]);
}

function checkAllAnswered(room: GameRoom) {
  if (!room.settings.autoAdvanceCountdown || revealTimers.has(room.code)) return;
  if (allAnswered(room)) {
    const startedAt = room.questionStartedAt;
    revealTimers.set(room.code, setTimeout(() => {
      revealTimers.delete(room.code);
      if (rooms.get(room.code)?.questionStartedAt === startedAt && allAnswered(room)) revealQuestion(room.code);
    }, room.settings.rapidFire ? 150 : 1200));
  }
}

function startQuestion(room: GameRoom, index: number) {
  clearQuestionTimers(room.code);
  const question = room.quiz.questions[index];
  if (!question) return;
  room.currentQuestionIndex = index;
  room.status = 'QUESTION';
  delete room.voidReason;
  rememberRound(room);
  const readyMs = question.imageUrl ? 1500 : 0;
  room.questionStartedAt = Date.now() + readyMs;
  room.timeLimit = question.timeLimit;
  room.answers = {};
  if (room.teams) openTeamRound(room);
  updateRoom(room.code);
  for (const team of Object.values(room.teams ?? {})) notifyTeam(room, team);
  // Server deadlines keep the game moving when the host's tab is backgrounded.
  questionTimers.set(room.code, setTimeout(() => revealQuestion(room.code), question.timeLimit * 1000 + readyMs));
  const startedAt = room.questionStartedAt;
  const timers: NodeJS.Timeout[] = [];
  const pending = new Map<string, { option: number; fixedTarget: boolean }>();
  pendingBotPicks.set(room, pending);
  for (const bot of Object.values(room.players).filter(p => p.isSimulated)) {
    const team = teamForPlayer(room, bot.id);
    if (team && currentTurn(room, team)?.captainId !== bot.id) continue;
    const minDelay = Math.min(1200, question.timeLimit * 100);
    const maxDelay = Math.max(minDelay, question.timeLimit * 1000 - 100);
    const delay = Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
    const wrong = question.options.map((_, i) => i).filter(i => i !== question.correctOptionIndex);
    const target = (team?.memberIds.length === 2 ? team.botCorrectTarget : bot.botCorrectTarget) ?? room.settings.botCorrectTarget;
    const entry = team ?? bot;
    const remaining = room.quiz.questions.length - index;
    // Sampling without replacement guarantees the target over a complete quiz.
    const chance = target === undefined ? 0.75 : (target - (entry.correctAnswersCount ?? 0)) / remaining;
    const option = Math.random() < chance ? question.correctOptionIndex : wrong[Math.floor(Math.random() * wrong.length)];
    pending.set(bot.id, { option, fixedTarget: target !== undefined });
    timers.push(setTimeout(() => {
      if (room.status === 'QUESTION' && room.questionStartedAt === startedAt && room.players[bot.id] === bot && pending.delete(bot.id)) {
        submitBotPick(room, bot, option);
        progress(room); checkAllAnswered(room);
      }
    }, delay + readyMs));
  }
  botTimers.set(room.code, timers);
}

function advanceToQuestion(room: GameRoom, index: number) {
  const question = room.quiz.questions[index];
  if (!question) { showPodium(room); return; }
  const section = room.quiz.sections?.find(section => section.id === question.sectionId);
  if (section && (index === 0 || room.quiz.questions[index - 1].sectionId !== section.id)) {
    clearQuestionTimers(room.code);
    room.currentQuestionIndex = index; room.questionStartedAt = 0; room.timeLimit = question.timeLimit;
    room.answers = {}; delete room.answeredCount; room.status = 'SECTION_INTRO';
    updateRoom(room.code);
  } else startQuestion(room, index);
}

function scheduleRapid(room: GameRoom) {
  clearTimeout(rapidTimers.get(room.code)); rapidTimers.delete(room.code);
  if (!room.settings.rapidFire || room.rapidPaused || room.status !== 'REVEAL') return;
  rapidTimers.set(room.code, setTimeout(() => {
    rapidTimers.delete(room.code);
    if (room.status !== 'REVEAL' || room.rapidPaused) return;
    const next = room.currentQuestionIndex + 1;
    if (next >= room.quiz.questions.length) showPodium(room);
    else if (next % 3 === 0) { room.status = 'LEADERBOARD'; updateRoom(room.code); }
    else advanceToQuestion(room, next);
  }, 2000));
}

function showPodium(room: GameRoom) {
  clearQuestionTimers(room.code);
  const alreadyFinished = room.status === 'PODIUM';
  room.status = 'PODIUM';
  const players = rankCompetitors(room);
  if (!alreadyFinished) {
    room.series ??= { matches: [] };
    room.series.matches.push({ title: room.quiz.title, standings: players.filter(p => p.answersCount > 0).map((p, i, all) => ({ id: p.id, nickname: p.nickname, score: p.score, placementPoints: all.length - i })) });
  }
  const count = players.length || 1;
  const answers = players.reduce((sum, p) => sum + p.answersCount, 0);
  room.roomAverages = {
    avgScore: Math.round(players.reduce((sum, p) => sum + p.score, 0) / count),
    avgAccuracy: answers ? Math.round(players.reduce((sum, p) => sum + (p.correctAnswersCount || 0), 0) / answers * 100) : 0,
    avgResponseTimeMs: answers ? Math.round(players.reduce((sum, p) => sum + p.totalAnswerTimeMs, 0) / answers) : 0,
  };
  updateRoom(room.code);
}

wss.on('connection', (ws) => {
  const meta: ClientMeta = { alive: true };
  socketMeta.set(ws, meta);
  ws.on('pong', () => { meta.alive = true; });
  ws.on('error', () => {});
  ws.on('message', async data => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      if (!msg || typeof msg.type !== 'string') return;
      if (meta.token && sessionSockets.get(meta.token) !== ws) return;
      if (meta.roomCode) lastActivity.set(meta.roomCode, Date.now());
      if (msg.type.startsWith('HOST_') && msg.type !== 'HOST_CREATE_ROOM' &&
          (!meta.isHost || !('roomCode' in msg) || meta.roomCode !== msg.roomCode)) {
        send(ws, { type: 'ERROR', message: 'Only the host can control this room.' });
        return;
      }
      switch (msg.type) {
        case 'ENABLE_COMPACT': { meta.compact = true; break; }
        case 'TIME_SYNC': {
          if (Number.isFinite(msg.clientSentAt)) send(ws, { type: 'TIME_SYNC', clientSentAt: msg.clientSentAt, serverReceivedAt: Date.now() });
          break;
        }
        case 'HOST_CREATE_ROOM': {
          if (!validQuiz(msg.quiz)) {
            send(ws, { type: 'ERROR', message: 'Check your sections, questions and audio settings. Bonus questions need 5,000–10,000 points.' });
            return;
          }
          const botTarget = msg.settings?.botCorrectTarget;
          if (botTarget != null && !validBotTarget(botTarget, msg.quiz.questions.length)) {
            send(ws, { type: 'ERROR', message: 'The fill bot target must be a whole number within the quiz length.' }); return;
          }
          const code = generateRoomCode();
          let preparedQuiz: Quiz;
          try { preparedQuiz = await questionImages.prepareQuiz(code, orderQuiz(msg.quiz)); }
          catch (error) { questionImages.removeRoom(code); send(ws, { type: 'ERROR', message: error instanceof Error ? error.message : 'Quiz media could not be prepared.' }); return; }
          if (ws.readyState !== WebSocket.OPEN) { questionImages.removeRoom(code); return; }
          const previousToken = meta.token;
          detach(ws, meta);
          if (previousToken) { sessions.delete(previousToken); sessionSockets.delete(previousToken); }
          const room: GameRoom = {
            code, quiz: preparedQuiz, status: 'LOBBY', currentQuestionIndex: -1,
            questionStartedAt: 0, timeLimit: msg.quiz.questions[0].timeLimit,
            players: {}, answers: {}, maxPlayers: 60, createdAt: Date.now(),
            lobbyMusic: null, lobbyMusicPlaying: false,
            settings: { botCorrectTarget: botTarget ?? undefined, speedScoring: msg.settings?.speedScoring ?? true,
              streakBonus: msg.settings?.streakBonus ?? true,
              autoAdvanceCountdown: msg.settings?.autoAdvanceCountdown ?? true },
          };
          const mode = msg.settings?.mode;
          setMode(room, mode === 'duo' || mode === 'mixed' ? mode : 'classic');
          rooms.set(code, room);
          meta.roomCode = undefined;
          meta.playerId = undefined;
          meta.isHost = true;
          meta.token = randomUUID();
          attach(ws, meta, code);
          send(ws, { type: 'ROOM_CREATED', roomCode: code, room: roomSnapshot(room, true), resumeToken: meta.token, hostToken: meta.token });
          break;
        }
        case 'RESUME_SESSION': {
          const session = sessions.get(msg.token);
          const room = session?.roomCode && rooms.get(session.roomCode);
          if (!session || !room || (session.playerId && !room.players[session.playerId])) {
            send(ws, { type: 'SESSION_EXPIRED', message: 'This room is no longer available. Join or host a quiz again.' });
            return;
          }
          const olderSocket = sessionSockets.get(msg.token);
          if (meta.token && meta.token !== msg.token) detach(ws, meta);
          Object.assign(meta, session, { alive: true });
          attach(ws, meta, room.code);
          if (olderSocket && olderSocket !== ws) olderSocket.close(4001, 'Session resumed');
          const player = meta.playerId ? room.players[meta.playerId] : undefined;
          if (player) player.connected = true;
          const team = player && teamForPlayer(room, player.id);
          if (team) team.connected = true;
          const snapshot = roomSnapshot(room, Boolean(meta.isHost));
          if (!room.teams && player && room.answers[player.id]) snapshot.answers[player.id] = room.answers[player.id];
          send(ws, { type: 'ROOM_RESUMED', room: snapshot, teamTurn: team ? currentTurn(room, team) : undefined,
            player: player && (room.status === 'PODIUM' ? finalPlayer(room, player) : publicPlayer(player)),
            hostToken: meta.isHost ? meta.token : undefined });
          if (player) broadcast(room.code, { type: 'PLAYER_CONNECTION', playerId: player.id, connected: true });
          if (team) notifyTeam(room, team);
          break;
        }
        case 'PLAYER_JOIN': {
          const room = rooms.get(String(msg.roomCode).toUpperCase().trim());
          if (!room) { send(ws, { type: 'JOIN_ERROR', message: 'Room code not found.' }); return; }
          // A retried join on the same connection must not consume another slot.
          if (meta.roomCode === room.code && meta.playerId && room.players[meta.playerId]) {
            send(ws, { type: 'JOIN_SUCCESS', roomCode: room.code, player: publicPlayer(room.players[meta.playerId]),
              room: roomSnapshot(room, Boolean(meta.isHost)), resumeToken: meta.token!, hostToken: meta.isHost ? meta.token : undefined });
            const team = teamForPlayer(room, meta.playerId);
            if (team) notifyTeam(room, team);
            return;
          }
          if (room.teams && room.status !== 'LOBBY') {
            send(ws, { type: 'JOIN_ERROR', message: 'This co-op game has started. Join the next lobby.' }); return;
          }
          if (Object.keys(room.players).length >= room.maxPlayers) {
            send(ws, { type: 'JOIN_ERROR', message: `Room is full (${room.maxPlayers} players maximum).` }); return;
          }
          const keepHost = meta.isHost && meta.roomCode === room.code;
          if (!keepHost) {
            const previousToken = meta.token;
            detach(ws, meta);
            if (previousToken) { sessions.delete(previousToken); sessionSockets.delete(previousToken); }
            meta.roomCode = undefined;
          }
          const cleanNick = String(msg.nickname || 'Player').trim().slice(0, 16) || 'Player';
          let nickname = cleanNick;
          let suffix = 2;
          while (Object.values(room.players).some(p => p.nickname.toLowerCase() === nickname.toLowerCase())) nickname = `${cleanNick}${suffix++}`;
          const player: Player = { id: `p_${randomUUID()}`, nickname,
            avatar: FUN_AVATARS.includes(msg.avatar) ? msg.avatar : FUN_AVATARS[0], score: 0, streak: 0,
            highestStreak: 0, totalAnswerTimeMs: 0, answersCount: 0, connected: true };
          room.players[player.id] = player;
          const team = room.teams ? singleTeam(player) : undefined;
          if (team) room.teams![team.id] = team;
          meta.playerId = player.id;
          meta.isHost = Boolean(keepHost);
          if (!keepHost) meta.token = randomUUID();
          attach(ws, meta, room.code);
          send(ws, { type: 'JOIN_SUCCESS', roomCode: room.code, player, room: roomSnapshot(room, Boolean(meta.isHost)),
            resumeToken: meta.token!, hostToken: meta.isHost ? meta.token : undefined });
          broadcast(room.code, { type: 'PLAYER_JOINED', player, team });
          break;
        }
        case 'HOST_SET_MODE': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LOBBY' || !['classic', 'duo', 'mixed'].includes(msg.mode)) return;
          setMode(room, msg.mode);
          updateRoom(room.code);
          break;
        }
        case 'HOST_PAIR_REMAINING': {
          const room = rooms.get(msg.roomCode);
          if (!room?.teams || room.status !== 'LOBBY' || room.settings.mode !== 'duo') return;
          pairRemaining(room);
          updateRoom(room.code);
          break;
        }
        case 'PLAYER_PAIR': {
          const room = rooms.get(msg.roomCode);
          if (!room?.teams || room.status !== 'LOBBY' || meta.roomCode !== room.code || !meta.playerId) return;
          const error = changePair(room, meta.playerId, msg.action, msg.partnerId);
          if (error) send(ws, { type: 'ERROR', message: error });
          else updateRoom(room.code);
          break;
        }
        case 'HOST_PAIR_BOTS':
        case 'HOST_SPLIT_BOT_TEAM': {
          const room = rooms.get(msg.roomCode);
          if (!room?.teams || room.status !== 'LOBBY') return;
          const error = msg.type === 'HOST_PAIR_BOTS' ? pairBots(room, msg.playerIds) : splitBotTeam(room, msg.teamId);
          if (error) send(ws, { type: 'ERROR', message: error });
          else updateRoom(room.code);
          break;
        }
        case 'HOST_SET_BOT_TARGET': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LOBBY') return;
          if (msg.target !== null && !validBotTarget(msg.target, room.quiz.questions.length)) {
            send(ws, { type: 'ERROR', message: 'Choose a whole number between zero and the quiz length.' }); return;
          }
          if (msg.teamId !== undefined) {
            const team = room.teams?.[msg.teamId];
            if (!team?.isSimulated || team.memberIds.length !== 2) return;
            if (msg.target === null) delete team.botCorrectTarget;
            else team.botCorrectTarget = msg.target;
          } else if (msg.playerId !== undefined) {
            const bot = room.players[msg.playerId];
            if (!bot?.isSimulated) return;
            if (msg.target === null) delete bot.botCorrectTarget;
            else bot.botCorrectTarget = msg.target;
          } else {
            if (msg.target === null) delete room.settings.botCorrectTarget;
            else room.settings.botCorrectTarget = msg.target;
            for (const bot of Object.values(room.players)) delete bot.botCorrectTarget;
            for (const team of Object.values(room.teams ?? {})) delete team.botCorrectTarget;
          }
          updateRoom(room.code);
          break;
        }
        case 'HOST_ADD_BOTS': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LOBBY' || !Number.isInteger(msg.count)) return;
          const count = Math.max(0, Math.min(msg.count, room.maxPlayers - Object.keys(room.players).length));
          for (let i = 0; i < count; i++) {
            const names = BOT_NAMES.filter(n => !Object.values(room.players).some(p => p.nickname.toLowerCase() === n.toLowerCase()));
            const player: Player = { id: `p_${randomUUID()}`,
              nickname: names[Math.floor(Math.random() * names.length)] || `Player${Object.keys(room.players).length + 1}`,
              avatar: FUN_AVATARS[Math.floor(Math.random() * FUN_AVATARS.length)], score: 0, streak: 0,
              highestStreak: 0, totalAnswerTimeMs: 0, answersCount: 0, isSimulated: true, connected: true };
            room.players[player.id] = player;
            if (room.teams) { const team = singleTeam(player); room.teams[team.id] = team; }
          }
          updateRoom(room.code);
          break;
        }
        case 'HOST_REMOVE_BOTS': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LOBBY') return;
          for (const player of Object.values(room.players)) if (player.isSimulated) {
            if (room.teams) removeLobbyMember(room, player.id);
            delete room.players[player.id];
          }
          updateRoom(room.code);
          break;
        }
        case 'HOST_KICK_PLAYER': {
          const room = rooms.get(msg.roomCode);
          if (!room || !room.players[msg.playerId] || (room.players[msg.playerId].isSimulated && room.status !== 'LOBBY')) return;
          const team = teamForPlayer(room, msg.playerId);
          if (team && room.status === 'LOBBY') removeLobbyMember(room, msg.playerId);
          delete room.players[msg.playerId];
          if (team) team.connected = team.memberIds.some(id => room.players[id]?.connected);
          delete room.answers[msg.playerId];
          for (const client of [...(roomClients.get(room.code) ?? [])]) {
            const info = socketMeta.get(client);
            if (info?.playerId === msg.playerId) {
              send(client, { type: 'KICKED', reason: 'You were removed by the room host.' });
              roomClients.get(room.code)?.delete(client);
              if (info.token) { sessions.delete(info.token); sessionSockets.delete(info.token); }
              info.roomCode = undefined; info.playerId = undefined; info.isHost = false; info.token = undefined;
            }
          }
          // A disconnected player's resume token must be revoked too.
          for (const [token, session] of sessions) if (session.roomCode === room.code && session.playerId === msg.playerId) sessions.delete(token);
          updateRoom(room.code);
          if (room.status === 'QUESTION') {
            if (team) notifyTeam(room, team);
            checkAllAnswered(room);
          }
          break;
        }
        case 'HOST_SET_LOBBY_MUSIC': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LOBBY' || !room.lobbyMusic || typeof msg.playing !== 'boolean') return;
          room.lobbyMusicPlaying = msg.playing;
          updateRoom(room.code);
          break;
        }
        case 'AUDIENCE_JOIN': {
          const room = rooms.get(String(msg.roomCode).toUpperCase().trim());
          if (!room) {send(ws,{type:'ERROR',message:'Audience room is not available.'});return;}
          if(meta.token || meta.roomCode) return;
          attach(ws, meta, room.code);
          send(ws, { type: 'AUDIENCE_JOINED', room: roomSnapshot(room) });
          break;
        }
        case 'HOST_RAPID': {
          const room = rooms.get(msg.roomCode);
          if (room?.status === 'LOBBY') { room.settings.rapidFire = Boolean(msg.enabled); updateRoom(room.code); }
          break;
        }
        case 'HOST_PAUSE_RAPID': {
          const room = rooms.get(msg.roomCode);
          if (room) { room.rapidPaused = Boolean(msg.paused); scheduleRapid(room); updateRoom(room.code); }
          break;
        }
        case 'HOST_VOID': {
          const room = rooms.get(msg.roomCode);
          if (!room || !['REVEAL', 'LEADERBOARD'].includes(room.status) || room.voidReason || !hasRoundSnapshot(room)) return;
          clearQuestionTimers(room.code);
          restoreRound(room); discardTeamRound(room);
          room.answers = {}; room.answeredCount = 0; room.voidReason = String(msg.reason || 'Faulty question').slice(0, 240); room.status = 'REVEAL'; room.rapidPaused = true;
          rankCompetitors(room); updateRoom(room.code); break;
        }
        case 'HOST_NEXT_QUIZ': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'PODIUM' || !validQuiz(msg.quiz)) return;
          const original = room.quiz;
          const prepared = await questionImages.prepareQuiz(room.code, orderQuiz(msg.quiz));
          if (room.status !== 'PODIUM' || room.quiz !== original) return;
          room.quiz = prepared; delete room.settings.botCorrectTarget;
          for (const p of Object.values(room.players)) { Object.assign(p, { score: 0, streak: 0, highestStreak: 0, totalAnswerTimeMs: 0, answersCount: 0, correctAnswersCount: 0, answerHistory: [] }); delete p.rank; delete p.lastAnswer; delete p.botCorrectTarget; }
          if (room.teams) { for (const t of Object.values(room.teams)) delete t.botCorrectTarget; resetTeams(room); }
          room.status = 'LOBBY'; room.currentQuestionIndex = -1; room.questionStartedAt = 0; room.answers = {}; delete room.roomAverages; delete room.voidReason; room.rapidPaused = false; updateRoom(room.code); break;
        }
        case 'HOST_START_GAME': {
          const room = rooms.get(msg.roomCode);
          if (room?.status !== 'LOBBY') return;
          const issue = startIssue(room);
          if (issue) { send(ws, { type: 'ERROR', message: issue }); return; }
          for (const team of Object.values(room.teams ?? {})) { delete team.lookingForPartner; delete team.invitedPlayerId; }
          advanceToQuestion(room, 0);
          break;
        }
        case 'HOST_BEGIN_SECTION': {
          const room = rooms.get(msg.roomCode);
          if (room?.status === 'SECTION_INTRO') startQuestion(room, room.currentQuestionIndex);
          break;
        }
        case 'HOST_NEXT_QUESTION': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'LEADERBOARD') return;
          if (room.currentQuestionIndex + 1 >= room.quiz.questions.length) showPodium(room);
          else advanceToQuestion(room, room.currentQuestionIndex + 1);
          break;
        }
        case 'HOST_REVEAL_QUESTION': revealQuestion(msg.roomCode); break;
        case 'HOST_SHOW_LEADERBOARD': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'REVEAL') return;
          clearTimeout(rapidTimers.get(room.code)); rapidTimers.delete(room.code);
          room.status = 'LEADERBOARD'; rankCompetitors(room); updateRoom(room.code);
          break;
        }
        case 'HOST_SHOW_PODIUM': {
          const room = rooms.get(msg.roomCode);
          if (room && ['REVEAL', 'LEADERBOARD', 'PODIUM'].includes(room.status)) showPodium(room);
          break;
        }
        case 'HOST_RESTART_GAME': {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== 'PODIUM') return;
          clearQuestionTimers(room.code);
          room.status = 'LOBBY'; room.currentQuestionIndex = -1; room.answers = {}; room.questionStartedAt = 0; delete room.voidReason; room.rapidPaused = false;
          for (const player of Object.values(room.players)) {
            Object.assign(player, { score: 0, streak: 0, highestStreak: 0, totalAnswerTimeMs: 0,
              answersCount: 0, correctAnswersCount: 0, answerHistory: [] });
            delete player.lastAnswer; delete player.rank;
          }
          if (room.teams) resetTeams(room);
          delete room.roomAverages;
          updateRoom(room.code);
          break;
        }
        case 'TEAM_PICK':
        case 'TEAM_LOCK': {
          const room = rooms.get(msg.roomCode);
          if (!room?.teams || room.status !== 'QUESTION' || meta.roomCode !== room.code || !meta.playerId) return;
          const team = teamForPlayer(room, meta.playerId);
          const question = room.quiz.questions[room.currentQuestionIndex];
          if (!team || question.id !== msg.questionId || room.questionStartedAt !== msg.questionStartedAt ||
              !Number.isInteger(msg.optionIndex) || msg.optionIndex < 0 || msg.optionIndex >= question.options.length) return;
          if (Date.now() < room.questionStartedAt) return;
          const elapsed = Math.max(1, Date.now() - room.questionStartedAt);
          if (elapsed >= question.timeLimit * 1000) { revealQuestion(room.code); return; }
          if (msg.type === 'TEAM_PICK') chooseOption(room, team, meta.playerId, msg.optionIndex, elapsed);
          else if (currentTurn(room, team)?.captainId === meta.playerId && !currentTurn(room, team)?.locked) {
            chooseOption(room, team, meta.playerId, msg.optionIndex, elapsed);
            if (!lockOption(room, team, meta.playerId, msg.optionIndex, elapsed)) return;
            progress(room); checkAllAnswered(room);
          }
          notifyTeam(room, team);
          break;
        }
        case 'PLAYER_SUBMIT_ANSWER': {
          if (meta.roomCode !== msg.roomCode || meta.playerId !== msg.playerId) return;
          const room = rooms.get(msg.roomCode);
          if (!room || room.teams || room.status !== 'QUESTION' || room.answers[msg.playerId]) return;
          const player = room.players[msg.playerId];
          const question = room.quiz.questions[room.currentQuestionIndex];
          if (!player || question.id !== msg.questionId || room.questionStartedAt !== msg.questionStartedAt ||
              !Number.isInteger(msg.optionIndex) || msg.optionIndex < 0 || msg.optionIndex >= question.options.length) return;
          const elapsed = Date.now() - room.questionStartedAt;
          if (elapsed < 0) return;
          if (elapsed >= question.timeLimit * 1000) { revealQuestion(room.code); return; }
          const answer = recordAnswer(room, player, msg.optionIndex, Math.max(1, elapsed));
          progress(room); checkAllAnswered(room);
          send(ws, { type: 'ANSWER_ACCEPTED', playerId: player.id, optionIndex: answer.optionIndex,
            timeTakenMs: answer.timeTakenMs, pointsEarned: answer.pointsEarned, isCorrect: answer.isCorrect,
            player: publicPlayer(player), answer, startedAt: room.questionStartedAt });
          break;
        }
        case 'LEAVE_ROOM': {
          if (meta.roomCode !== msg.roomCode) return;
          const room = rooms.get(msg.roomCode);
          const id = meta.playerId;
          detach(ws, meta);
          if (meta.token) sessions.delete(meta.token);
          if (room && id && room.status === 'LOBBY') {
            if (room.teams) removeLobbyMember(room, id);
            delete room.players[id]; updateRoom(room.code);
          }
          meta.roomCode = undefined; meta.playerId = undefined; meta.isHost = false; meta.token = undefined;
          break;
        }
      }
    } catch {
      send(ws, { type: 'ERROR', message: 'The request could not be processed. Please try again.' });
    }
  });
  ws.on('close', () => { detach(ws, meta); socketMeta.delete(ws); });
});

const heartbeat = setInterval(() => {
  for (const [ws, meta] of socketMeta) {
    if (!meta.alive) { ws.terminate(); continue; }
    meta.alive = false;
    if (ws.readyState === WebSocket.OPEN) ws.ping();
  }
}, 30000);
heartbeat.unref();

// Expire unused rooms and their audio rather than growing memory and disk forever.
const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const idle = now - (lastActivity.get(code) ?? room.createdAt);
    const connected = roomClients.get(code)?.size ?? 0;
    if ((connected === 0 && idle > 60 * 60 * 1000) || idle > 6 * 60 * 60 * 1000) {
      clearQuestionTimers(code);
      for (const ws of roomClients.get(code) ?? []) {
        send(ws, { type: 'SESSION_EXPIRED', message: 'This room has expired. Start a new quiz.' });
        const meta = socketMeta.get(ws);
        if (meta) { meta.roomCode = undefined; meta.playerId = undefined; meta.isHost = false; meta.token = undefined; }
      }
      for (const [token, session] of sessions) {
        if (session.roomCode === code) { sessions.delete(token); sessionSockets.delete(token); }
      }
      rooms.delete(code); roomClients.delete(code); lastActivity.delete(code);
      questionImages.removeRoom(code);
      void musicStore?.removeTrack(code);
    }
  }
}, 60000);
cleanup.unref();

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', version: '1.7.1', activeRooms: rooms.size, timestamp: Date.now() });
});

function isRoomHost(code: string, token: string) {
  const session = sessions.get(token);
  return session?.roomCode === code && session.isHost === true;
}

app.get('/api/rooms/:code/calibration', (req, res) => {
  const room = rooms.get(req.params.code);
  if (!room || !isRoomHost(room.code, req.get('X-Host-Token') ?? '')) { res.sendStatus(403); return; }
  if (!room.teams || room.status !== 'PODIUM') { res.sendStatus(409); return; }
  res.setHeader('Cache-Control', 'no-store');
  res.attachment('EngineX-' + room.code + '-match.json').json(matchReport(room));
});

async function startServer() {
  questionImages = await installQuestionImages(app);
  musicStore = await installLobbyMusic(app, {
    getRoom: code => rooms.get(code),
    isHost: isRoomHost,
    onChange: code => { lastActivity.set(code, Date.now()); updateRoom(code); },
  });
  const isDev = process.env.NODE_ENV === 'development' || (!process.env.NODE_ENV && __filename.endsWith('.ts'));
  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve(__dirname, 'dist');
    // Serve precompressed assets; compression happens at build time, not during play.
    app.use((req, res, next) => {
      if (!['GET', 'HEAD'].includes(req.method) || !/\.(js|css|html|svg|json)$/.test(req.path)) return next();
      const filename = path.resolve(dist, `.${req.path}`);
      if (!filename.startsWith(`${dist}${path.sep}`)) return next();
      res.vary('Accept-Encoding');
      const encoding = req.acceptsEncodings('br', 'gzip', 'identity');
      const suffix = encoding === 'br' ? '.br' : encoding === 'gzip' ? '.gz' : '';
      if (!suffix || !existsSync(filename + suffix)) return next();
      res.type(path.extname(filename));
      res.setHeader('Content-Encoding', encoding === 'br' ? 'br' : 'gzip');
      res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.sendFile(filename + suffix);
    });
    app.use(express.static(dist, { setHeaders(res, file) {
      res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    } }));
    app.get('*', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });
  }
  server.listen(PORT, '0.0.0.0', () => {
    const address = server.address();
    console.log(`[Xeno's Quiz Engine v1.7.1] Server ready on port ${typeof address === 'object' && address ? address.port : PORT}`);
  });
}

function shutdown() {
  clearInterval(heartbeat); clearInterval(cleanup);
  for (const code of rooms.keys()) clearQuestionTimers(code);
  for (const ws of wss.clients) ws.terminate();
  server.close();
  void Promise.allSettled([musicStore?.close(), questionImages?.close()]).finally(() => process.exit(0));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
startServer().catch(error => { console.error('Failed to start server:', error); process.exit(1); });
