import type { Quiz, QuestionAudio } from '../types/quiz';

export const QUESTION_AUDIO_ACCEPT = '.mp3,.m4a,.wav,.aac,.ogg,.flac,.webm';
export function attachedQuestionAudio(file: File): QuestionAudio {
  if (!/\.(mp3|m4a|wav|aac|ogg|flac|webm)$/i.test(file.name) || !file.size || file.size > 20 * 1024 * 1024) throw new Error('Choose an audio file up to 20 MB. Short MP3 clips use less memory.');
  return { name: file.name, url: '', file, localOnly: true, startSeconds: 0, loop: true };
}

// The host plays saved Blobs directly. The server needs clip settings only;
// neither an upload nor a base64 expansion is needed to start a music question.
export async function prepareQuizAudio(quiz: Quiz, onProgress: (done: number, total: number) => void): Promise<Quiz> {
  let done = 0;
  const total = quiz.questions.filter(question => question.audio?.file).length;
  return { ...quiz, questions: quiz.questions.map(question => {
    if (!question.audio) return question;
    const { file, ...audio } = question.audio;
    if (file) {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a question clip up to 20 MB.');
      onProgress(++done, total);
      return { ...question, audio: { ...audio, url: '', localOnly: true } };
    }
    if (!/^https?:\/\//i.test(audio.url)) throw new Error('Choose an uploaded clip or a direct HTTP/HTTPS audio-file URL.');
    return { ...question, audio: { ...audio, localOnly: false } };
  }) };
}
