import { memo, useEffect, useRef, useState } from 'react';
import type { QuestionAudio } from '../types/quiz';
import { getServerNow } from '../utils/serverClock';

export const QuestionAudioPlayer = memo(function QuestionAudioPlayer({ audio, localAudio, startedAt, endsAt }: { audio: QuestionAudio; localAudio?: QuestionAudio; startedAt: number; endsAt: number }) {
  const player = useRef<HTMLAudioElement>(null);
  const active = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<File | undefined>();
  const localFile = replacement ?? localAudio?.file;
  const [volume, setVolume] = useState(() => { try { const value = Number(localStorage.getItem('xeno_question_volume') ?? '0.6'); return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.6; } catch { return 0.6; } });
  const endOfClip = () => {
    const duration = player.current?.duration;
    return Math.min(audio.endSeconds ?? Infinity, duration && Number.isFinite(duration) ? duration : Infinity);
  };
  const play = async () => {
    const element = player.current; if (!element) return;
    if (getServerNow() >= endsAt) { element.pause(); setError('This question has ended.'); return; }
    setError(null);
    try {
      if (element.readyState >= 1 && (element.currentTime < audio.startSeconds || element.currentTime >= endOfClip())) element.currentTime = audio.startSeconds;
      await element.play();
    } catch { if (active.current) { setPlaying(false); setError('Tap Play clip to enable audio on this device.'); } }
  };
  useEffect(() => {
    active.current = true;
    const element = player.current!;
    const source = localFile ? URL.createObjectURL(localFile) : audio.url;
    if (!source) { setError('Choose the saved clip on this device to play it.'); return () => { active.current = false; }; }
    element.src = source;
    const stopTimer = setTimeout(() => element.pause(), Math.max(0, endsAt - getServerNow()));
    void play();
    return () => { active.current = false; clearTimeout(stopTimer); element.pause(); element.removeAttribute('src'); element.load(); if (localFile) URL.revokeObjectURL(source); };
  }, [audio.url, localFile, audio.startSeconds, audio.endSeconds, audio.loop, startedAt, endsAt]);
  useEffect(() => { if (player.current) player.current.volume = volume; try { localStorage.setItem('xeno_question_volume', String(volume)); } catch {} }, [volume]);
  const loaded = () => {
    const element = player.current; if (!element) return;
    const end = endOfClip();
    if (end <= audio.startSeconds) { element.pause(); setError('The clip start is beyond the end of this audio file.'); return; }
    const elapsed = Math.max(0, (getServerNow() - startedAt) / 1000);
    const length = end - audio.startSeconds;
    if (!audio.loop && elapsed >= length) { element.pause(); return; }
    element.currentTime = audio.startSeconds + (audio.loop && Number.isFinite(length) ? elapsed % length : Math.min(elapsed, length));
  };
  const checkEnd = () => {
    const element = player.current; if (!element) return;
    if (getServerNow() >= endsAt) { element.pause(); return; }
    if (element.currentTime < endOfClip() - 0.03) return;
    if (audio.loop && active.current) { element.currentTime = audio.startSeconds; void play(); }
    else element.pause();
  };
  return <section aria-label="Question audio controls" className="bg-slate-900 border border-indigo-500/30 rounded-xl p-3 flex flex-wrap items-center gap-3 text-xs">
    <audio ref={player} preload="none" onLoadedMetadata={loaded} onTimeUpdate={checkEnd} onEnded={() => { if (audio.loop && active.current) { if (player.current) player.current.currentTime = audio.startSeconds; void play(); } }} onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { if (active.current) setError('Audio unavailable. Use a supported MP3 file or direct audio-file URL.'); }} />
    <strong className="text-indigo-200">Audio clue</strong><button type="button" className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg font-bold text-white" onClick={() => { if (playing) player.current?.pause(); else void play(); }}>{playing ? 'Pause clip' : 'Play clip'}</button>
    <label className="flex gap-2 items-center text-slate-400">Volume<input aria-label="Question audio volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={event => setVolume(Number(event.target.value))} className="w-24 accent-indigo-500" /></label>
    {audio.localOnly && !localFile && <label className="px-3 py-2 bg-slate-800 rounded-lg cursor-pointer">Choose clip on this device<input aria-label="Choose question clip on this device" type="file" accept="audio/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file && file.size <= 20 * 1024 * 1024) setReplacement(file); }} /></label>}
    {error && <p role="status" className="text-amber-300 w-full">{error}</p>}
  </section>;
});
