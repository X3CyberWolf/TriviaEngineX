import { randomUUID } from 'node:crypto';
import type { GameRoom, GameMode, PairAction, Player, Team, TeamTurn } from '../types/quiz.js';
import { teamForPlayer } from '../utils/teams.js';

export function singleTeam(player: Player): Team {
  return { id: 't_' + randomUUID(), nickname: player.nickname, avatar: player.avatar, memberIds: [player.id],
    isSimulated: player.isSimulated, connected: player.connected, score: 0, streak: 0, highestStreak: 0, totalAnswerTimeMs: 0, answersCount: 0 };
}

export function setMode(room: GameRoom, mode: GameMode) {
  if (mode === 'classic') {
    delete room.teams;
    matches.delete(room);
  } else if (!room.teams) {
    room.teams = {};
    for (const player of Object.values(room.players)) {
      const team = singleTeam(player);
      room.teams[team.id] = team;
    }
  }
  room.settings.mode = mode;
}

function clearInvites(room: GameRoom, ids: string[]) {
  for (const team of Object.values(room.teams!)) {
    if (team.invitedPlayerId && (ids.includes(team.invitedPlayerId) || ids.includes(team.memberIds[0]))) delete team.invitedPlayerId;
  }
}

function pair(room: GameRoom, first: Team, second: Team) {
  const ids = [first.memberIds[0], second.memberIds[0]];
  clearInvites(room, ids);
  first.memberIds = ids;
  first.nickname = ids.map(id => room.players[id].nickname).join(' & ');
  first.avatar = '🤝';
  delete first.lookingForPartner;
  delete room.teams![second.id];
}

export function removeLobbyMember(room: GameRoom, playerId: string) {
  const team = teamForPlayer(room, playerId);
  if (!team) return;
  clearInvites(room, team.memberIds);
  delete room.teams![team.id];
  for (const id of team.memberIds) {
    if (id !== playerId && room.players[id]) { const single = singleTeam(room.players[id]); room.teams![single.id] = single; }
  }
}

export function pairRemaining(room: GameRoom) {
  const singles = Object.values(room.teams!).filter(t => !t.isSimulated && t.memberIds.length === 1 && room.players[t.memberIds[0]]?.connected);
  for (let i = 1; i < singles.length; i += 2) pair(room, singles[i - 1], singles[i]);
}

// Only the host can call these helpers; human invitations remain independent.
export function pairBots(room: GameRoom, ids?: [string, string]): string | undefined {
  if (!room.teams || room.status !== 'LOBBY') return 'Choose a team mode in the lobby.';
  const singles = Object.values(room.teams).filter(t => t.isSimulated && t.memberIds.length === 1 && room.players[t.memberIds[0]]?.isSimulated);
  if (ids !== undefined) {
    if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1]) return 'Choose two different unpaired bots.';
    const first = singles.find(t => t.memberIds[0] === ids[0]);
    const second = singles.find(t => t.memberIds[0] === ids[1]);
    if (!first || !second) return 'Choose two available unpaired bots.';
    pair(room, first, second);
  } else {
    for (let i = 1; i < singles.length; i += 2) pair(room, singles[i - 1], singles[i]);
  }
}

export function splitBotTeam(room: GameRoom, teamId: string): string | undefined {
  const team = room.teams?.[teamId];
  if (room.status !== 'LOBBY' || !team?.isSimulated || team.memberIds.length !== 2 || !team.memberIds.every(id => room.players[id]?.isSimulated)) return 'Choose a simulated duo in the lobby.';
  const [first] = team.memberIds;
  removeLobbyMember(room, first);
  const single = singleTeam(room.players[first]);
  room.teams![single.id] = single;
}

export function changePair(room: GameRoom, playerId: string, action: PairAction, partnerId?: string): string | undefined {
  const mine = teamForPlayer(room, playerId);
  if (!mine) return 'Join a co-op lobby first.';
  if (action === 'leave' && mine.memberIds.length === 2) {
    removeLobbyMember(room, playerId);
    const single = singleTeam(room.players[playerId]);
    room.teams![single.id] = single;
    return;
  }
  if (mine.memberIds.length !== 1) return 'Leave your current duo to choose another partner.';
  if (action === 'cancel') {
    delete mine.lookingForPartner;
    delete mine.invitedPlayerId;
    return;
  }
  if (action === 'match') {
    const waiting = Object.values(room.teams!).find(t => t !== mine && t.lookingForPartner && room.players[t.memberIds[0]]?.connected);
    if (waiting) pair(room, waiting, mine);
    else { delete mine.invitedPlayerId; mine.lookingForPartner = true; }
    return;
  }
  const other = partnerId ? teamForPlayer(room, partnerId) : undefined;
  if (!other || other.isSimulated || other === mine || other.memberIds.length !== 1 || !room.players[other.memberIds[0]]?.connected) {
    return 'That player is no longer available.';
  }
  if (action === 'invite') {
    delete mine.lookingForPartner;
    mine.invitedPlayerId = partnerId;
  } else if ((action === 'accept' || action === 'decline') && other.invitedPlayerId === playerId) {
    if (action === 'accept') pair(room, other, mine);
    else delete other.invitedPlayerId;
  } else return 'That invitation is no longer available.';
}

interface Pick {
  firstOption: number;
  firstMs: number;
  optionIndex: number;
  lastMs: number;
  changes: number;
  sequence?: { optionIndex: number; elapsed: number }[];
}

interface Round {
  captainId: string;
  picks: Record<string, Pick>;
  locked?: { optionIndex: number; timeTakenMs: number };
}

interface Observation {
  teamId: string;
  members: { id: string; pick: Pick | null }[];
  final: { optionIndex: number; timeTakenMs: number } | null;
  isCorrect: boolean | null;
  rawPoints: number;
  adjustedPoints: number;
}

interface RoundData {
  index: number;
  questionId: string;
  category: string;
  correctOptionIndex: number;
  questionPoints: number;
  timeLimitSeconds: number;
  entries: Observation[];
}

interface Match {
  id: string;
  round: Map<string, Round>;
  observations: RoundData[];
}
const matches = new WeakMap<GameRoom, Match>();

export function openTeamRound(room: GameRoom) {
  let match = matches.get(room);
  if (!match) { match = { id: randomUUID(), round: new Map(), observations: [] }; matches.set(room, match); }
  match.round.clear();
  room.answeredCount = 0;
  for (const team of Object.values(room.teams!)) {
    const captainId = team.memberIds[room.currentQuestionIndex % team.memberIds.length];
    match.round.set(team.id, { captainId, picks: {} });
  }
}

export function currentTurn(room: GameRoom, team: Team): TeamTurn | undefined {
  const round = matches.get(room)?.round.get(team.id);
  if (!round || room.status !== 'QUESTION') return;
  if (!round.locked && !room.players[round.captainId]?.connected) {
    round.captainId = team.memberIds.find(id => room.players[id]?.connected) ?? round.captainId;
  }
  const picks = Object.fromEntries(Object.entries(round.picks).map(([id, pick]) => [id, pick.optionIndex]));
  return { teamId: team.id, startedAt: room.questionStartedAt, captainId: round.captainId, picks,
    mirrorOptionIndex: room.settings.mode === 'mixed' && !team.isSimulated && team.memberIds.length === 1 ? picks[team.memberIds[0]] : undefined,
    locked: round.locked };
}

export function chooseOption(room: GameRoom, team: Team, id: string, option: number, elapsed: number) {
  const round = matches.get(room)!.round.get(team.id)!;
  if (round.locked) return;
  const pick = round.picks[id];
  if (!pick) round.picks[id] = { firstOption: option, firstMs: elapsed, optionIndex: option, lastMs: elapsed, changes: 0, sequence: [{optionIndex:option,elapsed}] };
  else if (pick.optionIndex !== option) { pick.optionIndex = option; pick.lastMs = elapsed; pick.changes++; const sequence = pick.sequence ??= []; if (sequence.length >= 100) sequence.splice(1,1); sequence.push({optionIndex:option,elapsed}); }
}

export function lockOption(room: GameRoom, team: Team, id: string, option: number, elapsed: number): boolean {
  const turn = currentTurn(room, team);
  if (!turn || turn.locked || turn.captainId !== id || turn.picks[id] !== option) return false;
  matches.get(room)!.round.get(team.id)!.locked = { optionIndex: option, timeTakenMs: elapsed };
  room.answeredCount = (room.answeredCount ?? 0) + 1;
  return true;
}

export function closeTeamRound(room: GameRoom, score: (team: Team, option: number, elapsed: number) => void) {
  const match = matches.get(room)!;
  const question = room.quiz.questions[room.currentQuestionIndex];
  const entries: Observation[] = [];
  for (const team of Object.values(room.teams!)) {
    const round = match.round.get(team.id)!;
    if (round.locked) score(team, round.locked.optionIndex, round.locked.timeTakenMs);
    else team.streak = 0;
    if (team.isSimulated) continue;
    const answer = room.answers[team.id];
    if (answer && team.memberIds.length === 2) {
      answer.duoAgreed = team.memberIds.every(id => round.picks[id]?.optionIndex === answer.optionIndex);
      answer.duoRecap = team.memberIds.map(id => { const p = round.picks[id]; return `${room.players[id]?.nickname}: ${p ? (p.sequence ?? [{optionIndex:p.firstOption,elapsed:p.firstMs}]).map(v => question.options[v.optionIndex]).join(' → ') : 'no pick'}`; }).join(' · ') + ` · Final: ${question.options[answer.optionIndex]}`;
    }
    entries.push({ teamId: team.id, members: team.memberIds.map(id => ({ id, pick: round.picks[id] ?? null })),
      final: round.locked ?? null, isCorrect: answer?.isCorrect ?? null,
      rawPoints: answer?.pointsEarned ?? 0, adjustedPoints: answer?.pointsEarned ?? 0 });
  }
  match.observations.push({ index: room.currentQuestionIndex, questionId: question.id, category: question.category || room.quiz.category,
    correctOptionIndex: question.correctOptionIndex, questionPoints: question.points, timeLimitSeconds: question.timeLimit, entries });
}

export function discardTeamRound(room: GameRoom) { const match=matches.get(room); if(match) match.observations=match.observations.filter(r=>r.index!==room.currentQuestionIndex); }

export function matchReport(room: GameRoom) {
  const match = matches.get(room);
  return { version: 1, matchId: match?.id, scoringModel: 'raw-v1', multiplier: 1, mode: room.settings.mode, quizId: room.quiz.id,
    speedScoring: room.settings.speedScoring, streakBonus: room.settings.streakBonus, rounds: match?.observations ?? [] };
}

export function resetTeams(room: GameRoom) {
  matches.delete(room);
  const previous = Object.values(room.teams!);
  room.teams = {};
  for (const old of previous) {
    const members = old.memberIds.filter(id => room.players[id]).map(id => room.players[id]);
    if (!members.length) continue;
    const team = singleTeam(members[0]);
    team.id = old.id;
    team.connected = members.some(member => member.connected);
    if (members.length === 2) { team.memberIds = old.memberIds; team.nickname = old.nickname; team.avatar = old.avatar; team.botCorrectTarget = old.botCorrectTarget; }
    room.teams[team.id] = team;
  }
  delete room.answeredCount;
}
