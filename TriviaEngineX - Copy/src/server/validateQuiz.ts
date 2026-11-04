import type { Quiz } from '../types/quiz.js';

export function validQuiz(quiz: Quiz) {
  if (!quiz || typeof quiz.title !== 'string' || !quiz.title.trim() || !Array.isArray(quiz.questions) || !quiz.questions.length || quiz.questions.length > 2000) return false;
  if (quiz.sections !== undefined && (!Array.isArray(quiz.sections) || quiz.sections.length > 200 || quiz.sections.some(section => !section || typeof section.id !== 'string' || typeof section.name !== 'string' || !section.name.trim() || section.name.length > 100 || (section.defaultPoints !== undefined && (!Number.isFinite(section.defaultPoints) || section.defaultPoints < 0 || section.defaultPoints > 100000))))) return false;
  const sections = new Map((quiz.sections ?? []).map(section => [section.id, section]));
  if (sections.size !== (quiz.sections?.length ?? 0) || new Set(quiz.questions.map(question => question?.id)).size !== quiz.questions.length) return false;
  return quiz.questions.every(question => {
    if (!question || typeof question.id !== 'string' || typeof question.text !== 'string' || !question.text.trim() || !Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4 || !question.options.every(option => typeof option === 'string' && option.trim()) || !Number.isInteger(question.correctOptionIndex) || question.correctOptionIndex < 0 || question.correctOptionIndex >= question.options.length || !Number.isFinite(question.timeLimit) || question.timeLimit < 1 || question.timeLimit > 600 || !Number.isFinite(question.points) || question.points < 0 || question.points > 100000) return false;
    if (sections.size && !sections.has(question.sectionId ?? '')) return false;
    const bonus = question.isBonus || sections.get(question.sectionId ?? '')?.isBonus;
    if (bonus && (!Number.isInteger(question.points) || question.points < 5000 || question.points > 10000)) return false;
    const audio = question.audio;
    return !audio || (typeof audio.name === 'string' && audio.name.length <= 160 && typeof audio.url === 'string' && ((audio.localOnly === true && audio.url === '') || (audio.localOnly !== true && /^https?:\/\//i.test(audio.url))) && !audio.file && Number.isFinite(audio.startSeconds) && audio.startSeconds >= 0 && audio.startSeconds <= 86400 && (audio.endSeconds === undefined || (Number.isFinite(audio.endSeconds) && audio.endSeconds > audio.startSeconds && audio.endSeconds <= 86400)) && typeof audio.loop === 'boolean');
  });
}
