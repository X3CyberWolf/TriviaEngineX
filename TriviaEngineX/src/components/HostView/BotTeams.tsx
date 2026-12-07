import { useState } from 'react';
import type { ClientMessage, GameRoom } from '../../types/quiz';

const control = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-50';

export function BotTeams({ room, sendMessage }: { room: GameRoom; sendMessage: (message: ClientMessage) => boolean }) {
  const [firstId, setFirstId] = useState('');
  const [secondId, setSecondId] = useState('');
  const teams = Object.values(room.teams ?? {}).filter(team => team.isSimulated);
  const singles = teams.filter(team => team.memberIds.length === 1).map(team => room.players[team.memberIds[0]]).filter(Boolean);
  const duos = teams.filter(team => team.memberIds.length === 2);
  const first = singles.find(bot => bot.id === firstId);
  const second = singles.find(bot => bot.id === secondId && bot.id !== firstId);
  return <details className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-sm">
    <summary className="cursor-pointer font-bold text-white">Bot team testing · {duos.length} duos · {singles.length} unpaired</summary>
    <p className="mt-2 text-xs text-slate-400">Create two-bot teams in Duo Teams or Mixed Competitive. Each duo shares one score and rotates its captain. An odd bot stays solo.</p>
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs text-slate-300">First bot
        <select className={control} value={first?.id ?? ''} onChange={e => { setFirstId(e.target.value); if (secondId === e.target.value) setSecondId(''); }}>
          <option value="">Select bot</option>{singles.map(bot => <option key={bot.id} value={bot.id}>{bot.nickname}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-slate-300">Second bot
        <select className={control} value={second?.id ?? ''} onChange={e => setSecondId(e.target.value)}>
          <option value="">Select bot</option>{singles.filter(bot => bot.id !== firstId).map(bot => <option key={bot.id} value={bot.id}>{bot.nickname}</option>)}
        </select>
      </label>
      <button type="button" className={control} disabled={!first || !second} onClick={() => {
        if (first && second && sendMessage({ type: 'HOST_PAIR_BOTS', roomCode: room.code, playerIds: [first.id, second.id] })) { setFirstId(''); setSecondId(''); }
      }}>Create duo</button>
      <button type="button" className="rounded-lg bg-indigo-600 px-3 py-2 font-bold text-white disabled:opacity-50" disabled={singles.length < 2}
        onClick={() => sendMessage({ type: 'HOST_PAIR_BOTS', roomCode: room.code })}>Pair all remaining bots</button>
    </div>
    {duos.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">{duos.map(team => <div key={team.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 p-2">
      <span className="text-slate-200">{team.nickname}</span>
      <button type="button" className={control} onClick={() => sendMessage({ type: 'HOST_SPLIT_BOT_TEAM', roomCode: room.code, teamId: team.id })}>Split duo</button>
    </div>)}</div>}
  </details>;
}
