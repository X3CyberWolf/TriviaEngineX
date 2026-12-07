import React, { useState } from 'react';
import { Users, Play, Copy, Check, UserPlus, UserMinus, X, Zap } from 'lucide-react';
import type { ClientMessage, GameMode, GameRoom, Player } from '../../types/quiz';
import { sound } from '../../utils/sound';
import { JoinQRCode } from '../JoinQRCode';
import { BotAccuracy } from './BotAccuracy';
import { BotTeams } from './BotTeams';
import { modeNames, startIssue, teamForPlayer } from '../../utils/teams';
import { LobbyMusic } from '../LobbyMusic';

function rosterStatus(room: GameRoom, player: Player) {
  if (!player.connected) return 'Waiting for reconnection';
  const team = teamForPlayer(room, player.id);
  if (!team) return 'Live player';
  if (team.memberIds.length === 2) return team.nickname;
  if (team.lookingForPartner) return 'Looking for a partner';
  return room.settings.mode === 'mixed' ? 'Solo + mirror' : 'Awaiting partner';
}

interface HostLobbyProps {
  room: GameRoom;
  hostToken?: string;
  sendMessage: (message: ClientMessage) => boolean;
  onSetMusicPlaying?: (playing: boolean) => void;
  onStartGame: () => void;
  onAddBots: (count: number) => void;
  onRemoveBots: () => void;
  onKickPlayer: (playerId: string) => void;
}

export const HostLobby: React.FC<HostLobbyProps> = ({
  room,
  hostToken,
  sendMessage,
  onSetMusicPlaying,
  onStartGame,
  onAddBots,
  onRemoveBots,
  onKickPlayer,
}) => {
  const [copied, setCopied] = useState(false);
  const playersList = Object.values(room.players);
  const totalCount = playersList.length;
  const bots = playersList.filter(p => p.isSimulated);
  const botCount = bots.length;
  const mode = room.settings.mode ?? 'classic';
  const issue = startIssue(room);
  const teams = Object.values(room.teams ?? {});
  const unpaired = teams.filter(team => !team.isSimulated && team.memberIds.length === 1 && room.players[team.memberIds[0]]?.connected);
  const canStart = totalCount > 0 && !issue;
  const humanCount = totalCount - botCount;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(room.code);
    sound.playSelect();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const joinUrl = `${window.location.origin}?pin=${room.code}`;
  const handleCopyLink = () => {
    navigator.clipboard.writeText(joinUrl);
    sound.playSelect();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 flex flex-col gap-8">
      {/* Top Banner: Big PIN & Instructions */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <span className="text-xs font-semibold tracking-wider uppercase text-indigo-400 mb-1">
            Join at {window.location.host}
          </span>
          <div className="flex items-center gap-3">
            <h1 className="text-4xl sm:text-6xl font-black font-display tracking-tight text-white tabular-nums">
              {room.code}
            </h1>
            <button
              onClick={handleCopyCode}
              title="Copy PIN Code"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all border border-slate-700 active:scale-95"
            >
              {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
            </button>
          </div>
          <div className="flex items-center gap-2 mt-2 text-xs text-slate-400">
            <span>Room Code: {room.code}</span>
            <span aria-hidden="true">·</span>
            <button
              onClick={handleCopyLink}
              className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
            >
              Copy Direct Join Link
            </button>
          </div>
        </div>

        {/* High-visibility QR Code for live room scanning */}
        <div className="shrink-0">
          <JoinQRCode roomCode={room.code} size={110} />
        </div>

        {/* Quiz Info & Start CTA */}
        <div className="flex flex-col items-center md:items-end gap-3 w-full md:w-auto">
          <div className="text-right hidden md:block">
            <h2 className="text-lg font-bold text-white">{room.quiz.title}</h2>
            <div className="text-xs text-slate-400 flex items-center gap-2 justify-end mt-0.5">
              <span>{(room.questionCount ?? room.quiz.questions.length)} Questions</span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1 text-amber-400 font-medium">
                <Zap className="w-3 h-3" /> Speed-Scaled Points
              </span>
            </div>
          </div>

          <button
            onClick={() => {
              sound.playSelect();
              onStartGame();
            }}
            disabled={!canStart}
            className={`w-full md:w-auto px-8 py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2.5 shadow-lg transition-all active:scale-95 whitespace-nowrap ${
              canStart
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white shadow-emerald-500/25 cursor-pointer'
                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
            }`}
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{totalCount === 0 ? 'Waiting for Players...' : `Start Game (${totalCount})`}</span>
          </button>
        </div>
      </div>

      <section aria-label="Game mode" className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="mb-3 text-lg font-bold text-white">Game mode</h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(modeNames) as GameMode[]).map(value => <button type="button" key={value} aria-pressed={mode === value}
            onClick={() => sendMessage({ type: 'HOST_SET_MODE', roomCode: room.code, mode: value })}
            className={`rounded-lg border px-4 py-2 text-sm font-semibold ${mode === value ? 'border-indigo-400 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
            {modeNames[value]}
          </button>)}
        </div>
        <p className="mt-3 text-sm text-slate-300">
          {mode === 'classic' ? 'Every player submits and scores individually.' : mode === 'duo' ?
            'Two teammates share one answer. The captain rotates each question.' :
            'Human duos and solos with mirror partners share one leaderboard.'}
        </p>
        {mode === 'duo' && unpaired.length >= 2 && <button type="button" className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white"
          onClick={() => sendMessage({ type: 'HOST_PAIR_REMAINING', roomCode: room.code })}>Pair remaining players</button>}
        {issue && <p role="status" className="mt-2 text-xs text-amber-300">{issue}</p>}
      </section>

      {hostToken && <LobbyMusic room={room} hostToken={hostToken} onSetPlaying={onSetMusicPlaying} />}

      {/* Capacity & Crowd Management Bar */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white tabular-nums">
                {totalCount} / {room.maxPlayers} Players Connected
              </span>
              {botCount > 0 && (
                <span className="text-xs text-slate-400">
                  ({humanCount} real, {botCount} simulated)
                </span>
              )}
            </div>
            <div className="w-48 bg-slate-800 rounded-full h-1.5 mt-1.5 overflow-hidden">
              <div
                className="bg-indigo-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, (totalCount / room.maxPlayers) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Bot / Crowd simulation buttons for testing up to 60 players */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1 hidden lg:inline">Simulate Crowd:</span>
          <button
            onClick={() => {
              sound.playSelect();
              onAddBots(5);
            }}
            disabled={totalCount >= room.maxPlayers}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1 active:scale-95 disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5 text-indigo-400" />
            <span>+5 Bots</span>
          </button>
          <button
            onClick={() => {
              sound.playSelect();
              onAddBots(15);
            }}
            disabled={totalCount >= room.maxPlayers}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1 active:scale-95 disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5 text-indigo-400" />
            <span>+15 Bots</span>
          </button>
          <button
            onClick={() => {
              sound.playSelect();
              onAddBots(60 - totalCount);
            }}
            disabled={totalCount >= room.maxPlayers}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/40 transition-colors flex items-center gap-1 active:scale-95 disabled:opacity-50"
          >
            <Users className="w-3.5 h-3.5 text-indigo-400" />
            <span>Fill to 60</span>
          </button>
          {botCount > 0 && (
            <button
              onClick={() => {
                sound.playSelect();
                onRemoveBots();
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors flex items-center gap-1 active:scale-95"
            >
              <UserMinus className="w-3.5 h-3.5 text-rose-400" />
              <span>Clear Bots</span>
            </button>
          )}
        </div>
      </div>

      {room.teams && bots.length > 0 && <BotTeams room={room} sendMessage={sendMessage} />}
      <BotAccuracy room={room} bots={bots} onSave={(target, playerId, teamId) =>
        sendMessage({ type: 'HOST_SET_BOT_TARGET', roomCode: room.code, target, playerId, teamId })} />

      {/* Players Grid (Handles up to 60 people cleanly) */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span>Lobby Roster ({totalCount} participants{room.teams && ' · ' + teams.length + ' entries'})</span>
          <span>Hover a player to kick</span>
        </div>

        {totalCount === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-slate-800 rounded-2xl flex flex-col items-center justify-center gap-3">
            <div className="w-16 h-16 rounded-full bg-slate-900 flex items-center justify-center text-3xl animate-pulse">
              📱
            </div>
            <p className="text-base font-semibold text-slate-300">No players connected yet</p>
            <p className="text-xs text-slate-500 max-w-sm">
              Ask participants to enter PIN <strong className="text-indigo-400">{room.code}</strong> on their device, or click &quot;+15 Bots&quot; above to simulate a crowd!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-[500px] overflow-y-auto p-1">
            {playersList.map((p) => (
              <div
                key={p.id}
                className="group relative bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-2.5 flex items-center gap-2.5 transition-all shadow-sm"
              >
                <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-base shrink-0 select-none">
                  {p.avatar}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-200 truncate">{p.nickname}</p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {rosterStatus(room, p)}
                  </p>
                </div>
                <button
                  onClick={() => onKickPlayer(p.id)} aria-label={!p.connected ? `Release seat for ${p.nickname}` : `Remove ${p.nickname}`}
                  title={`Kick ${p.nickname}`}
                  className={`${p.connected ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'} p-1 text-slate-400 hover:text-rose-400 rounded transition-all`}
                >
                  {!p.connected ? 'Release seat' : <X className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
