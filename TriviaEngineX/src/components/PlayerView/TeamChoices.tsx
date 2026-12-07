import type { GameRoom, Team, TeamTurn } from '../../types/quiz';

export function TeamChoices({ room, team, memberId, turn, localPick, expired, onLock }: {
  room: GameRoom; team: Team; memberId: string; turn?: TeamTurn; localPick?: number; expired: boolean; onLock: (option: number) => void;
}) {
  const options = room.currentQuestion?.options ?? [];
  const ownPick = localPick ?? turn?.picks[memberId];
  const captain = turn?.captainId === memberId;
  const mirror = room.settings.mode === 'mixed' && team.memberIds.length === 1;
  const partnerId = team.memberIds.find(id => id !== memberId);
  const partner = partnerId ? room.players[partnerId] : undefined;
  const partnerPick = partnerId ? turn?.picks[partnerId] : turn?.mirrorOptionIndex;
  const partnerName = mirror ? 'Mirror partner' : partner?.nickname ?? 'Teammate';
  return <section aria-label="Team selections" className="sticky top-0 z-10 space-y-2 rounded-xl border border-indigo-500/40 bg-slate-900 p-4 text-sm">
    <h2 className="font-bold text-indigo-300">{mirror ? 'Solo + mirror' : team.nickname}</h2>
    <div aria-live="polite" className="space-y-1">
      <p>Your pick · <strong>{ownPick === undefined ? 'Choosing…' : options[ownPick]}</strong></p>
      <p>{partnerName}{!mirror && !partner?.connected ? ' (offline)' : ''} · <strong>{partnerPick === undefined ? 'Waiting for a pick' : options[partnerPick]}</strong></p>
    </div>
    {turn?.locked ? <p role="status" className="font-bold text-emerald-300">Team answer locked · {options[turn.locked.optionIndex]}</p> :
      captain ? <button type="button" disabled={ownPick === undefined || expired}
        className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
        onClick={() => { if (ownPick !== undefined) onLock(ownPick); }}>Lock {ownPick === undefined ? 'answer' : options[ownPick]} for team</button> :
      <p className="text-xs text-slate-300">{turn ? (room.players[turn.captainId]?.nickname ?? 'Your teammate') + ' locks the final answer this round.' : 'Connecting to your team…'}</p>}
  </section>;
}
