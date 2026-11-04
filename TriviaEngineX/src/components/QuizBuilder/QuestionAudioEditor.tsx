import { useEffect, useRef, useState } from 'react';
import type { QuestionAudio } from '../../types/quiz';
import { attachedQuestionAudio, QUESTION_AUDIO_ACCEPT } from '../../utils/questionAudio';

const field = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white';
export function QuestionAudioEditor({ audio, onChange, onError }: { audio?: QuestionAudio; onChange: (audio?: QuestionAudio) => void; onError: (message: string) => void }) {
  const [source, setSource] = useState('');
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = audio?.file ? URL.createObjectURL(audio.file) : audio?.url ?? '';
    setSource(url);
    return () => { player.current?.pause(); if (audio?.file) URL.revokeObjectURL(url); };
  }, [audio?.file, audio?.url]);
  return <section className="bg-slate-950/50 border border-slate-800 rounded-xl p-4 flex flex-col gap-3" aria-label="Question audio">
    <div className="flex flex-wrap justify-between gap-3"><div><h3 className="text-sm font-bold">Question audio</h3><p className="text-xs text-slate-400">Plays on the host screen while this question is open.</p></div>
      <label className="px-3 py-2 bg-indigo-600 rounded-lg text-xs font-bold cursor-pointer">{audio ? 'Change audio' : 'Upload audio'}<input className="sr-only" type="file" aria-label="Upload question audio" accept={QUESTION_AUDIO_ACCEPT} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) try { onChange(attachedQuestionAudio(file)); } catch (error) { onError(error instanceof Error ? error.message : 'Choose a supported audio file.'); } }} /></label>
    </div>
    {!audio && <label className="text-xs text-slate-400">Or paste a direct audio-file URL<input aria-label="Question audio URL" className={`${field} mt-1`} type="url" placeholder="https://example.com/clip.mp3" onBlur={event => { if (event.target.value.trim()) onChange({ name:'Question audio', url:event.target.value.trim(), startSeconds:0, loop:true }); }} /></label>}
    {audio && <><div className="flex gap-3 items-center justify-between"><span className="text-xs text-indigo-200 truncate">{audio.name}</span><button type="button" className="text-xs text-rose-300" onClick={() => onChange(undefined)}>Remove audio</button></div>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-400">Clip start (seconds)<input aria-label="Audio clip start" className={`${field} mt-1`} type="number" min="0" max="86400" step="0.1" value={audio.startSeconds} onChange={event => onChange({ ...audio, startSeconds: Number(event.target.value) })} /></label><label className="text-xs text-slate-400">Clip end (optional)<input aria-label="Audio clip end" className={`${field} mt-1`} type="number" min="0" max="86400" step="0.1" placeholder="End of file" value={audio.endSeconds ?? ''} onChange={event => onChange({ ...audio, endSeconds: event.target.value === '' ? undefined : Number(event.target.value) })} /></label></div>
      <label className="text-xs text-slate-300 flex items-center gap-2"><input type="checkbox" checked={audio.loop} onChange={event => onChange({ ...audio, loop:event.target.checked })} />Repeat the selected clip until the question ends</label>
      {source && <audio ref={player} className="w-full h-10" controls preload="none" src={source} onPlay={event => { const element = event.currentTarget; if (element.currentTime < audio.startSeconds || (audio.endSeconds !== undefined && element.currentTime >= audio.endSeconds)) element.currentTime = audio.startSeconds; }} onTimeUpdate={event => { if (audio.endSeconds !== undefined && event.currentTarget.currentTime >= audio.endSeconds) event.currentTarget.pause(); }} onError={() => onError('This audio could not play. Use a supported MP3 file or direct audio URL.')} />}
    </>}
    <p className="text-[11px] text-slate-500">MP3 recommended · 20 MB maximum · Short clips save data. Players do not download question audio.</p>
  </section>;
}
