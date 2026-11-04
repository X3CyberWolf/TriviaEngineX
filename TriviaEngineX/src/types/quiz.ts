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
  createdAt: number;
}

export interface AnswerRecord {
  questionId: string;
  questionText?: string;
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

export interface Player {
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

export type RoomStatus =
  | 'LOBBY'
  | 'STARTING'
  | 'SECTION_INTRO'
  | 'QUESTION'
  | 'REVEAL'
  | 'LEADERBOARD'
  | 'PODIUM';

export interface RoomSettings {
  speedScoring: boolean;
  streakBonus: boolean;
  autoAdvanceCountdown: boolean;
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
  answers: Record<string, AnswerRecord>;
  maxPlayers: number;
  settings: RoomSettings;
  createdAt: number;
  roomAverages?: RoomAverages;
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
  | { type: 'ROOM_UPDATED'; room: GameRoom }
  | { type: 'JOIN_SUCCESS'; roomCode: string; player: Player; room: GameRoom; resumeToken: string; hostToken?: string }
  | { type: 'ROOM_RESUMED'; room: GameRoom; player?: Player; hostToken?: string }
  | { type: 'SESSION_EXPIRED'; message: string }
  | { type: 'PLAYER_JOINED'; player: Player }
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

