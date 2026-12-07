import { useState } from 'react';
import type { GameRoom, Player } from '../../types/quiz';

export function BotAccuracy({ room, bots, onSave }: {
  room: GameRoom; bots: Player[]; onSave: (target: number | null, id?: string, teamId?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const duos = Object.values(room.teams ?? {}).filter(team => team.isSimulated && team.memberIds.length === 2);
  const singles = bots.filter(bot => !duos.some(team => team.memberIds.includes(bot.id)));
  const bot = singles.find(candidate => candidate.id === selectedId);
  const duo = duos.find(candidate => candidate.id === selectedId);
  const entry = bot ?? duo;
  const limit = room.questionCount ?? room.quiz.questions.length;
  const setting = entry ? entry.botCorrectTarget : room.settings.botCorrectTarget;
  const fallback = room.settings.botCorrectTarget;
  const effectiveTarget = setting ?? (entry ? fallback : undefined);
  return <details className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-sm">
    <summary className="cursor-pointer font-bold text-white">Fill bot accuracy</summary>
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-xs text-slate-300">Apply to
        <select aria-label="Apply to" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" value={entry?.id ?? ''}
          onChange={event => setSelectedId(event.target.value)}>
          <option value="">All simulated entries</option>
          {singles.map(p => <option key={p.id} value={p.id}>{p.nickname}</option>)}
          {duos.map(team => <option key={team.id} value={team.id}>{team.nickname} (duo)</option>)}
        </select>
      </label>
      <form key={(entry?.id ?? 'all') + '/' + setting + '/' + fallback} className="flex flex-wrap items-end gap-2"
        onSubmit={event => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem('correct') as HTMLInputElement;
          onSave(field.value === '' ? null : field.valueAsNumber, bot?.id, duo?.id);
        }}>
        <label className="grid gap-1 text-xs text-slate-300">Correct answers out of {limit}
          <input className="w-32 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" type="number"
            name="correct" min={0} max={limit} step={1} defaultValue={setting ?? ''}
            placeholder={entry && fallback !== undefined ? String(fallback) : 'Random'} />
        </label>
        <button className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white" type="submit">Apply target</button>
      </form>
    </div>
    <p role="status" className="mt-2 text-xs text-slate-400">
      {entry ? entry.nickname : 'Room default'} · {effectiveTarget === undefined ? 'Random (about 75%)' : effectiveTarget + ' correct per full quiz'}.
      {' '}{entry ? 'Clear the field to use the room default.' : 'Applying to all sets every simulated solo and duo. Clear the field for random accuracy.'}
      {' '}Paired bots use a shared team target; individual overrides resume when split.
    </p>
  </details>;
}
