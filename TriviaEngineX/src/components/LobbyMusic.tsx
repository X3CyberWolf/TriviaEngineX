import React, { useEffect, useRef, useState } from 'react';
import { Music2, Upload, Play, Pause, Volume2, VolumeX, Trash2 } from 'lucide-react';
import type { GameRoom } from '../types/quiz';

interface Props {
  room: GameRoom;
  hostToken: string;
  onSetPlaying?: (playing: boolean) => void;
}
const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPT = '.mp3,.m4a,.wav,.aac,.ogg,.flac,.webm';

export const LobbyMusic: React.FC<Props> = ({ room, hostToken, onSetPlaying }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const uploadRef = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(() => {
    try {
      const stored = localStorage.getItem('velocity_lobby_volume');
      const value = stored === null ? 0.35 : Number(stored);
      return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.35;
    } catch { return 0.35; }
  });
  const track = room.lobbyMusic;
  const playing = room.lobbyMusicPlaying === true;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
    try { localStorage.setItem('velocity_lobby_volume', String(volume)); } catch {}
  }, [volume, muted, track?.url]);

  useEffect(() => {
    const audio = audioRef.current;
    let cancelled = false;
    setBlocked(false);
    if (audio && track && hostToken && playing && room.status === 'LOBBY') {
      void audio.play().catch(() => { if (!cancelled) setBlocked(true); });
    } else {
      audio?.pause();
    }
    return () => { cancelled = true; audio?.pause(); };
  }, [track?.url, hostToken, playing, room.status]);

  useEffect(() => () => { uploadRef.current?.abort(); }, []);

  const enableAudio = () => {
    setError(null);
    const audio = audioRef.current;
    if (audio) {
      // Call play directly inside the tap for browsers that require a user gesture.
      audio.volume = volume;
      audio.muted = muted;
      void audio.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
    }
  };

  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !hostToken) return;
    setError(null);
    if (!/\.(mp3|m4a|wav|aac|ogg|flac|webm)$/i.test(file.name) || !file.size || file.size > MAX_BYTES) {
      setError('Choose an audio file up to 20 MB. MP3 works on most devices.');
      return;
    }
    uploadRef.current?.abort();
    const controller = new AbortController();
    uploadRef.current = controller;
    setBusy(true);
    try {
      const response = await fetch(`/api/rooms/${room.code}/lobby-music`, {
        method: 'POST', headers: { 'X-Host-Token': hostToken,
          'X-Audio-Name': encodeURIComponent(file.name), 'Content-Type': file.type || 'application/octet-stream' },
        body: file, signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'The song could not be uploaded.');
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Upload failed. Try again.');
    } finally { if (!controller.signal.aborted) setBusy(false); }
  };

  const remove = async () => {
    if (!hostToken) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/rooms/${room.code}/lobby-music`, {
        method: 'DELETE', headers: { 'X-Host-Token': hostToken },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || 'The song could not be removed.');
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { setBusy(false); }
  };

  if (!hostToken) return null;

  return (
    <section aria-label="Lobby music" className="w-full bg-slate-900/70 border border-indigo-500/25 rounded-2xl p-4 flex flex-col gap-3 text-left">
      <audio ref={audioRef} src={track?.url} loop preload="metadata"
        onError={() => setError('This device could not play the song. Try an MP3 file.')}
        onPlaying={() => setBlocked(false)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Music2 className="w-5 h-5 text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">Lobby music</h3>
            <p className="text-xs text-slate-400 truncate max-w-64">{track?.name || 'Add your waiting-room song'}</p>
          </div>
        </div>
        {hostToken && (
          <label className={`px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload className="w-4 h-4" />{busy ? 'Uploading…' : track ? 'Change song' : 'Upload song'}
            <input aria-label="Upload lobby song" type="file" accept={ACCEPT} onChange={upload} disabled={busy} className="sr-only" />
          </label>
        )}
      </div>
      {track && (
        <div className="flex flex-wrap items-center gap-3">
          {hostToken && (
            <>
              <button type="button" disabled={busy} onClick={() => onSetPlaying?.(!playing)}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center gap-2">
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {playing ? 'Pause music' : 'Resume music'}
              </button>
              <button type="button" aria-label="Remove lobby song" disabled={busy} onClick={remove} className="p-2 text-slate-400 hover:text-rose-400">
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          {playing && blocked && (
            <button type="button" onClick={enableAudio} className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center gap-2">
              <Play className="w-4 h-4" />Tap to play music
            </button>
          )}
          {hostToken && (
            <>
              <button type="button" aria-label={muted ? 'Unmute lobby music' : 'Mute lobby music'} onClick={() => setMuted(value => !value)} className="p-2 text-slate-300 hover:text-white">
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input aria-label="Lobby music volume" type="range" min="0" max="1" step="0.05" value={volume}
                onChange={event => setVolume(Number(event.target.value))} className="w-28 accent-indigo-500" />
              <span className="text-xs text-slate-400 tabular-nums">{Math.round(volume * 100)}%</span>
            </>
          )}
          {!playing && <span className="text-xs text-slate-400">Paused by host</span>}
        </div>
      )}
      <p className="text-xs text-slate-500">
        MP3 recommended · Up to 20 MB · Loops until trivia starts. Upload again for a new room.
      </p>
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
    </section>
  );
};
