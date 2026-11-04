import type { Quiz } from '../types/quiz';

const LEGACY_KEY = 'velocity_custom_quizzes';
let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('xenos-quiz-engine', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('quizzes');
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onblocked = () => { database = undefined; reject(new Error('Quiz storage is busy. Close older tabs and retry.')); };
  });
}
function validQuizzes(value: unknown): Quiz[] {
  return Array.isArray(value) ? value.filter((quiz): quiz is Quiz => quiz && typeof quiz.id === 'string' && typeof quiz.title === 'string' && Array.isArray(quiz.questions) && quiz.isCustom === true) : [];
}
export async function readCustomQuizzes(): Promise<Quiz[]> {
  try {
    const db = await openDatabase();
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction('quizzes', 'readonly').objectStore('quizzes').get('custom');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (value !== undefined) return validQuizzes(value);
  } catch { /* Older saved collections remain readable if IndexedDB is blocked. */ }
  try { return validQuizzes(JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]')); } catch { return []; }
}
export async function saveCustomQuizzes(quizzes: Quiz[]): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('quizzes', 'readwrite');
      transaction.objectStore('quizzes').put(quizzes, 'custom');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    try { localStorage.removeItem(LEGACY_KEY); } catch {}
  } catch {
    if (quizzes.some(quiz => quiz.questions.some(question => question.audio?.file))) throw new Error('This browser could not save uploaded audio. Allow browser storage, or remove the clips and save again.');
    // Small quizzes still work when a browser disables IndexedDB.
    try { localStorage.setItem(LEGACY_KEY, JSON.stringify(quizzes)); }
    catch { throw new Error('This device could not save the quiz. Free some browser storage and save again before closing this tab.'); }
  }
}
