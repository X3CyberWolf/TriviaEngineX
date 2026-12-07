import React, { useEffect, useState } from 'react';
import type { GameRoom, ServerMessage } from '../types/quiz';
import { rankedEntries } from '../utils/teams';
import { JoinQRCode } from './JoinQRCode';
import { QuestionClock } from './QuestionClock';
import { serverClock } from '../utils/serverClock';
import { downloadFile } from '../utils/quizPack';
export function SeriesTable({room}: {room: GameRoom}) {
  const matches = room.series?.matches ?? [];
  const totals = new Map<string, {nickname: string; points: number}>();
  for (const match of matches) for (const e of match.standings) { const old = totals.get(e.id); totals.set(e.id, {nickname: e.nickname, points: (old?.points ?? 0) + e.placementPoints}); }
  const table = [...totals.values()].sort((a,b) => b.points-a.points || a.nickname.localeCompare(b.nickname));
  const csv = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" + value : value).replaceAll('"','""') + '"';
  if (!matches.length) return null;
  return <section className="w-full p-4 border rounded-xl space-y-2"><h2 className="font-bold text-lg">Tournament series · {matches.length} matches</h2><p>Placement points: first receives the number of active entrants; each lower place receives one fewer.</p>{table.map((e,i) => <p key={i}>{i+1}. {e.nickname} — {e.points} series points</p>)}{matches.map((m,i) => <details key={i}><summary>{i+1}. {m.title}</summary>{m.standings.map((e,j) => <p key={e.id}>{j+1}. {e.nickname} · {e.score} quiz pts · {e.placementPoints} series pts</p>)}</details>)}<button className="underline" onClick={() => downloadFile(new Blob(['Rank,Competitor,Series points\n'+table.map((e,i)=>`${i+1},${csv(e.nickname)},${e.points}`).join('\n')],{type:'text/csv'}),'EngineX-series.csv')}>Export series CSV</button></section>;
}
export function AudienceDisplay({code}: {code: string}) {
  const [room,setRoom] = useState<GameRoom|null>(null);
  const [online,setOnline] = useState(false);
  useEffect(() => { let alive=true, socket: WebSocket, retry: ReturnType<typeof setTimeout>; const connect=()=>{
    if (!alive) return; socket=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}`);
    socket.onopen=()=>socket.send(JSON.stringify({type:'AUDIENCE_JOIN',roomCode:code}));
    socket.onmessage=e=>{try {const m:ServerMessage=JSON.parse(e.data); if(m.serverNow!==undefined) serverClock.observe(m.serverNow); if(m.type==='AUDIENCE_JOINED'||m.type==='ROOM_UPDATED'){setRoom(m.room);setOnline(true);} if(m.type==='ROOM_PATCH') setRoom(r=>{if(!r)return r;const next={...r,...m.patch};for(const key of m.removed)delete (next as Partial<GameRoom>)[key];return next;});if(m.type==='PLAYER_JOINED')setRoom(r=>r?{...r,players:{...r.players,[m.player.id]:m.player},...(m.team&&r.teams?{teams:{...r.teams,[m.team.id]:m.team}}:{})}:r);if(m.type==='PLAYER_CONNECTION')setRoom(r=>r&&r.players[m.playerId]?{...r,players:{...r.players,[m.playerId]:{...r.players[m.playerId],connected:m.connected}}}:r);}catch{}};
    socket.onclose=()=>{setOnline(false);if(alive)retry=setTimeout(connect,1000);};};connect();return()=>{alive=false;clearTimeout(retry);socket?.close();};},[code]);
  const q=room?.currentQuestion;
  return <main className="min-h-screen bg-slate-950 text-white p-8 text-center space-y-6"><header className="flex justify-between items-center"><div><h1 className="text-3xl font-black">{room?.quiz.title ?? 'EngineX Audience'}</h1><p className="text-2xl">Room code: {code}</p>{!online&&<p>Connecting to room…</p>}</div><JoinQRCode roomCode={code} size={140} showExpandButton={false}/></header>{room?.voidReason&&<h2>Question voided: {room.voidReason}</h2>}{room?.status==='SECTION_INTRO'&&<h2 className="text-4xl">{room.currentSection?.name}</h2>}{q&&['QUESTION','REVEAL'].includes(room?.status??'')&&<section className="space-y-5"><h2 className="text-4xl font-bold">{q.text}</h2>{q.imageUrl&&<img className="max-h-[40vh] mx-auto object-contain" src={q.imageUrl} alt="Question clue"/>}{room?.status==='QUESTION'&&<QuestionClock startedAt={room.questionStartedAt} timeLimit={room.timeLimit}/>}<div className="grid grid-cols-2 gap-4">{q.options.map((o,i)=><div key={i} className={`p-6 rounded-xl text-2xl ${room?.status==='REVEAL'&&q.correctOptionIndex===i?'bg-emerald-700':'bg-slate-800'}`}>{o}</div>)}</div>{room?.status==='REVEAL'&&<p>{q.explanation}</p>}</section>}{room&&['LOBBY','LEADERBOARD','PODIUM'].includes(room.status)&&<section className="space-y-3"><h2 className="text-3xl">{room.status==='LOBBY'?'Waiting for game':'Standings'}</h2>{rankedEntries(room).filter(p=>room.status==='LOBBY'||p.answersCount>0).map((p,i)=><p key={p.id} className="text-2xl">{room.status!=='LOBBY'&&`${i+1}. `}{p.nickname} {room.status!=='LOBBY'&&`— ${p.score}`}</p>)}</section>}{room?.status==='PODIUM'&&<SeriesTable room={room}/>}</main>;
}
