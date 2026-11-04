import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { roomSnapshot } from '../src/server/roomSnapshot.js';
import type { GameRoom, Quiz } from '../src/types/quiz.js';
import { createServerClock } from '../src/utils/serverClock.js';
import { prepareQuizImages } from '../src/utils/questionImages.js';
import { attachedQuestionAudio, prepareQuizAudio } from '../src/utils/questionAudio.js';

const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y1nWD8AAAAASUVORK5CYII=', 'base64');
function pngChunk(type: string, data: Buffer) {
  const bytes = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, bytes, checksum]);
}
function photoPng() {
  const width = 1000, height = 750;
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const scanlines = randomBytes((width * 3 + 1) * height);
  for (let row = 0; row < height; row++) scanlines[row * (width * 3 + 1)] = 0;
  return Buffer.concat([tinyPng.subarray(0, 8), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(scanlines)), pngChunk('IEND', Buffer.alloc(0))]);
}

let processHandle: ChildProcess;
let origin: string;
let stderr = '';
const clients: Client[] = [];
class Client {
  socket: WebSocket;
  messages: any[] = [];
  bytes = 0;
  listeners = new Set<() => void>();
  constructor() {
    this.socket = new WebSocket(origin.replace('http:', 'ws:'));
    this.socket.on('message', data => {
      this.bytes += Buffer.byteLength(data.toString());
      this.messages.push(JSON.parse(data.toString()));
      for (const listener of this.listeners) listener();
    });
    this.socket.on('error', () => {});
    clients.push(this);
  }
  async ready() { if (this.socket.readyState !== WebSocket.OPEN) await once(this.socket, 'open'); return this; }
  send(message: unknown) { this.socket.send(JSON.stringify(message)); }
  wait(predicate: (message: any) => boolean, from = 0, timeout = 5000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listeners.delete(check); reject(new Error('Timed out waiting for game event')); }, timeout);
      const check = () => {
        const found = this.messages.slice(from).find(predicate);
        if (found) { clearTimeout(timer); this.listeners.delete(check); resolve(found); }
      };
      this.listeners.add(check); check();
    });
  }
}
function quiz(count = 3, timeLimit = 30): Quiz {
  return { id: 'test-quiz', title: 'Integration quiz', description: '', category: 'Test', createdAt: 1,
    questions: Array.from({ length: count }, (_, i) => ({ id: `q${i}`, text: `Question ${i}`,
      options: ['A', 'B', 'C', 'D'], correctOptionIndex: i % 4, explanation: `Explanation ${i}`,
      timeLimit, points: 1000, imageUrl: 'data:image/png;base64,' + tinyPng.toString('base64') })) };
}
async function host(bank = quiz(), autoAdvanceCountdown = false) {
  const client = await new Client().ready();
  client.send({ type: 'HOST_CREATE_ROOM', quiz: bank, settings: { autoAdvanceCountdown } });
  return { client, created: await client.wait(m => m.type === 'ROOM_CREATED') };
}
async function join(code: string, name: string) {
  const client = await new Client().ready();
  client.send({ type: 'PLAYER_JOIN', roomCode: code, nickname: name, avatar: '⚡' });
  return { client, joined: await client.wait(m => m.type === 'JOIN_SUCCESS' || m.type === 'JOIN_ERROR') };
}
function wav(seconds = 1) {
  const rate = 8000;
  const samples = rate * seconds;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 500), 44 + i * 2);
  return bytes;
}

before(async () => {
  processHandle = spawn(process.execPath, ['server.js'], { cwd: process.cwd(), env: { ...process.env, PORT: '0', NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  processHandle.stderr!.on('data', data => { stderr += data; });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 10000);
    processHandle.stdout!.on('data', data => {
      const match = data.toString().match(/ready on port (\d+)/);
      if (match) { origin = `http://127.0.0.1:${match[1]}`; clearTimeout(timer); resolve(); }
    });
    processHandle.once('exit', code => { clearTimeout(timer); reject(new Error(`Server exited ${code}: ${stderr}`)); });
  });
});
after(async () => {
  for (const client of clients) client.socket.terminate();
  if (processHandle?.exitCode === null) { processHandle.kill('SIGTERM'); await once(processHandle, 'exit'); }
  assert.equal(stderr, '', 'Server should run without errors');
});

test('room snapshots exclude future questions and every public answer history', () => {
  const bank = quiz(40);
  const answer = { questionId: 'q0', questionText: 'Question 0', optionIndex: 0, isCorrect: true, pointsEarned: 999, timeTakenMs: 50 };
  const room: GameRoom = { code: 'TEST01', quiz: bank, status: 'QUESTION', currentQuestionIndex: 0,
    questionStartedAt: 1, timeLimit: 30, maxPlayers: 60, createdAt: 1,
    settings: { speedScoring: true, streakBonus: true, autoAdvanceCountdown: false },
    players: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, { id: `p${i}`, nickname: `P${i}`, avatar: '⚡', score: 100,
      streak: 1, highestStreak: 1, totalAnswerTimeMs: 50, answersCount: 1, connected: true, lastAnswer: answer,
      answerHistory: Array.from({ length: 30 }, () => answer) }])), answers: { p0: answer } };
  const snapshot = roomSnapshot(room);
  assert.equal(snapshot.questionCount, 40); assert.deepEqual(snapshot.quiz.questions, []);
  assert.equal(snapshot.currentQuestion?.correctOptionIndex, -1);
  assert.equal(snapshot.currentQuestion?.explanation, undefined);
  assert.deepEqual(snapshot.answers, {});
  assert.equal(snapshot.answeredCount, 1);
  assert.equal(snapshot.players.p0.answerHistory, undefined);
  assert.equal(room.quiz.questions[0].correctOptionIndex, 0, 'Projection must not change authoritative state');
  const musicalRoom = { ...room, lobbyMusic: { name: 'Host-only song.wav', url: '/private-song' }, lobbyMusicPlaying: true };
  const playerSnapshot = roomSnapshot(musicalRoom);
  assert.equal(Object.hasOwn(playerSnapshot, 'lobbyMusic'), false);
  assert.equal(Object.hasOwn(playerSnapshot, 'lobbyMusicPlaying'), false);
  assert.equal(roomSnapshot(musicalRoom, true).lobbyMusic?.name, 'Host-only song.wav');
  const before = Buffer.byteLength(JSON.stringify({ type: 'ROOM_UPDATED', room }));
  const after = Buffer.byteLength(JSON.stringify({ type: 'ROOM_UPDATED', room: snapshot }));
  assert.ok(after < before * 0.1);
  console.log(`Snapshot fixture: ${before} -> ${after} bytes (${(100 - after / before * 100).toFixed(1)}% smaller).`);
});

test('60 concurrent players join, answer, reconnect and receive final summaries', async () => {
  const { client: hostClient, created } = await host(quiz(40));
  const code = created.roomCode;
  const joinStart = performance.now();
  const players = await Promise.all(Array.from({ length: 60 }, (_, i) => join(code, `P${i}`)));
  console.log(`60 joins: ${(performance.now() - joinStart).toFixed(1)}ms on local test server.`);
  assert.ok(players.every(p => p.joined.type === 'JOIN_SUCCESS'));
  assert.equal(Object.keys(players.at(-1)!.joined.room.players).length, 60);
  assert.equal((await join(code, 'Overflow')).joined.type, 'JOIN_ERROR');
  const attemptFrom = players[0].client.messages.length;
  players[0].client.send({ type: 'HOST_START_GAME', roomCode: code });
  assert.match((await players[0].client.wait(m => m.type === 'ERROR', attemptFrom)).message, /host/);
  hostClient.send({ type: 'HOST_START_GAME', roomCode: code });
  const start = await hostClient.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'QUESTION');
  assert.equal(start.room.questionCount, 40);
  assert.equal(start.room.currentQuestion.correctOptionIndex, -1);
  const marker = hostClient.messages.length;
  const bytesBefore = hostClient.bytes;
  const answerStart = performance.now();
  await Promise.all(players.map(async ({ client, joined }, i) => {
    const from = client.messages.length;
    const message = { type: 'PLAYER_SUBMIT_ANSWER', roomCode: code, playerId: joined.player.id,
      optionIndex: i % 4, clientTimestamp: Date.now(), questionId: 'q0', questionStartedAt: start.room.questionStartedAt };
    client.send(message); client.send(message); // duplicate answers must be ignored
    const ack = await client.wait(m => m.type === 'ANSWER_ACCEPTED', from);
    assert.equal(ack.player.answersCount, 1);
    assert.equal(ack.answer.isCorrect, i % 4 === 0);
    assert.equal(ack.player.answerHistory, undefined);
  }));
  console.log(`60 answer acknowledgements: ${(performance.now() - answerStart).toFixed(1)}ms on local test server.`);
  await hostClient.wait(m => m.type === 'ANSWER_PROGRESS' && m.answeredCount === 60, marker);
  const updates = hostClient.messages.slice(marker);
  const progress = updates.filter(m => m.type === 'ANSWER_PROGRESS');
  assert.ok(progress.length > 0 && progress.length < 60, 'Coalesce burst counters while acknowledging each answer immediately');
  assert.equal(progress.at(-1).answeredCount, 60);
  assert.ok(progress.every((m, index) => !index || m.answeredCount > progress[index - 1].answeredCount));
  assert.equal(updates.filter(m => m.type === 'ROOM_UPDATED').length, 0);
  assert.equal(players[0].client.messages.some(m => m.type === 'ANSWER_PROGRESS'), false,
    'Phones should not re-render for other participants\' answers');
  console.log(`Host traffic for 60 answers: ${hostClient.bytes - bytesBefore} bytes.`);
  const old = players[0];
  old.client.socket.terminate();
  await hostClient.wait(m => m.type === 'PLAYER_CONNECTION' && m.playerId === old.joined.player.id && !m.connected, marker);
  const resumed = await new Client().ready();
  resumed.send({ type: 'RESUME_SESSION', token: old.joined.resumeToken });
  const restored = await resumed.wait(m => m.type === 'ROOM_RESUMED');
  assert.equal(restored.player.id, old.joined.player.id);
  assert.equal(restored.player.answersCount, 1);
  assert.equal(Object.keys(restored.room.players).length, 60);
  assert.equal(restored.room.answers[old.joined.player.id].optionIndex, 0);
  hostClient.send({ type: 'HOST_REVEAL_QUESTION', roomCode: code });
  const reveal = await hostClient.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'REVEAL');
  assert.equal(Object.keys(reveal.room.answers).length, 60);
  assert.equal(reveal.room.currentQuestion.correctOptionIndex, 0);
  assert.equal(reveal.room.players[old.joined.player.id].answersCount, 1);
  hostClient.send({ type: 'HOST_SHOW_LEADERBOARD', roomCode: code });
  await hostClient.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'LEADERBOARD');
  hostClient.send({ type: 'HOST_NEXT_QUESTION', roomCode: code });
  const second = await hostClient.wait(m => m.type === 'ROOM_UPDATED' && m.room.currentQuestionIndex === 1);
  assert.equal(second.room.status, 'QUESTION');
  const staleFrom = resumed.messages.length;
  resumed.send({ type: 'PLAYER_SUBMIT_ANSWER', roomCode: code, playerId: old.joined.player.id, optionIndex: 0,
    clientTimestamp: Date.now(), questionId: 'q0', questionStartedAt: start.room.questionStartedAt });
  hostClient.send({ type: 'HOST_REVEAL_QUESTION', roomCode: code });
  const secondReveal = await resumed.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'REVEAL' && m.room.currentQuestionIndex === 1, staleFrom);
  assert.equal(Object.keys(secondReveal.room.answers).length, 0, 'A queued previous-round answer must not score');
  hostClient.send({ type: 'HOST_SHOW_PODIUM', roomCode: code });
  const summary = await resumed.wait(m => m.type === 'SELF_UPDATED');
  assert.equal(summary.player.answerHistory.length, 1);
  const podium = await resumed.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'PODIUM');
  assert.ok(Object.values(podium.room.players).every((p: any) => !p.answerHistory));
  hostClient.send({ type: 'HOST_RESTART_GAME', roomCode: code });
  const reset = await resumed.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'LOBBY', staleFrom);
  assert.equal(reset.room.players[old.joined.player.id].score, 0);
  assert.equal(reset.room.currentQuestion, undefined);
});

test('only the host receives music details and can upload, pause, replace or remove audio', async () => {
  const { client: originalHost, created } = await host();
  let client = originalHost;
  const code = created.roomCode;
  const endpoint = `${origin}/api/rooms/${code}/lobby-music`;
  const bytes = wav();
  const headers = { 'X-Host-Token': created.hostToken, 'X-Audio-Name': encodeURIComponent('My lobby song.wav'), 'Content-Type': 'audio/wav' };
  assert.equal((await fetch(endpoint, { method: 'POST', body: bytes })).status, 403);
  assert.equal((await fetch(endpoint, { method: 'POST', headers: { ...headers, 'X-Audio-Name': 'song.exe' }, body: bytes })).status, 400);
  const response = await fetch(endpoint, { method: 'POST', headers, body: bytes });
  assert.equal(response.status, 200);
  const result = await response.json();
  const update = await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.lobbyMusic);
  assert.equal(update.room.lobbyMusic.name, 'My lobby song.wav');
  assert.equal(update.room.lobbyMusicPlaying, true);
  const full = await fetch(origin + result.music.url);
  assert.equal(full.headers.get('content-type'), 'audio/wav');
  assert.match(full.headers.get('cache-control')!, /immutable/);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
  const partial = await fetch(origin + result.music.url, { headers: { Range: 'bytes=0-127' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 0-127/${bytes.length}`);
  assert.equal((await partial.arrayBuffer()).byteLength, 128);
  const participant = await join(code, 'Listener');
  assert.equal(Object.hasOwn(participant.joined.room, 'lobbyMusic'), false);
  assert.equal(Object.hasOwn(participant.joined.room, 'lobbyMusicPlaying'), false);
  assert.equal(participant.joined.hostToken, undefined);
  const playerHeaders = { ...headers, 'X-Host-Token': participant.joined.resumeToken };
  assert.equal((await fetch(endpoint, { method: 'POST', headers: playerHeaders, body: bytes })).status, 403);
  assert.equal((await fetch(endpoint, { method: 'DELETE', headers: playerHeaders })).status, 403);
  const deniedFrom = participant.client.messages.length;
  participant.client.send({ type: 'HOST_SET_LOBBY_MUSIC', roomCode: code, playing: false });
  await participant.client.wait(m => m.type === 'ERROR', deniedFrom);
  const pausedFrom = participant.client.messages.length;
  client.send({ type: 'HOST_SET_LOBBY_MUSIC', roomCode: code, playing: false });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.lobbyMusicPlaying === false);
  const playerUpdate = await participant.client.wait(m => m.type === 'ROOM_UPDATED', pausedFrom);
  assert.equal(Object.hasOwn(playerUpdate.room, 'lobbyMusic'), false);
  assert.equal(Object.hasOwn(playerUpdate.room, 'lobbyMusicPlaying'), false);
  participant.client.socket.terminate();
  const returningPlayer = await new Client().ready();
  returningPlayer.send({ type: 'RESUME_SESSION', token: participant.joined.resumeToken });
  const restoredPlayer = await returningPlayer.wait(m => m.type === 'ROOM_RESUMED');
  assert.equal(Object.hasOwn(restoredPlayer.room, 'lobbyMusic'), false);
  assert.equal(Object.hasOwn(restoredPlayer.room, 'lobbyMusicPlaying'), false);
  assert.equal(restoredPlayer.hostToken, undefined);
  client.socket.terminate();
  client = await new Client().ready();
  client.send({ type: 'RESUME_SESSION', token: created.resumeToken });
  const restoredHost = await client.wait(m => m.type === 'ROOM_RESUMED');
  assert.equal(restoredHost.room.lobbyMusic.url, result.music.url);
  assert.equal(restoredHost.room.lobbyMusicPlaying, false);
  assert.equal(restoredHost.hostToken, created.hostToken);
  const replacement = await fetch(endpoint, { method: 'POST', headers: { ...headers, 'X-Audio-Name': 'replacement.wav' }, body: wav(2) });
  assert.equal(replacement.status, 200);
  const next = await replacement.json();
  assert.notEqual(next.music.url, result.music.url);
  assert.equal((await fetch(origin + result.music.url)).status, 404);
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: Buffer.alloc(20 * 1024 * 1024 + 1) })).status, 413);
  client.send({ type: 'HOST_START_GAME', roomCode: code });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'QUESTION');
  assert.equal((await fetch(endpoint, { method: 'DELETE', headers })).status, 409);
  client.send({ type: 'HOST_REVEAL_QUESTION', roomCode: code });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'REVEAL');
  client.send({ type: 'HOST_SHOW_PODIUM', roomCode: code });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'PODIUM');
  const resetFrom = client.messages.length;
  client.send({ type: 'HOST_RESTART_GAME', roomCode: code });
  const lobby = await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'LOBBY', resetFrom);
  assert.equal(lobby.room.lobbyMusic.url, next.music.url);
  assert.equal((await fetch(endpoint, { method: 'DELETE', headers })).status, 204);
  assert.equal((await fetch(origin + next.music.url)).status, 404);
});

test('server reveals an expired question while the host is idle', async () => {
  const { client, created } = await host(quiz(1, 1));
  client.send({ type: 'HOST_START_GAME', roomCode: created.roomCode });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'REVEAL', 0, 3000);
});

test('host session resumes; kicked player sessions cannot return', async () => {
  const original = await host();
  original.client.socket.terminate();
  const hostClient = await new Client().ready();
  hostClient.send({ type: 'RESUME_SESSION', token: original.created.resumeToken });
  const restored = await hostClient.wait(m => m.type === 'ROOM_RESUMED');
  assert.equal(restored.hostToken, original.created.hostToken);
  const player = await join(original.created.roomCode, 'KickMe');
  hostClient.send({ type: 'HOST_KICK_PLAYER', roomCode: original.created.roomCode, playerId: player.joined.player.id });
  await player.client.wait(m => m.type === 'KICKED');
  const kicked = await new Client().ready();
  kicked.send({ type: 'RESUME_SESSION', token: player.joined.resumeToken });
  await kicked.wait(m => m.type === 'SESSION_EXPIRED');
});

test('uploaded question images use a cacheable URL shared across phases and repeated clues', async () => {
  const bank = quiz(2);
  const original = bank.questions[0].imageUrl!;
  const { client, created } = await host(bank);
  const participant = await join(created.roomCode, 'ImageTester');
  client.send({ type: 'HOST_START_GAME', roomCode: created.roomCode });
  const start = await participant.client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'QUESTION');
  const url = start.room.currentQuestion.imageUrl;
  assert.match(url, /^\/api\/question-images\/[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(start).includes('data:image/'), false);
  const response = await fetch(origin + url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.match(response.headers.get('cache-control')!, /immutable/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(original.split(',')[1], 'base64'));
  assert.equal((await fetch(origin + url, { cache: 'no-cache', headers: { 'If-None-Match': response.headers.get('etag')! } })).status, 304);
  assert.equal((await fetch(origin + '/api/question-images/' + '0'.repeat(64))).status, 404);
  client.send({ type: 'HOST_REVEAL_QUESTION', roomCode: created.roomCode });
  const reveal = await participant.client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'REVEAL');
  assert.equal(reveal.room.currentQuestion.imageUrl, url);
  client.send({ type: 'HOST_SHOW_LEADERBOARD', roomCode: created.roomCode });
  await client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'LEADERBOARD');
  client.send({ type: 'HOST_NEXT_QUESTION', roomCode: created.roomCode });
  const second = await participant.client.wait(m => m.type === 'ROOM_UPDATED' && m.room.currentQuestionIndex === 1);
  assert.equal(second.room.currentQuestion.imageUrl, url, 'Identical clues share one cache entry');
});

test('ten large PNG photos upload over HTTP and launch with a small socket message', async () => {
  const image = photoPng();
  assert.ok(image.length > 2 * 1024 * 1024);
  const rawBank = quiz(10);
  for (let i = 0; i < 10; i++) {
    const photo = Buffer.concat([image.subarray(0, -12), pngChunk('tEXt', Buffer.from(`Photo\0${i}`)), image.subarray(-12)]);
    rawBank.questions[i].imageUrl = 'data:image/png;base64,' + photo.toString('base64');
  }
  const originalFetch = globalThis.fetch;
  const progress: number[] = [];
  let active = 0, peak = 0;
  let bank: Quiz;
  globalThis.fetch = async (input, init) => {
    active++; peak = Math.max(peak, active);
    try { return await originalFetch(typeof input === 'string' && input.startsWith('/') ? origin + input : input, init); }
    finally { active--; }
  };
  try { bank = await prepareQuizImages(rawBank, done => progress.push(done)); }
  finally { globalThis.fetch = originalFetch; }
  assert.deepEqual(progress, [1,2,3,4,5,6,7,8,9,10]);
  assert.ok(peak <= 3 && peak > 1, 'Photo upload concurrency stays bounded');
  assert.ok(rawBank.questions.every(question => question.imageUrl?.startsWith('data:image/')), 'Saved quizzes retain portable image data');
  const before = Buffer.byteLength(JSON.stringify({ type: 'HOST_CREATE_ROOM', quiz: rawBank }));
  const after = Buffer.byteLength(JSON.stringify({ type: 'HOST_CREATE_ROOM', quiz: bank }));
  assert.ok(before > 16 * 1024 * 1024);
  assert.ok(after < 10000);
  const { client, created } = await host(bank);
  const participant = await join(created.roomCode, 'PhotoPlayer');
  client.send({ type: 'HOST_START_GAME', roomCode: created.roomCode });
  const question = await participant.client.wait(m => m.type === 'ROOM_UPDATED' && m.room.status === 'QUESTION');
  assert.ok(Buffer.byteLength(JSON.stringify(question)) < 3000);
  const response = await fetch(origin + question.room.currentQuestion.imageUrl);
  assert.equal(response.status, 200);
  assert.ok(Number(response.headers.get('content-length')) > 2 * 1024 * 1024);
  assert.equal((await fetch(origin + '/api/question-images', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Buffer.from('not an image') })).status, 400);
  console.log(`10 large photos: HOST_CREATE_ROOM ${before} -> ${after} bytes; photo bytes use cached HTTP files.`);
});

test('time sync ignores an incorrect device wall clock and echoes a measured time probe', async () => {
  let monotonic = 100;
  const clock = createServerClock(() => monotonic, 61000);
  monotonic = 200;
  clock.sync(100, 1000, 1000);
  assert.equal(clock.now(), 1050);
  monotonic = 1200;
  assert.equal(clock.now(), 2050);
  clock.observe(999999);
  assert.equal(clock.now(), 2050, 'A delayed snapshot must not replace an RTT-based clock sample');
  const client = await new Client().ready();
  const before = Date.now();
  client.send({ type: 'TIME_SYNC', clientSentAt: 123.5 });
  const sync = await client.wait(m => m.type === 'TIME_SYNC');
  assert.equal(sync.clientSentAt, 123.5);
  assert.ok(sync.serverReceivedAt >= before && sync.serverNow >= sync.serverReceivedAt);
});

test('section covers, question audio privacy, host transitions and bonus scoring work end to end', async () => {
  const bank = quiz(3);
  bank.sections = [
    { id:'round-1', name:'Main Round', coverImageUrl:'data:image/png;base64,' + tinyPng.toString('base64') },
    { id:'round-2', name:'Bonus Finale', isBonus:true, defaultPoints:10000, coverImageUrl:'https://example.com/future-cover.webp' },
  ];
  bank.questions[0].sectionId = bank.questions[1].sectionId = 'round-1';
  bank.questions[2].sectionId = 'round-2'; bank.questions[2].points = 10000; bank.questions[2].isBonus = true;
  bank.questions[0].audio = { name:'Mystery.wav', url:'', localOnly:true, startSeconds:0.1, endSeconds:0.8, loop:true };
  const { client, created } = await host(bank);
  let participant = await join(created.roomCode, 'SectionPlayer');
  const playerId = participant.joined.player.id;
  client.send({ type:'HOST_START_GAME', roomCode:created.roomCode });
  const intro = await client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'SECTION_INTRO');
  assert.equal(intro.room.currentSection.name, 'Main Round');
  assert.equal(intro.room.sectionCount, 2);
  assert.equal(intro.room.currentSection.questionCount, 2);
  assert.equal(intro.room.currentQuestion, undefined);
  assert.equal(intro.room.quiz.sections, undefined);
  assert.equal(JSON.stringify(intro).includes('future-cover'), false);
  assert.equal((await fetch(origin + intro.room.currentSection.coverImageUrl)).status, 200);
  const deniedFrom = participant.client.messages.length;
  participant.client.send({ type:'HOST_BEGIN_SECTION', roomCode:created.roomCode });
  await participant.client.wait(message => message.type === 'ERROR', deniedFrom);
  client.send({ type:'HOST_BEGIN_SECTION', roomCode:created.roomCode });
  for (let index = 0; index < 3; index++) {
    const start = await client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'QUESTION' && message.room.currentQuestionIndex === index);
    const phoneStart = await participant.client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'QUESTION' && message.room.currentQuestionIndex === index);
    assert.equal(phoneStart.room.currentQuestion.audio, undefined);
    if (index === 0) assert.equal(start.room.currentQuestion.audio.name, 'Mystery.wav');
    const ackFrom = participant.client.messages.length;
    participant.client.send({ type:'PLAYER_SUBMIT_ANSWER', roomCode:created.roomCode, playerId, optionIndex:index % 4, clientTimestamp:Date.now(), questionId:`q${index}`, questionStartedAt:start.room.questionStartedAt });
    const answer = await participant.client.wait(message => message.type === 'ANSWER_ACCEPTED', ackFrom);
    if (index === 2) assert.equal(answer.pointsEarned, 10000, 'A bonus question includes streak points within its configured maximum');
    client.send({ type:'HOST_REVEAL_QUESTION', roomCode:created.roomCode });
    const revealed = await participant.client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'REVEAL' && message.room.currentQuestionIndex === index);
    assert.equal(revealed.room.currentQuestion.audio, undefined);
    client.send({ type:'HOST_SHOW_LEADERBOARD', roomCode:created.roomCode });
    await client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'LEADERBOARD' && message.room.currentQuestionIndex === index);
    if (index < 2) {
      client.send({ type:'HOST_NEXT_QUESTION', roomCode:created.roomCode });
      if (index === 1) {
        const bonus = await client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'SECTION_INTRO' && message.room.currentSection.id === 'round-2');
        assert.equal(bonus.room.currentQuestion, undefined);
        assert.equal(bonus.room.currentSection.maxPoints, 10000);
        participant.client.socket.terminate();
        const resumed = await new Client().ready(); resumed.send({ type:'RESUME_SESSION', token:participant.joined.resumeToken });
        const restored = await resumed.wait(message => message.type === 'ROOM_RESUMED');
        assert.equal(restored.room.status, 'SECTION_INTRO'); assert.equal(restored.room.currentSection.id, 'round-2');
        participant = { ...participant, client:resumed };
        client.send({ type:'HOST_BEGIN_SECTION', roomCode:created.roomCode });
      }
    }
  }
  client.send({ type:'HOST_SHOW_PODIUM', roomCode:created.roomCode });
  const summary = await participant.client.wait(message => message.type === 'SELF_UPDATED');
  assert.equal(summary.player.answerHistory.length, 3);
});

test('60 phones receive bounded media-free snapshots even when the host attaches a large music file', async () => {
  const source = quiz(60);
  source.sections = Array.from({ length:6 }, (_, index) => ({ id:`s${index}`, name:`Section ${index + 1}`, coverImageUrl:'data:image/png;base64,' + tinyPng.toString('base64') }));
  const audio = attachedQuestionAudio(new File([wav(120)], 'Host-only.wav', { type:'audio/wav' }));
  source.questions = source.questions.map((question, index) => ({ ...question, sectionId:`s${Math.floor(index / 10)}`, audio }));
  let progress = 0;
  const prepared = await prepareQuizAudio(source, () => progress++);
  assert.equal(progress, 60);
  const encoded = JSON.stringify({ type:'HOST_CREATE_ROOM', quiz:prepared });
  assert.ok(Buffer.byteLength(encoded) < 30000, 'The socket message must contain metadata, not music bytes');
  assert.equal(encoded.includes('data:audio'), false);
  const { client, created } = await host(prepared);
  const phones = await Promise.all(Array.from({ length:60 }, (_, index) => join(created.roomCode, `Media${index}`)));
  client.send({ type:'HOST_START_GAME', roomCode:created.roomCode });
  await client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'SECTION_INTRO');
  client.send({ type:'HOST_BEGIN_SECTION', roomCode:created.roomCode });
  const snapshots = await Promise.all(phones.map(phone => phone.client.wait(message => message.type === 'ROOM_UPDATED' && message.room.status === 'QUESTION')));
  for (const snapshot of snapshots) {
    assert.equal(snapshot.room.currentQuestion.audio, undefined);
    assert.equal(snapshot.room.quiz.sections, undefined);
    assert.deepEqual(snapshot.room.quiz.questions, []);
    assert.equal(JSON.stringify(snapshot).includes('data:'), false);
    assert.ok(Buffer.byteLength(JSON.stringify(snapshot)) < 30000);
  }
  console.log(`Sectioned 60-player snapshot: ${Buffer.byteLength(JSON.stringify(snapshots[0]))} bytes; question-audio bytes sent to phones: 0.`);
});

test('production serves compressed assets with immutable caching and fresh HTML', async () => {
  const index = await fetch(origin);
  assert.match(index.headers.get('cache-control')!, /no-cache/);
  const html = await index.text();
  assert.match(html, /<title>Xeno's Quiz Engine - Live Multiplayer Trivia<\/title>/);
  assert.equal(/VelocityQuiz|Velocity Quiz|Velcocity Quiz/i.test(html), false);
  const script = html.match(/src="([^"]+\.js)"/)!;
  assert.ok(script);
  const response = await fetch(origin + script[1], { headers: { 'Accept-Encoding': 'br' } });
  assert.equal(response.headers.get('content-encoding'), 'br');
  assert.match(response.headers.get('cache-control')!, /immutable/);
  assert.match(response.headers.get('content-type')!, /javascript/);
  const bytes = await response.text();
  assert.ok(bytes.length > 100);
  const disk = await readFile('dist' + script[1] + '.br');
  assert.equal(Number(response.headers.get('content-length')), disk.length);
  assert.equal((await fetch(origin + '/api/health')).status, 200);
});
