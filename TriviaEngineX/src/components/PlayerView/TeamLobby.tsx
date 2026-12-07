import { useState } from 'react';
import type { GameRoom, PairAction, Team } from '../../types/quiz';
import { modeNames } from '../../utils/teams';

const actionStyle = 'rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';

export function TeamLobby({ room, team, memberId, onPair }: {
  room: GameRoom; team: Team; memberId: string; onPair: (action: PairAction, partnerId?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const singles = Object.values(room.teams ?? {}).filter(other => room.availablePartnerIds?.includes(other.memberIds[0]) && other.id !== team.id &&
    other.memberIds.length === 1 && room.players[other.memberIds[0]]?.connected);
  const target = singles.find(other => other.memberIds[0] === selectedId);
  const paired = team.memberIds.length === 2;
  const invitations = singles.filter(other => other.invitedPlayerId === memberId);
  const invited = team.invitedPlayerId && room.players[team.invitedPlayerId];
  const mixed = room.settings.mode === 'mixed';
  return <section aria-label="Your team" className="w-full space-y-3 rounded-2xl border border-indigo-500/40 bg-slate-900 p-4 text-left text-sm">
    <h2 className="font-bold text-indigo-300">{modeNames[room.settings.mode!]}</h2>
    <p className="text-white" role="status">{paired ? team.nickname : mixed ? 'Playing solo with a mirror partner' : 'Choose a teammate'}</p>
    {paired ? <button type="button" className={actionStyle} onClick={() => onPair('leave')}>Leave duo</button> : <>
      {mixed && <p className="text-xs text-slate-400">Your mirror follows every pick. You can also pair up with another player.</p>}
      <div>{team.lookingForPartner ? <button type="button" className={actionStyle} onClick={() => onPair('cancel')}>Cancel partner search</button> :
        <button type="button" className={actionStyle} onClick={() => onPair('match')}>Find a partner</button>}</div>
      {invited ? <div className="flex flex-wrap items-center gap-2">
        <span>Invitation sent to {invited.nickname}</span>
        <button type="button" className={actionStyle} onClick={() => onPair('cancel')}>Cancel invitation</button>
      </div> : singles.length > 0 && <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Choose a teammate to invite" className={actionStyle} value={target ? selectedId : ''} onChange={e => setSelectedId(e.target.value)}>
          <option value="">Choose a teammate</option>
          {singles.map(other => <option key={other.id} value={other.memberIds[0]}>{other.nickname}</option>)}
        </select>
        <button type="button" disabled={!target} className={actionStyle} onClick={() => onPair('invite', selectedId)}>Invite</button>
      </div>}
      {invitations.map(other => <div key={other.id} className="space-y-2 border-t border-slate-700 pt-3">
        <p>{other.nickname} invited you to a duo.</p>
        <div className="flex gap-2">
          <button type="button" className={actionStyle} onClick={() => onPair('accept', other.memberIds[0])}>Accept invitation</button>
          <button type="button" className={actionStyle} onClick={() => onPair('decline', other.memberIds[0])}>Decline</button>
        </div>
      </div>)}
    </>}
  </section>;
}
