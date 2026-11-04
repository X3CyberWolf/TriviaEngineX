import type { GameRoom, Player } from '../types/quiz.js';

export function publicPlayer(player: Player): Player {
  const { answerHistory, lastAnswer, ...summary } = player;
  return summary;
}

export function roomSnapshot(room: GameRoom, isHost = false): GameRoom {
  const { lobbyMusic, lobbyMusicPlaying, ...publicRoom } = room;
  const question = room.quiz.questions[room.currentQuestionIndex];
  let currentQuestion = room.status === 'SECTION_INTRO' ? undefined : question;
  if (question && room.status === 'QUESTION') {
    const { correctOptionIndex, explanation, ...visible } = question;
    currentQuestion = { ...visible, correctOptionIndex: -1 };
  }
  if (currentQuestion && !isHost) { const { audio, ...visible } = currentQuestion; currentQuestion = visible; }
  const activeSections = (room.quiz.sections ?? []).filter(section => room.quiz.questions.some(item => item.sectionId === section.id));
  const section = activeSections.find(section => section.id === question?.sectionId);
  const members = section ? room.quiz.questions.filter(item => item.sectionId === section.id) : [];
  return {
    ...publicRoom,
    ...(isHost ? { lobbyMusic, lobbyMusicPlaying } : {}),
    quiz: { ...room.quiz, questions: [], sections: undefined },
    sectionCount: activeSections.length || undefined,
    currentSection: section ? { ...section, index: activeSections.indexOf(section) + 1, questionCount: members.length,
      questionNumber: members.findIndex(item => item.id === question?.id) + 1, minPoints: Math.min(...members.map(item => item.points)), maxPoints: Math.max(...members.map(item => item.points)) } : undefined,
    questionCount: room.quiz.questions.length,
    currentQuestion,
    players: Object.fromEntries(Object.entries(room.players).map(([id, player]) => [id, publicPlayer(player)])),
    answeredCount: Object.keys(room.answers).length,
    answers: room.status === 'QUESTION' ? {} : Object.fromEntries(
      Object.entries(room.answers).map(([id, answer]) => {
        const { questionText, ...summary } = answer;
        return [id, summary];
      }),
    ),
  };
}
