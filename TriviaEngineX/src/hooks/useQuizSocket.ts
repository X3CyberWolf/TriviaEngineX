import { useEffect, useRef, useState, useCallback } from 'react';
import type { ClientMessage, ServerMessage, GameRoom, Player, TeamTurn } from '../types/quiz';
import { serverClock } from '../utils/serverClock';

const SESSION_KEY = 'velocity_session';
export function savedQuizSession(): { token: string; role: 'host' | 'player' } | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    return saved && typeof saved.token === 'string' && ['host', 'player'].includes(saved.role) ? saved : null;
  } catch { return null; }
}

export function useQuizSocket() {
  const socketRef = useRef<WebSocket | null>(null);
  const [initialSession] = useState(savedQuizSession);
  const sessionRef = useRef<string | null>(initialSession?.token ?? null);
  const playerIdRef = useRef<string | null>(null);
  const pendingJoinRef = useRef<ClientMessage | null>(null);
  const rejectedPayloadRef = useRef<string | null>(null);
  const pendingAnswerRef = useRef<Extract<ClientMessage, { type: 'PLAYER_SUBMIT_ANSWER' }> | null>(null);
  const pendingTeamLock = useRef<Extract<ClientMessage, { type: 'TEAM_PICK' | 'TEAM_LOCK' }> | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(true);
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [teamTurn, setTeamTurn] = useState<TeamTurn>();
  const [hostToken, setHostToken] = useState<string | undefined>();
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let ws: WebSocket;

    function resetSession() {
      sessionRef.current = null;
      try { sessionStorage.removeItem(SESSION_KEY); } catch {}
      playerIdRef.current = null;
      pendingAnswerRef.current = null;
      pendingTeamLock.current = null;
      setHostToken(undefined);
      setTeamTurn(undefined);
      setRoom(null);
      setPlayer(null);
    }

    function connect() {
      if (!active) return;
      setIsConnecting(true);
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${location.host}`);
      socketRef.current = ws;
      ws.onopen = () => {
        if (!active) return;
        attempts = 0;
        setIsConnecting(false);
        setConnectionError(rejectedPayloadRef.current);
        ws.send(JSON.stringify({ type: 'ENABLE_COMPACT' }));
        ws.send(JSON.stringify({ type: 'TIME_SYNC', clientSentAt: performance.now() }));
        if (sessionRef.current) {
          // Keep controls disabled until the room has actually been restored.
          ws.send(JSON.stringify({ type: 'RESUME_SESSION', token: sessionRef.current }));
        } else {
          setIsConnected(true);
          if (pendingJoinRef.current) {
            ws.send(JSON.stringify(pendingJoinRef.current));
            pendingJoinRef.current = null;
          }
        }
      };
      ws.onmessage = event => {
        if (!active) return;
        try {
          const message: ServerMessage = JSON.parse(event.data);
          if (message.serverNow !== undefined) serverClock.observe(message.serverNow);
          if (message.type === 'TIME_SYNC') {
            serverClock.sync(message.clientSentAt, message.serverReceivedAt, message.serverNow ?? message.serverReceivedAt);
            window.dispatchEvent(new Event('quiz-clock-sync'));
            return;
          }
          if (message.type === 'ROOM_CREATED' || message.type === 'JOIN_SUCCESS') {
            setIsConnected(true);
            sessionRef.current = message.resumeToken;
            try {
              sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: message.resumeToken, role: message.hostToken ? 'host' : 'player' }));
            } catch {}
            pendingJoinRef.current = null;
            setHostToken(message.hostToken);
            setRoom(message.room);
            setTeamTurn(undefined);
            pendingTeamLock.current = null;
            if (message.type === 'JOIN_SUCCESS') {
              playerIdRef.current = message.player.id;
              setPlayer(message.player);
            } else {
              playerIdRef.current = null;
              setPlayer(null);
            }
          } else if (message.type === 'ROOM_RESUMED') {
            setIsConnected(true);
            setHostToken(message.hostToken);
            setRoom(message.room);
            setTeamTurn(message.teamTurn);
            setPlayer(message.player ?? null);
            playerIdRef.current = message.player?.id ?? null;
            if (pendingJoinRef.current) {
              ws.send(JSON.stringify(pendingJoinRef.current));
              pendingJoinRef.current = null;
            }
            const lock = pendingTeamLock.current;
            const turn = message.teamTurn;
            if (lock && turn && message.player && !turn.locked && turn.captainId === message.player.id &&
                lock.roomCode === message.room.code && lock.questionStartedAt === turn.startedAt &&
                lock.questionId === message.room.currentQuestion?.id) {
              ws.send(JSON.stringify(lock));
            } else pendingTeamLock.current = null;
            const pending = pendingAnswerRef.current;
            if (pending && message.room.status === 'QUESTION' &&
                pending.questionStartedAt === message.room.questionStartedAt &&
                pending.questionId === message.room.currentQuestion?.id && !message.room.answers[pending.playerId]) {
              ws.send(JSON.stringify(pending));
            } else {
              pendingAnswerRef.current = null;
            }
          } else if (message.type === 'TEAM_TURN') {
            setTeamTurn(message.turn);
            if (message.turn.locked || message.turn.captainId !== playerIdRef.current) pendingTeamLock.current = null;
          } else if (message.type === 'ROOM_PATCH') {
            setRoom(previous => { if (!previous) return previous; const next = {...previous,...message.patch}; for(const key of message.removed) delete (next as Partial<GameRoom>)[key]; return next; });
            if (message.patch.status && message.patch.status !== 'QUESTION') { setTeamTurn(undefined); pendingTeamLock.current = null; pendingAnswerRef.current = null; }
            const own = playerIdRef.current && message.patch.players?.[playerIdRef.current]; if (own) setPlayer(own);
          } else if (message.type === 'ROOM_UPDATED') {
            if (message.room.status !== 'QUESTION') { setTeamTurn(undefined); pendingTeamLock.current = null; }
            setRoom(previous => {
              const id=playerIdRef.current;
              if (id && previous?.status==='QUESTION' && message.room.status==='QUESTION' && previous.questionStartedAt===message.room.questionStartedAt && previous.answers[id]) return {...message.room,answers:{...message.room.answers,[id]:previous.answers[id]}};
              return message.room;
            });
            const ownPlayer = playerIdRef.current && message.room.players[playerIdRef.current];
            if (ownPlayer) setPlayer(ownPlayer);
            if (message.room.status !== 'QUESTION') pendingAnswerRef.current = null;
          } else if (message.type === 'PLAYER_JOINED') {
            setRoom(previous => previous ? { ...previous, players: { ...previous.players, [message.player.id]: message.player },
              ...(message.team && previous.teams && { teams: { ...previous.teams, [message.team.id]: message.team },
                availablePartnerIds: [...new Set([...(previous.availablePartnerIds ?? []), message.player.id])] }) } : previous);
          } else if (message.type === 'PLAYER_CONNECTION') {
            setRoom(previous => {
              const target = previous?.players[message.playerId];
              return previous && target ? { ...previous, players: { ...previous.players, [target.id]: { ...target, connected: message.connected } } } : previous;
            });
          } else if (message.type === 'ANSWER_PROGRESS') {
            setRoom(previous => previous?.status === 'QUESTION' &&
              previous.currentQuestionIndex === message.questionIndex && previous.questionStartedAt === message.startedAt
              ? { ...previous, answeredCount: message.answeredCount } : previous);
          } else if (message.type === 'ANSWER_ACCEPTED') {
            pendingAnswerRef.current = null;
            setPlayer(message.player);
            setRoom(previous => previous?.status === 'QUESTION' && previous.questionStartedAt === message.startedAt
              ? { ...previous, answers: { ...previous.answers, [message.playerId]: message.answer },
                players: { ...previous.players, [message.playerId]: message.player } } : previous);
          } else if (message.type === 'SELF_UPDATED') {
            setPlayer(message.player);
          } else if (message.type === 'KICKED' || message.type === 'SESSION_EXPIRED') {
            resetSession();
            setIsConnected(true);
            setConnectionError(message.type === 'KICKED' ? message.reason : message.message);
          } else if (message.type === 'JOIN_ERROR' || message.type === 'ERROR') {
            pendingJoinRef.current = null;
            setConnectionError(message.message);
          }
        } catch {
          setConnectionError('A game update could not be read. Please reconnect.');
        }
      };
      ws.onclose = event => {
        if (!active) return;
        if (event.code === 4001) resetSession();
        if (event.code === 1009) {
          pendingJoinRef.current = null;
          rejectedPayloadRef.current = 'This quiz is too large to launch. Reattach its photos in the editor to resize them, then try again.';
        }
        setIsConnected(false);
        setTeamTurn(undefined);
        setIsConnecting(true);
        setConnectionError(rejectedPayloadRef.current || 'Connection lost. Reconnecting to your room…');
        // Exponential backoff with jitter avoids all 60 phones reconnecting at once.
        const delay = Math.min(10000, 500 * 2 ** Math.min(attempts++, 5)) + Math.random() * 350;
        retry = setTimeout(connect, delay);
      };
      ws.onerror = () => { if (active) setIsConnected(false); };
    }
    connect();
    const syncTime = () => {
      if (!document.hidden && socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(JSON.stringify({ type: 'TIME_SYNC', clientSentAt: performance.now() }));
      }
    };
    const syncTimer = setInterval(syncTime, 30000);
    document.addEventListener('visibilitychange', syncTime);
    const onOnline = () => {
      if (socketRef.current?.readyState === WebSocket.CLOSED) { clearTimeout(retry); connect(); }
    };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      clearTimeout(retry);
      clearInterval(syncTimer);
      document.removeEventListener('visibilitychange', syncTime);
      window.removeEventListener('online', onOnline);
      ws?.close();
    };
  }, []);

  const sendMessage = useCallback((message: ClientMessage): boolean => {
    const encoded = JSON.stringify(message);
    if (message.type === 'HOST_CREATE_ROOM') {
      if (new Blob([encoded]).size > 15 * 1024 * 1024) {
        setConnectionError('This quiz is too large to launch. Resize or remove its largest images and try again.');
        return false;
      }
      rejectedPayloadRef.current = null;
      setConnectionError(null);
    }
    if (message.type === 'PLAYER_PAIR' || message.type === 'HOST_SET_MODE' || message.type === 'HOST_PAIR_REMAINING' || message.type === 'HOST_START_GAME') setConnectionError(null);
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      if (message.type === 'PLAYER_JOIN' || message.type === 'HOST_CREATE_ROOM') pendingJoinRef.current = message;
      if (message.type === 'PLAYER_SUBMIT_ANSWER') pendingAnswerRef.current = message;
      if (message.type === 'TEAM_LOCK') pendingTeamLock.current = message;
      ws.send(encoded);
      return true;
    }
    // Joining during initial connection is queued instead of silently discarded.
    if (message.type === 'PLAYER_JOIN' || message.type === 'HOST_CREATE_ROOM') {
      pendingJoinRef.current = message;
      setConnectionError('Connecting… Your request will continue when ready.');
      return true;
    }
    setConnectionError('Reconnecting. Please wait before trying again.');
    return false;
  }, []);

  const leaveRoom = useCallback(() => {
    if (room) sendMessage({ type: 'LEAVE_ROOM', roomCode: room.code });
    sessionRef.current = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch {}
    playerIdRef.current = null;
    pendingJoinRef.current = null;
    pendingAnswerRef.current = null;
    pendingTeamLock.current = null;
    setHostToken(undefined);
    setRoom(null);
    setTeamTurn(undefined);
    setPlayer(null);
  }, [room?.code, sendMessage]);

  return { isConnected, isConnecting, room, player, teamTurn, hostToken, leaveRoom,
    connectionError, setConnectionError, sendMessage };
}
