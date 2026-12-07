import type { GameRoom, Competitor, AnswerRecord } from '../types/quiz.js';
import { calculateSpeedPoints } from '../utils/scoring.js';
const roundBefore = new WeakMap<GameRoom, Map<string, { score: number; streak: number; highestStreak: number; totalAnswerTimeMs: number; answersCount: number; correctAnswersCount?: number; lastAnswer?: AnswerRecord; historyLength: number }>>();
function capture(entry: Competitor) {return {score:entry.score,streak:entry.streak,highestStreak:entry.highestStreak,totalAnswerTimeMs:entry.totalAnswerTimeMs,answersCount:entry.answersCount,correctAnswersCount:entry.correctAnswersCount,lastAnswer:entry.lastAnswer,historyLength:entry.answerHistory?.length??0};}
function rememberLateEntry(room: GameRoom, entry: Competitor) {const saved=roundBefore.get(room);if(saved&&!saved.has(entry.id))saved.set(entry.id,capture(entry));}
export function recordAnswer(room: GameRoom, entry: Competitor, optionIndex: number, timeTakenMs: number): AnswerRecord {
  rememberLateEntry(room,entry);
  const question = room.quiz.questions[room.currentQuestionIndex];
  const isCorrect = optionIndex === question.correctOptionIndex;
  const result = calculateSpeedPoints(isCorrect, room.settings.speedScoring ? timeTakenMs : 0,
    question.timeLimit, question.points, entry.streak, room.settings.streakBonus);
  const pointsEarned = question.isBonus ? Math.min(question.points, result.points) : result.points;
  const answer: AnswerRecord = { questionId: question.id, questionText: question.text,
    optionIndex, timeTakenMs, isCorrect, pointsEarned, questionNumber: room.currentQuestionIndex + 1, outcome: 'answered',
    breakdown: { basePoints: result.basePoints, speedBonus: result.speedBonus, streakBonus: result.streakBonus, capReduction: result.points - pointsEarned } };
  entry.score += pointsEarned;
  entry.streak = isCorrect ? entry.streak + 1 : 0;
  entry.highestStreak = Math.max(entry.highestStreak, entry.streak);
  entry.totalAnswerTimeMs += timeTakenMs;
  entry.answersCount += 1;
  entry.correctAnswersCount = (entry.correctAnswersCount || 0) + Number(isCorrect);
  entry.lastAnswer = answer;
  (entry.answerHistory ??= []).push(answer);
  room.answers[entry.id] = answer;
  return answer;
}

export function recordMisses(room: GameRoom) {
  for (const entry of Object.values(room.teams ?? room.players)) {
    if (room.answers[entry.id]) continue;
    rememberLateEntry(room,entry);
    entry.streak = 0;
    const question = room.quiz.questions[room.currentQuestionIndex];
    const miss: AnswerRecord = { questionId: question.id, questionText: question.text, questionNumber: room.currentQuestionIndex + 1,
      outcome: 'missed', optionIndex: -1, timeTakenMs: 0, isCorrect: false, pointsEarned: 0 };
    entry.lastAnswer = miss; (entry.answerHistory ??= []).push(miss);
  }
}
export function rememberRound(room: GameRoom) {
  roundBefore.set(room,new Map(Object.values(room.teams??room.players).map(entry=>[entry.id,capture(entry)])));
}
export function hasRoundSnapshot(room: GameRoom) {return roundBefore.has(room);}
export function restoreRound(room: GameRoom) {
          for (const entry of Object.values(room.teams ?? room.players)) {
            const previous = roundBefore.get(room)!.get(entry.id);
            if (!previous) continue;
            const { historyLength, ...stats } = previous;
            Object.assign(entry, stats); entry.answerHistory = (entry.answerHistory ?? []).slice(0, historyLength);
            const q = room.quiz.questions[room.currentQuestionIndex];
            entry.answerHistory.push({ questionId: q.id, questionText: q.text, questionNumber: room.currentQuestionIndex + 1, outcome: 'void', optionIndex: -1, timeTakenMs: 0, isCorrect: false, pointsEarned: 0 });
          }
  room.answers = {}; room.answeredCount = 0;
}
