import express, { type Express } from 'express';
import { mkdtemp, writeFile, unlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { GameRoom } from '../types/quiz.js';

const AUDIO_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.webm': 'audio/webm',
};
const LIMIT = 20 * 1024 * 1024;

// Audio travels over cacheable HTTP with range support, never inside game messages.
export async function installLobbyMusic(app: Express, options: {
  getRoom: (code: string) => GameRoom | undefined;
  isHost: (code: string, token: string) => boolean;
  onChange: (code: string) => void;
}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'xenos-quiz-audio-'));
  const tracks = new Map<string, { id: string; file: string; type: string }>();
  const authenticate: express.RequestHandler = (req, res, next) => {
    const code = String(req.params.code);
    if (!options.isHost(code, req.get('X-Host-Token') || '')) {
      res.status(403).json({ message: 'Only the host can change lobby music.' });
      return;
    }
    const room = options.getRoom(code);
    if (!room || room.status !== 'LOBBY') {
      res.status(409).json({ message: 'Change music while the room is in the lobby.' });
      return;
    }
    next();
  };

  async function removeTrack(code: string) {
    const track = tracks.get(code);
    tracks.delete(code);
    if (track) await unlink(track.file).catch(() => {});
  }

  app.post('/api/rooms/:code/lobby-music', authenticate,
    express.raw({ type: () => true, limit: LIMIT }), async (req, res) => {
      let file: string | undefined;
      try {
        const code = String(req.params.code);
        const room = options.getRoom(code);
        // A quiz may start while an upload is still in flight.
        if (!room || room.status !== 'LOBBY') {
          res.status(409).json({ message: 'Return to the lobby before uploading music.' });
          return;
        }
        const name = path.basename(decodeURIComponent(req.get('X-Audio-Name') || '')).slice(0, 160);
        const type = AUDIO_TYPES[path.extname(name).toLowerCase()];
        const audio = req.body;
        if (!type || !Buffer.isBuffer(audio) || audio.length < 12) {
          res.status(400).json({ message: 'Choose an MP3, M4A, WAV, AAC, OGG, FLAC or WebM audio file (up to 20 MB).' });
          return;
        }
        const id = randomUUID();
        file = path.join(directory, id);
        await writeFile(file, audio);
        if (options.getRoom(code) !== room || room.status !== 'LOBBY') {
          await unlink(file).catch(() => {});
          res.status(409).json({ message: 'The lobby closed before the upload finished.' });
          return;
        }
        const previous = tracks.get(code);
        tracks.set(code, { id, file, type });
        room.lobbyMusic = { name, url: `/api/rooms/${code}/lobby-music/${id}` };
        room.lobbyMusicPlaying = true;
        if (previous) await unlink(previous.file).catch(() => {});
        options.onChange(code);
        res.json({ music: room.lobbyMusic });
      } catch {
        if (file) await unlink(file).catch(() => {});
        res.status(500).json({ message: 'The song could not be uploaded. Please try again.' });
      }
    },
  );

  app.get('/api/rooms/:code/lobby-music/:id', (req, res) => {
    const track = tracks.get(String(req.params.code));
    if (!track || track.id !== req.params.id) {
      res.status(404).end();
      return;
    }
    res.type(track.type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(track.file, { maxAge: '1d', immutable: true }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  });

  app.delete('/api/rooms/:code/lobby-music', authenticate, async (req, res) => {
    const code = String(req.params.code);
    const room = options.getRoom(code);
    await removeTrack(code);
    if (room) {
      room.lobbyMusic = null;
      room.lobbyMusicPlaying = false;
      options.onChange(code);
    }
    res.status(204).end();
  });

  app.use((error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ message: 'The song must be 20 MB or smaller.' });
    } else {
      next(error);
    }
  });

  return { removeTrack, close: () => rm(directory, { recursive: true, force: true }) };
}
