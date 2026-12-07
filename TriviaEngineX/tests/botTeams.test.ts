import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GameRoom, Player } from '../src/types/quiz.js';
import { roomSnapshot } from '../src/server/roomSnapshot.js';
import { setMode, pairBots, splitBotTeam, openTeamRound, currentTurn, chooseOption, lockOption, closeTeamRound, resetTeams, changePair, matchReport } from '../src/server/teams.js';
import { entryLabel, teamForPlayer } from '../src/utils/teams.js';

function fixture(): GameRoom {
  const players: Record<string, Player> = {};
  for (const id of ['a', 'b', 'c', 'd', 'e', 'human']) players[id] = {
    id, nickname: id, avatar: '⚡', connected: true, score: 0, streak: 0, highestStreak: 0,
    totalAnswerTimeMs: 0, answersCount: 0, ...(id === 'human' ? {} : { isSimulated: true, botCorrectTarget: 1 })
  };
  return { code: 'TEST', quiz: { id: 'q', title: 'Quiz', description: '', category: 'Test', createdAt: 1,
    questions: [0, 1].map(i => ({ id: String(i), text: 'Question', options: ['A', 'B'], correctOptionIndex: 0, timeLimit: 10, points: 1000 })) },
    status: 'LOBBY', currentQuestionIndex: -1, questionStartedAt: 0, timeLimit: 10, players, answers: {}, maxPlayers: 60, createdAt: 1,
    settings: { speedScoring: true, streakBonus: true, autoAdvanceCountdown: false, botCorrectTarget: 1 } };
}

test('host can pair chosen bots, bulk pair and split without changing human membership', () => {
  const room = fixture();
  assert.ok(pairBots(room, ['a', 'b']));
  setMode(room, 'mixed');
  assert.ok(pairBots(room, ['a', 'human']));
  assert.ok(pairBots(room, ['a', 'a']));
  assert.equal(pairBots(room, ['a', 'c']), undefined);
  assert.deepEqual(teamForPlayer(room, 'a')?.memberIds, ['a', 'c']);
  assert.ok(pairBots(room, ['a', 'b']));
  assert.equal(pairBots(room), undefined);
  assert.equal(Object.values(room.teams!).filter(t => t.isSimulated && t.memberIds.length === 2).length, 2);
  assert.equal(teamForPlayer(room, 'e')?.memberIds.length, 1);
  assert.ok(changePair(room, 'human', 'invite', 'e'));
  assert.ok(splitBotTeam(room, teamForPlayer(room, 'human')!.id));
  assert.equal(splitBotTeam(room, teamForPlayer(room, 'a')!.id), undefined);
  assert.equal(teamForPlayer(room, 'a')?.memberIds.length, 1);
  assert.equal(teamForPlayer(room, 'c')?.memberIds.length, 1);
  assert.equal(room.players.a.botCorrectTarget, 1);
  room.status = 'QUESTION';
  assert.ok(pairBots(room));
  assert.ok(splitBotTeam(room, teamForPlayer(room, 'b')!.id));
});

test('player snapshots omit bot metadata, host snapshots preserve it and labels are neutral', () => {
  const room = fixture(); setMode(room, 'mixed'); pairBots(room, ['a', 'b']);
  const team = teamForPlayer(room, 'a')!; team.botCorrectTarget = 0;
  const publicRoom = roomSnapshot(room); const hostRoom = roomSnapshot(room, true);
  assert.equal(JSON.stringify(publicRoom).includes('isSimulated'), false);
  assert.equal(JSON.stringify(publicRoom).includes('botCorrectTarget'), false);
  assert.equal(hostRoom.players.a.isSimulated, true);
  assert.equal(hostRoom.teams![team.id].isSimulated, true);
  assert.equal(hostRoom.teams![team.id].botCorrectTarget, 0);
  assert.deepEqual(publicRoom.availablePartnerIds, ['human']);
  assert.equal(entryLabel(publicRoom, publicRoom.teams![team.id]), 'Duo');
  assert.equal(entryLabel(publicRoom, teamForPlayer(publicRoom, 'e')!), entryLabel(publicRoom, teamForPlayer(publicRoom, 'human')!));
});

test('simulated duo rotates captain, locks once per round, retains target on restart, and stays out of calibration', () => {
  const room = fixture(); setMode(room, 'duo'); pairBots(room, ['a', 'b']);
  const team = teamForPlayer(room, 'a')!; team.botCorrectTarget = 2;
  for (let i = 0; i < 2; i++) {
    room.status = 'QUESTION'; room.currentQuestionIndex = i; room.answers = {}; openTeamRound(room);
    const captain = team.memberIds[i]; const partner = team.memberIds[1-i];
    assert.equal(currentTurn(room, team)?.captainId, captain);
    chooseOption(room, team, partner, 1, 100); chooseOption(room, team, captain, 0, 200);
    assert.equal(lockOption(room, team, partner, 1, 200), false);
    assert.equal(lockOption(room, team, captain, 0, 200), true);
    assert.equal(lockOption(room, team, captain, 0, 200), false);
    assert.equal(room.answeredCount, 1);
    room.status = 'REVEAL';
    closeTeamRound(room, (entry, option) => { assert.equal(entry.id, team.id); assert.equal(option, 0); entry.answersCount++; });
  }
  assert.equal(team.answersCount, 2);
  assert.ok(matchReport(room).rounds.every(round => round.entries.every(entry => entry.teamId !== team.id)));
  resetTeams(room);
  assert.equal(room.teams![team.id].botCorrectTarget, 2);
  assert.equal(room.teams![team.id].answersCount, 0);
  assert.deepEqual(room.teams![team.id].memberIds, ['a', 'b']);
});
