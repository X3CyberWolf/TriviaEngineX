import type { Quiz } from '../types/quiz';

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be read. Choose it again.'));
    reader.readAsDataURL(file);
  });
}

export async function resizeQuestionImage(file: File, maxSide = 1280, quality = 0.8, preserveAnimation = true): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 30 * 1024 * 1024) throw new Error('Choose a photo smaller than 30 MB.');
  // Keep animation intact; rasterise other formats for predictable photo size.
  if (file.type === 'image/gif' && preserveAnimation) {
    if (file.size > 8 * 1024 * 1024) throw new Error('Choose an animated GIF smaller than 8 MB.');
    return readDataUrl(file);
  }
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const type = /png|webp|gif|svg/.test(file.type) ? 'image/webp' : 'image/jpeg';
    const resized = canvas.toDataURL(type, quality);
    if (ratio === 1 && file.size < resized.length * 0.75 && (preserveAnimation || file.type !== 'image/gif') && /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) return readDataUrl(file);
    if (resized.length > 8 * 1024 * 1024) throw new Error('This image is still too large. Choose a smaller photo.');
    return resized;
  } catch (error) { throw new Error(error instanceof Error ? error.message : 'This image format could not be opened.'); }
  finally { URL.revokeObjectURL(url); }
}

export async function prepareQuizImages(quiz: Quiz, onProgress: (done: number, total: number) => void): Promise<Quiz> {
  const embedded = [...new Set([...quiz.questions.map(q => q.imageUrl), ...(quiz.sections ?? []).map(section => section.coverImageUrl)].filter((url): url is string => !!url?.startsWith('data:image/')))];
  const urls = new Map<string, string>();
  let index = 0;
  let done = 0;
  // Bound upload concurrency so photos leave room for game traffic.
  await Promise.all(Array.from({ length: Math.min(3, embedded.length) }, async () => {
    while (index < embedded.length) {
      const source = embedded[index++];
      if (!/^data:image\/[^;]+;base64,/.test(source)) throw new Error('Reattach this saved image in the quiz editor before hosting.');
      const comma = source.indexOf(',');
      const type = source.slice(5, source.indexOf(';'));
      const binary = atob(source.slice(comma + 1));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (bytes.length > 8 * 1024 * 1024) throw new Error('A saved photo is too large. Reattach it in the quiz editor to resize it.');
      const response = await fetch('/api/question-images', { method: 'POST', headers: { 'Content-Type': type }, body: bytes, signal: AbortSignal.timeout(60000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'An image could not be uploaded. Please try again.');
      urls.set(source, result.url);
      onProgress(++done, embedded.length);
    }
  }));
  return { ...quiz, sections: quiz.sections?.map(section => ({ ...section, coverImageUrl: section.coverImageUrl ? urls.get(section.coverImageUrl) ?? section.coverImageUrl : undefined })), questions: quiz.questions.map(question => ({ ...question, imageUrl: question.imageUrl ? urls.get(question.imageUrl) ?? question.imageUrl : undefined })) };
}
