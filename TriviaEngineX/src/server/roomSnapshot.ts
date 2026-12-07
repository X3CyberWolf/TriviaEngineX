import type { GameRoom, Player } from '../types/quiz.js';

export function publicPlayer<T extends Player>(player: T, isHost = false) {
  const { answerHistory, lastAnswer, botCorrectTarget, isSimulated, ...summary } = player;
  return isHost ? { ...summary, ...(isSimulated ? { isSimulated } : {}), ...(botCorrectTarget !== undefined ? { botCorrectTarget } : {}) } : summary;
}

const sectionCache = new WeakMap<GameRoom['quiz'], { count: number; byQuestion: Map<string, NonNullable<GameRoom['currentSection']>> }>();
function sectionsFor(quiz: GameRoom['quiz']) {
  const cached = sectionCache.get(quiz); if (cached) return cached;
  const grouped = new Map<string, typeof quiz.questions>();
  for (const q of quiz.questions) if (q.sectionId) { const list = grouped.get(q.sectionId) ?? []; list.push(q); grouped.set(q.sectionId, list); }
  const byQuestion = new Map<string, NonNullable<GameRoom['currentSection']>>(); let count = 0;
  for (const section of quiz.sections ?? []) { const members = grouped.get(section.id); if (!members?.length) continue; count++;
    const minPoints = Math.min(...members.map(q => q.points)), maxPoints = Math.max(...members.map(q => q.points));
    members.forEach((q, i) => byQuestion.set(q.id, { ...section, index: count, questionCount: members.length, questionNumber: i + 1, minPoints, maxPoints }));
  }
  const result = { count, byQuestion }; sectionCache.set(quiz, result); return result;
}
export function roomSnapshot(room: GameRoom, isHost = false): GameRoom {
  const { lobbyMusic, lobbyMusicPlaying, ...publicRoom } = room;
  const { botCorrectTarget, ...playerSettings } = room.settings;
  const question = room.quiz.questions[room.currentQuestionIndex];
  let currentQuestion = room.status === 'SECTION_INTRO' ? undefined : question;
  if (question && room.status === 'QUESTION') {
    const { correctOptionIndex, explanation, ...visible } = question;
    currentQuestion = { ...visible, correctOptionIndex: -1 };
  }
  if (currentQuestion && !isHost) { const { audio, ...visible } = currentQuestion; currentQuestion = visible; }
  const sections = sectionsFor(room.quiz);
  return {
    ...publicRoom,
    settings: isHost ? room.settings : playerSettings,
    ...(isHost ? { lobbyMusic, lobbyMusicPlaying } : {}),
    quiz: { ...room.quiz, questions: [], sections: undefined },
    sectionCount: sections.count || undefined,
    currentSection: question ? sections.byQuestion.get(question.id) : undefined,
    questionCount: room.quiz.questions.length,
    currentQuestion,
    players: Object.fromEntries(Object.entries(room.players).map(([id, player]) => [id, publicPlayer(player, isHost)])),
    ...(room.teams && { teams: Object.fromEntries(Object.values(room.teams).map(team => [team.id, publicPlayer(team, isHost)])) }),
    ...(room.teams && room.status === 'LOBBY' && { availablePartnerIds: Object.values(room.teams)
      .filter(team => !team.isSimulated && team.memberIds.length === 1 && room.players[team.memberIds[0]])
      .map(team => team.memberIds[0]) }),
    answeredCount: room.teams ? room.answeredCount ?? 0 : Object.keys(room.answers).length,
    answers: room.status === 'QUESTION' ? {} : Object.fromEntries(
      Object.entries(room.answers).map(([id, answer]) => {
        const { questionText, duoRecap, duoAgreed, ...summary } = answer;
        return [id, summary];
      }),
    ),
  };
}

export function diffRoom(previous:GameRoom,snapshot:GameRoom):{patch:Partial<GameRoom>;removed:(keyof GameRoom)[]} {
  const patch:Partial<GameRoom>={},removed:(keyof GameRoom)[]=[];
  for(const key of Object.keys(previous) as (keyof GameRoom)[])if(previous[key]!==undefined&&snapshot[key]===undefined)removed.push(key);
  for(const key of Object.keys(snapshot) as (keyof GameRoom)[])if(snapshot[key]!==undefined&&(JSON.stringify(previous[key])!==JSON.stringify(snapshot[key])||(key==='answers'&&previous.questionStartedAt!==snapshot.questionStartedAt)))Object.assign(patch,{[key]:snapshot[key]});
  return {patch,removed};
}
