import type { Quiz } from '../types/quiz';
import { readCustomQuizMetadata } from './customQuizStorage';

export async function loadQuizCollection(): Promise<Quiz[]> {
  const [{ DEFAULT_QUIZZES }, custom] = await Promise.all([import('./defaultQuizzes'), readCustomQuizMetadata()]);
  return [...custom, ...DEFAULT_QUIZZES];
}
