import type { Competitor, GameMode, GameRoom, Team } from '../types/quiz.js';

export const modeNames: Record<GameMode, string> = {
  classic: 'Classic Solo',
  duo: 'Duo Teams',
  mixed: 'Mixed Competitive',
};

export function teamForPlayer(room: GameRoom, playerId: string): Team | undefined {
  if (!room.teams) return;
  return Object.values(room.teams).find(team => team.memberIds.includes(playerId));
}

export function rankedEntries(room: GameRoom): Competitor[] {
  return Object.values(room.teams ?? room.players)
    .sort((a, b) => Number(b.answersCount > 0) - Number(a.answersCount > 0) || b.score - a.score || a.totalAnswerTimeMs - b.totalAnswerTimeMs);
}

export function entryLabel(room: GameRoom, entry: Competitor): string {
  if (!room.teams) return '';
  return room.teams[entry.id]?.memberIds.length === 2 ? 'Duo' : room.settings.mode === 'mixed' ? 'Solo + mirror' : 'Solo';
}

export function startIssue(room: GameRoom): string | undefined {
  if (!room.teams) return;
  const teams = Object.values(room.teams);
  if (!teams.some(team => team.memberIds.some(id => room.players[id]?.connected))) return 'Waiting for players to join.';
  if (room.settings.mode === 'duo' && teams.some(team => !team.isSimulated &&
    (team.memberIds.length !== 2 || team.memberIds.some(id => !room.players[id]?.connected)))) {
    const blocked = teams.filter(t => !t.isSimulated && (t.memberIds.length !== 2 || t.memberIds.some(id => !room.players[id]?.connected))).flatMap(t => t.memberIds.filter(id => t.memberIds.length !== 2 || !room.players[id]?.connected).map(id => `${room.players[id]?.nickname ?? 'Unknown'} (${room.players[id]?.connected ? 'unpaired' : 'waiting for reconnection'})`));
    return `Blocked seats: ${blocked.join(', ')}. Pair or release these seats.`;
  }
}
