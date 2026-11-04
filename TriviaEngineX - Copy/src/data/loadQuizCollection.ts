import type { Quiz } from '../types/quiz';
import { readCustomQuizzes } from './customQuizStorage';

export async function loadQuizCollection(): Promise<Quiz[]> {
  const [{ DEFAULT_QUIZZES }, custom] = await Promise.all([import('./defaultQuizzes'), readCustomQuizzes()]);
  return [...custom, ...DEFAULT_QUIZZES];
}
