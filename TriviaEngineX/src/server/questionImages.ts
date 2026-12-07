import express, { type Express } from 'express';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Quiz } from '../types/quiz.js';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_STORE_BYTES = 128 * 1024 * 1024;
const UNCLAIMED_TTL = 15 * 60 * 1000;
interface StoredImage { id: string; file: string; type: string; size: number; touched: number; rooms: Set<string> }

function validImage(bytes: Buffer, type: string) {
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'image/gif') return /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6));
  return type === 'image/avif' && bytes.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(bytes.toString('ascii', 8, 32));
}

export async function installQuestionImages(app: Express) {
  const directory = await mkdtemp(path.join(tmpdir(), 'xenos-question-images-'));
  const images = new Map<string, StoredImage>();
  const writes = new Map<string, Promise<StoredImage>>();
  const roomImages = new Map<string, Set<string>>();
  let totalBytes = 0;

  async function store(bytes: Buffer, type: string) {
    type = type.toLowerCase().replace('image/jpg', 'image/jpeg');
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || !validImage(bytes, type)) throw new Error('Choose a supported image under 8 MB.');
    const id = createHash('sha256').update(type).update(bytes).digest('hex');
    const existing = images.get(id);
    if (existing) { existing.touched = Date.now(); return existing; }
    const writing = writes.get(id);
    if (writing) return writing;
    if (totalBytes + bytes.length > MAX_STORE_BYTES) throw new Error('Image storage is full. Wait for unused uploads to clear or use smaller images.');
    totalBytes += bytes.length;
    const operation = (async () => {
      const image: StoredImage = { id, type, size: bytes.length, file: path.join(directory, id), touched: Date.now(), rooms: new Set() };
      try { await writeFile(image.file, bytes); images.set(id, image); return image; }
      catch (error) { totalBytes -= bytes.length; throw error; }
      finally { writes.delete(id); }
    })();
    writes.set(id, operation);
    return operation;
  }

  app.post('/api/question-images', (req, res, next) => {
    if (Number(req.headers['content-length']) > MAX_IMAGE_BYTES) { res.status(413).json({ error: 'The image is too large. Use an image under 8 MB.' }); return; }
    next();
  }, express.raw({ type: () => true, limit: MAX_IMAGE_BYTES }), async (req, res) => {
    try {
      const type = String(req.headers['content-type'] || '').split(';')[0].trim();
      const image = await store(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), type);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ url: `/api/question-images/${image.id}` });
    } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'The image could not be uploaded.' }); }
  });
  app.use('/api/question-images', (error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (error?.type === 'entity.too.large') { res.status(413).json({ error: 'The image is too large. Use an image under 8 MB.' }); return; }
    next(error);
  });
  app.get('/api/question-images/:id', (req, res) => {
    const image = images.get(req.params.id);
    if (!image) { res.status(404).end(); return; }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', `"${image.id}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(image.type).sendFile(image.file);
  });
  const cleanup = setInterval(() => {
    for (const [id, image] of images) {
      if (!image.rooms.size && Date.now() - image.touched > UNCLAIMED_TTL) {
        images.delete(id); totalBytes -= image.size; void rm(image.file, { force: true }).catch(() => {});
      }
    }
  }, 60000);
  cleanup.unref();

  return {
    async prepareQuiz(code: string, quiz: Quiz): Promise<Quiz> {
      const ids = new Set<string>();
      const prepare = async (source: string | undefined) => {
        let imageUrl = source;
        const embedded = imageUrl && /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([a-z0-9+/=\s]+)$/i.exec(imageUrl);
        if (embedded) { const image = await store(Buffer.from(embedded[2], 'base64'), embedded[1]); imageUrl = `/api/question-images/${image.id}`; }
        const id = imageUrl?.match(/^\/api\/question-images\/([a-f0-9]{64})$/)?.[1];
        if (id) { if (!images.has(id)) throw new Error('A question or cover image expired. Open the saved quiz and host it again.'); ids.add(id); }
        return imageUrl;
      };
      const questions: Quiz['questions'] = [];
      for (const question of quiz.questions) questions.push({ ...question, imageUrl: await prepare(question.imageUrl) });
      const sections = [];
      for (const section of quiz.sections ?? []) sections.push({ ...section, coverImageUrl: await prepare(section.coverImageUrl) });
      for (const id of ids) images.get(id)!.rooms.add(code);
      for (const old of roomImages.get(code) ?? []) if (!ids.has(old)) { const image=images.get(old); if(image){image.rooms.delete(code);image.touched=Date.now();} }
      roomImages.set(code, ids);
      return { ...quiz, questions, sections: quiz.sections ? sections : undefined };
    },
    removeRoom(code: string) {
      for (const id of roomImages.get(code) ?? []) { const image = images.get(id); if (image) { image.rooms.delete(code); image.touched = Date.now(); } }
      roomImages.delete(code);
    },
    async close() { clearInterval(cleanup); await Promise.allSettled(writes.values()); await rm(directory, { recursive: true, force: true }); },
  };
}
