// Run against a built server: node scripts/benchmark-60.mjs http://localhost:3000 compact
// Repeat against v1.7.1 with full; use identical network/server setup and compare JSON.
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
const origin=process.argv[2]??'http://localhost:3000',mode=process.argv[3]??'compact',rounds=Number(process.argv[4]??4);
if(!['compact','full'].includes(mode)||!Number.isInteger(rounds)||rounds<1||rounds>50)throw Error('Usage: benchmark-60.mjs URL compact|full [rounds 1–50]');
const url=origin.replace(/^http/,'ws'); const clients=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
class Client {
  constructor(name){this.name=name;this.messages=[];this.bytes=0;this.room=null;this.waiters=new Set();this.socket=new WebSocket(url);clients.push(this);this.ready=new Promise((resolve,reject)=>{this.socket.addEventListener('open',resolve,{once:true});this.socket.addEventListener('error',reject,{once:true});});this.socket.addEventListener('message',e=>{const raw=String(e.data),m=JSON.parse(raw);this.bytes+=Buffer.byteLength(raw);this.messages.push(m);if(m.room)this.room=m.room;if(m.type==='ROOM_PATCH'&&this.room){this.room={...this.room,...m.patch};for(const k of m.removed)delete this.room[k];}if(m.type==='PLAYER_JOINED'&&this.room){this.room.players[m.player.id]=m.player;if(m.team&&this.room.teams)this.room.teams[m.team.id]=m.team;}if(m.type==='TEAM_TURN')this.turn=m.turn;for(const w of this.waiters)w();});}
  send(m){this.socket.send(JSON.stringify(m));}
  async init(){await this.ready;if(mode==='compact')this.send({type:'ENABLE_COMPACT'});return this;}
  wait(predicate,from=0,timeout=10000){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.waiters.delete(check);reject(Error(`${this.name}: timeout`));},timeout);const check=()=>{const found=this.messages.slice(from).find(predicate);if(found){clearTimeout(timer);this.waiters.delete(check);resolve(found);}};this.waiters.add(check);check();});}
  async act(message,predicate){const from=this.messages.length;this.send(message);return this.wait(predicate,from);}
  async state(predicate,timeout=10000){const deadline=performance.now()+timeout;while(!predicate(this.room)){if(performance.now()>deadline)throw Error(`${this.name}: state timeout`);await sleep(5);}return this.room;}
}
const quantile=(arr,p)=>{const a=[...arr].sort((x,y)=>x-y);return a.length?Math.round(a[Math.max(0,Math.ceil(p*a.length)-1)]*100)/100:null;};
let missed=0,duplicate=0,pickRtts=[],lockRtts=[],soloReceipts=0;
try {
  const host=await new Client('Host').init();
  const quiz={id:'bench-60',title:'60-client benchmark',description:'',category:'Benchmark',createdAt:1,questions:Array.from({length:rounds},(_,i)=>({id:`q${i}`,text:`Benchmark question ${i+1}`,options:['A','B','C','D'],correctOptionIndex:0,timeLimit:30,points:1000}))};
  const {roomCode}=await host.act({type:'HOST_CREATE_ROOM',quiz,settings:{mode:'mixed',speedScoring:false,streakBonus:true,autoAdvanceCountdown:false}},m=>m.type==='ROOM_CREATED');
  let players=await Promise.all(Array.from({length:60},async(_,i)=>{const c=await new Client(`Phone${String(i+1).padStart(2,'0')}`).init();const m=await c.act({type:'PLAYER_JOIN',roomCode,nickname:c.name,avatar:'⚡'},m=>m.type==='JOIN_SUCCESS');c.id=m.player.id;c.token=m.resumeToken;return c;}));
  // Pair 40 humans into 20 duos; leave 20 mixed mirror solos. 60 real sockets, no bots.
  for(let i=0;i<40;i+=2){const a=players[i],b=players[i+1];await a.act({type:'PLAYER_PAIR',roomCode,action:'invite',partnerId:b.id},m=>m.type==='ROOM_UPDATED'||m.type==='ROOM_PATCH');await b.act({type:'PLAYER_PAIR',roomCode,action:'accept',partnerId:a.id},m=>m.type==='ROOM_UPDATED'||m.type==='ROOM_PATCH');await host.state(r=>Object.values(r?.teams??{}).some(t=>t.memberIds.includes(a.id)&&t.memberIds.includes(b.id)));}
  const startedBytes=new Map(players.map(c=>[c.name,c.bytes]));const previousBytes=new Map();
  host.send({type:'HOST_START_GAME',roomCode});
  for(let round=0;round<rounds;round++){
    const state=await host.state(r=>r?.status==='QUESTION'&&r.currentQuestionIndex===round);const key={roomCode,questionId:state.currentQuestion.id,questionStartedAt:state.questionStartedAt};
    await Promise.all(players.map(c=>c.wait(m=>m.type==='TEAM_TURN'&&m.turn.startedAt===key.questionStartedAt)));await sleep(Math.max(0,key.questionStartedAt-Date.now()+10));
    const result=await Promise.allSettled(players.map(async c=>{const t=performance.now();const from=c.messages.length;await c.act({type:'TEAM_PICK',...key,optionIndex:0},m=>m.type==='TEAM_TURN'&&m.turn.startedAt===key.questionStartedAt&&m.turn.picks[c.id]===0);pickRtts.push(performance.now()-t);return from;}));missed+=result.filter(r=>r.status==='rejected').length;
    const captains=players.filter(c=>c.turn?.captainId===c.id);assert.equal(captains.length,40);
    const locks=await Promise.allSettled(captains.map(async c=>{const from=c.messages.length,t=performance.now();await c.act({type:'TEAM_LOCK',...key,optionIndex:0},m=>m.type==='TEAM_TURN'&&m.turn.startedAt===key.questionStartedAt&&m.turn.locked?.optionIndex===0);lockRtts.push(performance.now()-t);const matching=c.messages.slice(from).filter(m=>m.type==='TEAM_TURN'&&m.turn.startedAt===key.questionStartedAt&&m.turn.locked);duplicate+=Math.max(0,matching.length-1);}));missed+=locks.filter(r=>r.status==='rejected').length;
    await Promise.all(players.map(c=>c.wait(m=>m.type==='TEAM_TURN'&&m.turn.startedAt===key.questionStartedAt&&m.turn.locked?.optionIndex===0)));host.send({type:'HOST_REVEAL_QUESTION',roomCode});const revealed=await host.state(r=>r?.status==='REVEAL'&&r.currentQuestionIndex===round);assert.equal(Object.keys(revealed.answers).length,40);assert.ok(Object.values(revealed.answers).every(a=>a.isCorrect));
    await Promise.all(players.map(c=>c.state(r=>r?.status==='REVEAL'&&r.currentQuestionIndex===round)));for(const c of players){assert.equal(Object.keys(c.room.answers).length,40);for(const [id,a] of Object.entries(revealed.answers))assert.equal(c.room.answers[id].pointsEarned,a.pointsEarned);}
    if(round===0&&rounds>1){const old=players[0];previousBytes.set(old.name,old.bytes-startedBytes.get(old.name));old.socket.close();const resumed=await new Client(old.name).init();resumed.id=old.id;resumed.token=old.token;const m=await resumed.act({type:'RESUME_SESSION',token:old.token},m=>m.type==='ROOM_RESUMED');assert.equal(m.room.currentQuestionIndex,0);assert.equal(Object.keys(m.room.answers).length,40);players[0]=resumed;startedBytes.set(resumed.name,0);}
    host.send({type:'HOST_SHOW_LEADERBOARD',roomCode});await host.state(r=>r?.status==='LEADERBOARD');if(round===rounds-1){host.send({type:'HOST_SHOW_PODIUM',roomCode});await host.state(r=>r?.status==='PODIUM');await Promise.all(players.map(c=>c.state(r=>r?.status==='PODIUM')));}else host.send({type:'HOST_NEXT_QUESTION',roomCode});
  }
  const bytes=players.map(c=>c.bytes-(startedBytes.get(c.name)??0)+(previousBytes.get(c.name)??0));const standings=Object.values(host.room.teams).map(t=>({name:t.nickname,score:t.score,answersCount:t.answersCount})).sort((a,b)=>a.name.localeCompare(b.name));
  console.log(JSON.stringify({origin,mode,network:'network of this Node runner; not a measured Android Wi-Fi or mobile-data connection',connections:60,duos:20,mirrorSolos:20,rounds,pickConfirmations:pickRtts.length,lockConfirmations:lockRtts.length,pickP95Ms:quantile(pickRtts,.95),lockP95Ms:quantile(lockRtts,.95),missed,duplicate,bytesPerPhone:{median:quantile(bytes,.5),p95:quantile(bytes,.95),min:Math.min(...bytes),max:Math.max(...bytes),total:bytes.reduce((a,b)=>a+b,0)},standings},null,2));
} catch(error){console.error(error);process.exitCode=1;} finally {for(const c of clients)c.socket.close();}
