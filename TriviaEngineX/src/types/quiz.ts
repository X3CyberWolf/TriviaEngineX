export interface QuestionAudio {
  name: string;
  url: string;
  file?: Blob; // Creator/IndexedDB only; removed before a quiz crosses the socket.
  localOnly?: boolean;
  startSeconds: number;
  endSeconds?: number;
  loop: boolean;
}

export interface QuizSection {
  id: string;
  name: string;
  coverImageUrl?: string;
  isBonus?: boolean;
  defaultPoints?: number;
}

export interface Question {
  id: string;
  text: string;
  options: string[];
  correctOptionIndex: number;
  importIssue?: string;
  timeLimit: number; // in seconds (e.g. 10, 15, 20)
  points: number; // base points (e.g. 1000)
  category?: string;
  explanation?: string;
  imageUrl?: string; // Image URL or Data URL for visual clues/puzzles
  sectionId?: string;
  isBonus?: boolean;
  audio?: QuestionAudio;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  category: string;
  questions: Question[];
  sections?: QuizSection[];
  isCustom?: boolean;
  questionCount?: number; // metadata-only local library record
  typicalTimeLimit?: number;
  createdAt: number;
}

export interface AnswerRecord {
  questionId: string;
  questionText?: string;
  questionNumber?: number;
  outcome?: 'answered' | 'missed' | 'void';
  breakdown?: { basePoints: number; speedBonus: number; streakBonus: number; capReduction: number };
  duoRecap?: string;
  duoAgreed?: boolean;
  optionIndex: number;
  timeTakenMs: number;
  isCorrect: boolean;
  pointsEarned: number;
}

export interface RoomAverages {
  avgScore: number;
  avgAccuracy: number; // percentage e.g. 65
  avgResponseTimeMs: number;
}

export interface Competitor {
  id: string;
  nickname: string;
  avatar: string; // Emoji avatar e.g. ⚡, 🚀, 🦊, 🐯
  score: number;
  streak: number;
  highestStreak: number;
  totalAnswerTimeMs: number;
  answersCount: number;
  correctAnswersCount?: number;
  isSimulated?: boolean;
  connected: boolean;
  rank?: number;
  lastAnswer?: AnswerRecord;
  answerHistory?: AnswerRecord[];
}

export interface Player extends Competitor {
  botCorrectTarget?: number; // Host-only override for a fill bot.
}

export type GameMode = 'classic' | 'duo' | 'mixed';

export interface Team extends Competitor {
  botCorrectTarget?: number; // Host-only target for a simulated duo.
  memberIds: string[];
  lookingForPartner?: boolean;
  invitedPlayerId?: string;
}

// Only members of this team receive its current selections and lock receipt.
export interface TeamTurn {
  teamId: string;
  startedAt: number;
  captainId: string;
  picks: Record<string, number>;
  mirrorOptionIndex?: number;
  locked?: { optionIndex: number; timeTakenMs: number };
}

export type PairAction = 'match' | 'invite' | 'accept' | 'decline' | 'cancel' | 'leave';

export type RoomStatus =
  | 'LOBBY'
  | 'STARTING'
  | 'SECTION_INTRO'
  | 'QUESTION'
  | 'REVEAL'
  | 'LEADERBOARD'
  | 'PODIUM';

export interface RoomSettings {
  mode?: GameMode;
  botCorrectTarget?: number; // A blank target keeps the original random accuracy.
  speedScoring: boolean;
  streakBonus: boolean;
  autoAdvanceCountdown: boolean;
  rapidFire?: boolean;
}

export interface AnswerDistribution {
  [optionIndex: number]: number; // count of players who chose this option
}

export interface GameRoom {
  code: string;
  quiz: Quiz;
  status: RoomStatus;
  currentQuestionIndex: number;
  questionStartedAt: number;
  timeLimit: number; // seconds
  players: Record<string, Player>;
  teams?: Record<string, Team>;
  availablePartnerIds?: string[]; // Eligible human singles in the lobby.
  answers: Record<string, AnswerRecord>;
  maxPlayers: number;
  settings: RoomSettings;
  createdAt: number;
  roomAverages?: RoomAverages;
  voidReason?: string;
  rapidPaused?: boolean;
  series?: { matches: { title: string; standings: { id: string; nickname: string; score: number; placementPoints: number }[] }[] };
  // Clients receive quiz metadata and the current question, never the whole bank.
  questionCount?: number;
  currentQuestion?: Question;
  currentSection?: QuizSection & { index: number; questionCount: number; questionNumber: number; minPoints: number; maxPoints: number };
  sectionCount?: number;
  answeredCount?: number;
  // Host snapshots only; omitted entirely from player messages.
  lobbyMusic?: { name: string; url: string } | null;
  lobbyMusicPlaying?: boolean;
}

// Client to Server WebSocket messages
export type ClientMessage =
  | { type: 'TIME_SYNC'; clientSentAt: number }
  | { type: 'HOST_CREATE_ROOM'; quiz: Quiz; settings?: Partial<RoomSettings> }
  | { type: 'ENABLE_COMPACT' }
  | { type: 'AUDIENCE_JOIN'; roomCode: string }
  | { type: 'HOST_VOID'; roomCode: string; reason: string }
  | { type: 'HOST_RAPID'; roomCode: string; enabled: boolean }
  | { type: 'HOST_PAUSE_RAPID'; roomCode: string; paused: boolean }
  | { type: 'HOST_NEXT_QUIZ'; roomCode: string; quiz: Quiz }
  | { type: 'HOST_SET_MODE'; roomCode: string; mode: GameMode }
  | { type: 'HOST_SET_BOT_TARGET'; roomCode: string; playerId?: string; teamId?: string; target: number | null }
  | { type: 'HOST_PAIR_BOTS'; roomCode: string; playerIds?: [string, string] }
  | { type: 'HOST_SPLIT_BOT_TEAM'; roomCode: string; teamId: string }
  | { type: 'HOST_PAIR_REMAINING'; roomCode: string }
  | { type: 'PLAYER_PAIR'; roomCode: string; action: PairAction; partnerId?: string }
  | { type: 'TEAM_PICK' | 'TEAM_LOCK'; roomCode: string; questionId: string; questionStartedAt: number; optionIndex: number }
  | { type: 'HOST_START_GAME'; roomCode: string }
  | { type: 'HOST_BEGIN_SECTION'; roomCode: string }
  | { type: 'HOST_NEXT_QUESTION'; roomCode: string }
  | { type: 'HOST_REVEAL_QUESTION'; roomCode: string }
  | { type: 'HOST_SHOW_LEADERBOARD'; roomCode: string }
  | { type: 'HOST_SHOW_PODIUM'; roomCode: string }
  | { type: 'HOST_RESTART_GAME'; roomCode: string }
  | { type: 'HOST_ADD_BOTS'; roomCode: string; count: number }
  | { type: 'HOST_REMOVE_BOTS'; roomCode: string }
  | { type: 'HOST_KICK_PLAYER'; roomCode: string; playerId: string }
  | { type: 'HOST_SET_LOBBY_MUSIC'; roomCode: string; playing: boolean }
  | { type: 'RESUME_SESSION'; token: string }
  | { type: 'LEAVE_ROOM'; roomCode: string }
  | { type: 'PLAYER_JOIN'; roomCode: string; nickname: string; avatar: string }
  | { type: 'PLAYER_SUBMIT_ANSWER'; roomCode: string; playerId: string; optionIndex: number; clientTimestamp: number; questionId: string; questionStartedAt: number };

// Server to Client WebSocket messages
export type ServerMessage = (
  | { type: 'TIME_SYNC'; clientSentAt: number; serverReceivedAt: number }
  | { type: 'ROOM_CREATED'; roomCode: string; room: GameRoom; resumeToken: string; hostToken: string }
  | { type: 'TEAM_TURN'; turn: TeamTurn }
  | { type: 'ROOM_UPDATED'; room: GameRoom }
  | { type: 'ROOM_PATCH'; patch: Partial<GameRoom>; removed: (keyof GameRoom)[] }
  | { type: 'AUDIENCE_JOINED'; room: GameRoom }
  | { type: 'JOIN_SUCCESS'; roomCode: string; player: Player; room: GameRoom; resumeToken: string; hostToken?: string }
  | { type: 'ROOM_RESUMED'; room: GameRoom; player?: Player; teamTurn?: TeamTurn; hostToken?: string }
  | { type: 'SESSION_EXPIRED'; message: string }
  | { type: 'PLAYER_JOINED'; player: Player; team?: Team }
  | { type: 'PLAYER_CONNECTION'; playerId: string; connected: boolean }
  | { type: 'ANSWER_PROGRESS'; answeredCount: number; questionIndex: number; startedAt: number }
  | { type: 'SELF_UPDATED'; player: Player }
  | { type: 'JOIN_ERROR'; message: string }
  | { type: 'QUESTION_START'; questionIndex: number; question: Question; timeLimit: number; startedAt: number }
  | { type: 'ANSWER_ACCEPTED'; playerId: string; optionIndex: number; timeTakenMs: number; pointsEarned: number; isCorrect: boolean; player: Player; answer: AnswerRecord; startedAt: number }
  | { type: 'QUESTION_REVEAL'; distribution: AnswerDistribution; correctOptionIndex: number; explanation?: string }
  | { type: 'LEADERBOARD_UPDATE'; topPlayers: Player[]; totalPlayers: number }
  | { type: 'PODIUM_RESULTS'; podium: Player[]; fullRankings: Player[]; roomAverages?: RoomAverages }
  | { type: 'KICKED'; reason: string }
  | { type: 'ERROR'; message: string }
) & { serverNow?: number };

