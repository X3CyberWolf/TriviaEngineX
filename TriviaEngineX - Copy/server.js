// server.ts
import express3 from "express";
import http from "node:http";
import path3 from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID as randomUUID2 } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

// src/utils/scoring.ts
function calculateSpeedPoints(isCorrect, timeTakenMs, timeLimitSec, maxPoints = 1e3, currentStreak = 0, enableStreaks = true) {
  if (!isCorrect) {
    return {
      points: 0,
      basePoints: 0,
      speedBonus: 0,
      streakBonus: 0,
      speedRatio: 0
    };
  }
  const timeLimitMs = Math.max(1e3, timeLimitSec * 1e3);
  const clampedTimeTaken = Math.min(Math.max(0, timeTakenMs), timeLimitMs);
  const speedRatio = Math.max(0, (timeLimitMs - clampedTimeTaken) / timeLimitMs);
  const basePoints = Math.round(maxPoints * 0.5);
  const speedBonus = Math.round(maxPoints * 0.5 * speedRatio);
  const subtotal = basePoints + speedBonus;
  let streakMultiplier = 1;
  if (enableStreaks && currentStreak >= 2) {
    if (currentStreak === 2) streakMultiplier = 1.1;
    else if (currentStreak <= 4) streakMultiplier = 1.2;
    else streakMultiplier = 1.3;
  }
  const streakBonus = Math.round(subtotal * (streakMultiplier - 1));
  const finalPoints = subtotal + streakBonus;
  return {
    points: finalPoints,
    basePoints,
    speedBonus,
    streakBonus,
    speedRatio
  };
}

// src/data/playerOptions.ts
var FUN_AVATARS = [
  "\u26A1",
  "\u{1F680}",
  "\u{1F525}",
  "\u{1F981}",
  "\u{1F98A}",
  "\u{1F42F}",
  "\u{1F984}",
  "\u{1F43C}",
  "\u{1F985}",
  "\u{1F43A}",
  "\u{1F988}",
  "\u{1F916}",
  "\u{1F47E}",
  "\u{1F3AF}",
  "\u{1F451}",
  "\u{1F48E}",
  "\u{1F31F}",
  "\u{1F355}",
  "\u{1F3B8}",
  "\u{1F3CE}\uFE0F",
  "\u{1F3C6}",
  "\u{1F32A}\uFE0F",
  "\u{1F4A5}",
  "\u{1F6F8}"
];
var BOT_NAMES = [
  "SpeedySam",
  "QuantumQuizzer",
  "TriviaNinja",
  "NeonVolt",
  "TurboTina",
  "PixelPilot",
  "FlashGordon",
  "BlazeRider",
  "CyberNova",
  "RapidRay",
  "EchoPulse",
  "AeroAce",
  "SonicSpecter",
  "VortexVince",
  "HyperHawk",
  "AstroAlex",
  "CosmicCleo",
  "BlitzBot",
  "ZenithZoe",
  "OmegaOwl",
  "FalconFury",
  "MatrixMax",
  "SparkySteve",
  "ChronoChris",
  "NebulaNick",
  "ApexArcher",
  "SolarSprint",
  "DynamoDan",
  "XenoVal",
  "PhantomPip",
  "PrismPete",
  "TitanToby",
  "RacerRyan",
  "BoltBella",
  "ShadowSam",
  "StarlightSue",
  "VectorVic",
  "MirageMaya",
  "ThunderTom",
  "GlitchGabe",
  "CipherClara",
  "ByteBen",
  "RocketRita",
  "FrostFox",
  "KineticKai",
  "PulsePaul",
  "ApexAnna",
  "SpecterSyd",
  "WhizKidWill",
  "NovaNathan",
  "Stratosphere",
  "HorizonHank",
  "TurboTrixie",
  "ZenonZack",
  "QuarkQuinn",
  "LaserLuke",
  "MeteorMolly",
  "VerveVera",
  "WarpWalker",
  "DriftDave"
];

// src/server/roomSnapshot.ts
function publicPlayer(player) {
  const { answerHistory, lastAnswer, ...summary } = player;
  return summary;
}
function roomSnapshot(room, isHost = false) {
  const { lobbyMusic, lobbyMusicPlaying, ...publicRoom } = room;
  const question = room.quiz.questions[room.currentQuestionIndex];
  let currentQuestion = room.status === "SECTION_INTRO" ? void 0 : question;
  if (question && room.status === "QUESTION") {
    const { correctOptionIndex, explanation, ...visible } = question;
    currentQuestion = { ...visible, correctOptionIndex: -1 };
  }
  if (currentQuestion && !isHost) {
    const { audio, ...visible } = currentQuestion;
    currentQuestion = visible;
  }
  const activeSections = (room.quiz.sections ?? []).filter((section2) => room.quiz.questions.some((item) => item.sectionId === section2.id));
  const section = activeSections.find((section2) => section2.id === question?.sectionId);
  const members = section ? room.quiz.questions.filter((item) => item.sectionId === section.id) : [];
  return {
    ...publicRoom,
    ...isHost ? { lobbyMusic, lobbyMusicPlaying } : {},
    quiz: { ...room.quiz, questions: [], sections: void 0 },
    sectionCount: activeSections.length || void 0,
    currentSection: section ? {
      ...section,
      index: activeSections.indexOf(section) + 1,
      questionCount: members.length,
      questionNumber: members.findIndex((item) => item.id === question?.id) + 1,
      minPoints: Math.min(...members.map((item) => item.points)),
      maxPoints: Math.max(...members.map((item) => item.points))
    } : void 0,
    questionCount: room.quiz.questions.length,
    currentQuestion,
    players: Object.fromEntries(Object.entries(room.players).map(([id, player]) => [id, publicPlayer(player)])),
    answeredCount: Object.keys(room.answers).length,
    answers: room.status === "QUESTION" ? {} : Object.fromEntries(
      Object.entries(room.answers).map(([id, answer]) => {
        const { questionText, ...summary } = answer;
        return [id, summary];
      })
    )
  };
}

// src/server/lobbyMusic.ts
import express from "express";
import { mkdtemp, writeFile, unlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
var AUDIO_TYPES = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".webm": "audio/webm"
};
var LIMIT = 20 * 1024 * 1024;
async function installLobbyMusic(app2, options) {
  const directory = await mkdtemp(path.join(tmpdir(), "xenos-quiz-audio-"));
  const tracks = /* @__PURE__ */ new Map();
  const authenticate = (req, res, next) => {
    const code = String(req.params.code);
    if (!options.isHost(code, req.get("X-Host-Token") || "")) {
      res.status(403).json({ message: "Only the host can change lobby music." });
      return;
    }
    const room = options.getRoom(code);
    if (!room || room.status !== "LOBBY") {
      res.status(409).json({ message: "Change music while the room is in the lobby." });
      return;
    }
    next();
  };
  async function removeTrack(code) {
    const track = tracks.get(code);
    tracks.delete(code);
    if (track) await unlink(track.file).catch(() => {
    });
  }
  app2.post(
    "/api/rooms/:code/lobby-music",
    authenticate,
    express.raw({ type: () => true, limit: LIMIT }),
    async (req, res) => {
      let file;
      try {
        const code = String(req.params.code);
        const room = options.getRoom(code);
        if (!room || room.status !== "LOBBY") {
          res.status(409).json({ message: "Return to the lobby before uploading music." });
          return;
        }
        const name = path.basename(decodeURIComponent(req.get("X-Audio-Name") || "")).slice(0, 160);
        const type = AUDIO_TYPES[path.extname(name).toLowerCase()];
        const audio = req.body;
        if (!type || !Buffer.isBuffer(audio) || audio.length < 12) {
          res.status(400).json({ message: "Choose an MP3, M4A, WAV, AAC, OGG, FLAC or WebM audio file (up to 20 MB)." });
          return;
        }
        const id = randomUUID();
        file = path.join(directory, id);
        await writeFile(file, audio);
        if (options.getRoom(code) !== room || room.status !== "LOBBY") {
          await unlink(file).catch(() => {
          });
          res.status(409).json({ message: "The lobby closed before the upload finished." });
          return;
        }
        const previous = tracks.get(code);
        tracks.set(code, { id, file, type });
        room.lobbyMusic = { name, url: `/api/rooms/${code}/lobby-music/${id}` };
        room.lobbyMusicPlaying = true;
        if (previous) await unlink(previous.file).catch(() => {
        });
        options.onChange(code);
        res.json({ music: room.lobbyMusic });
      } catch {
        if (file) await unlink(file).catch(() => {
        });
        res.status(500).json({ message: "The song could not be uploaded. Please try again." });
      }
    }
  );
  app2.get("/api/rooms/:code/lobby-music/:id", (req, res) => {
    const track = tracks.get(String(req.params.code));
    if (!track || track.id !== req.params.id) {
      res.status(404).end();
      return;
    }
    res.type(track.type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(track.file, { maxAge: "1d", immutable: true }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  });
  app2.delete("/api/rooms/:code/lobby-music", authenticate, async (req, res) => {
    const code = String(req.params.code);
    const room = options.getRoom(code);
    await removeTrack(code);
    if (room) {
      room.lobbyMusic = null;
      room.lobbyMusicPlaying = false;
      options.onChange(code);
    }
    res.status(204).end();
  });
  app2.use((error, _req, res, next) => {
    if (error?.type === "entity.too.large") {
      res.status(413).json({ message: "The song must be 20 MB or smaller." });
    } else {
      next(error);
    }
  });
  return { removeTrack, close: () => rm(directory, { recursive: true, force: true }) };
}

// src/server/questionImages.ts
import express2 from "express";
import { createHash } from "node:crypto";
import { mkdtemp as mkdtemp2, rm as rm2, writeFile as writeFile2 } from "node:fs/promises";
import { tmpdir as tmpdir2 } from "node:os";
import path2 from "node:path";
var MAX_IMAGE_BYTES = 8 * 1024 * 1024;
var MAX_STORE_BYTES = 128 * 1024 * 1024;
var UNCLAIMED_TTL = 15 * 60 * 1e3;
function validImage(bytes, type) {
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/webp") return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (type === "image/gif") return /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6));
  return type === "image/avif" && bytes.toString("ascii", 4, 8) === "ftyp" && /avif|avis/.test(bytes.toString("ascii", 8, 32));
}
async function installQuestionImages(app2) {
  const directory = await mkdtemp2(path2.join(tmpdir2(), "xenos-question-images-"));
  const images = /* @__PURE__ */ new Map();
  const writes = /* @__PURE__ */ new Map();
  const roomImages = /* @__PURE__ */ new Map();
  let totalBytes = 0;
  async function store(bytes, type) {
    type = type.toLowerCase().replace("image/jpg", "image/jpeg");
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || !validImage(bytes, type)) throw new Error("Choose a supported image under 8 MB.");
    const id = createHash("sha256").update(type).update(bytes).digest("hex");
    const existing = images.get(id);
    if (existing) {
      existing.touched = Date.now();
      return existing;
    }
    const writing = writes.get(id);
    if (writing) return writing;
    if (totalBytes + bytes.length > MAX_STORE_BYTES) throw new Error("Image storage is full. Wait for unused uploads to clear or use smaller images.");
    totalBytes += bytes.length;
    const operation = (async () => {
      const image = { id, type, size: bytes.length, file: path2.join(directory, id), touched: Date.now(), rooms: /* @__PURE__ */ new Set() };
      try {
        await writeFile2(image.file, bytes);
        images.set(id, image);
        return image;
      } catch (error) {
        totalBytes -= bytes.length;
        throw error;
      } finally {
        writes.delete(id);
      }
    })();
    writes.set(id, operation);
    return operation;
  }
  app2.post("/api/question-images", (req, res, next) => {
    if (Number(req.headers["content-length"]) > MAX_IMAGE_BYTES) {
      res.status(413).json({ error: "The image is too large. Use an image under 8 MB." });
      return;
    }
    next();
  }, express2.raw({ type: () => true, limit: MAX_IMAGE_BYTES }), async (req, res) => {
    try {
      const type = String(req.headers["content-type"] || "").split(";")[0].trim();
      const image = await store(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), type);
      res.setHeader("Cache-Control", "no-store");
      res.json({ url: `/api/question-images/${image.id}` });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "The image could not be uploaded." });
    }
  });
  app2.use("/api/question-images", (error, _req, res, next) => {
    if (error?.type === "entity.too.large") {
      res.status(413).json({ error: "The image is too large. Use an image under 8 MB." });
      return;
    }
    next(error);
  });
  app2.get("/api/question-images/:id", (req, res) => {
    const image = images.get(req.params.id);
    if (!image) {
      res.status(404).end();
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("ETag", `"${image.id}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type(image.type).sendFile(image.file);
  });
  const cleanup2 = setInterval(() => {
    for (const [id, image] of images) {
      if (!image.rooms.size && Date.now() - image.touched > UNCLAIMED_TTL) {
        images.delete(id);
        totalBytes -= image.size;
        void rm2(image.file, { force: true }).catch(() => {
        });
      }
    }
  }, 6e4);
  cleanup2.unref();
  return {
    async prepareQuiz(code, quiz) {
      const ids = /* @__PURE__ */ new Set();
      const prepare = async (source) => {
        let imageUrl = source;
        const embedded = imageUrl && /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([a-z0-9+/=\s]+)$/i.exec(imageUrl);
        if (embedded) {
          const image = await store(Buffer.from(embedded[2], "base64"), embedded[1]);
          imageUrl = `/api/question-images/${image.id}`;
        }
        const id = imageUrl?.match(/^\/api\/question-images\/([a-f0-9]{64})$/)?.[1];
        if (id) {
          if (!images.has(id)) throw new Error("A question or cover image expired. Open the saved quiz and host it again.");
          ids.add(id);
        }
        return imageUrl;
      };
      const questions = [];
      for (const question of quiz.questions) questions.push({ ...question, imageUrl: await prepare(question.imageUrl) });
      const sections = [];
      for (const section of quiz.sections ?? []) sections.push({ ...section, coverImageUrl: await prepare(section.coverImageUrl) });
      for (const id of ids) images.get(id).rooms.add(code);
      roomImages.set(code, ids);
      return { ...quiz, questions, sections: quiz.sections ? sections : void 0 };
    },
    removeRoom(code) {
      for (const id of roomImages.get(code) ?? []) {
        const image = images.get(id);
        if (image) {
          image.rooms.delete(code);
          image.touched = Date.now();
        }
      }
      roomImages.delete(code);
    },
    async close() {
      clearInterval(cleanup2);
      await Promise.allSettled(writes.values());
      await rm2(directory, { recursive: true, force: true });
    }
  };
}

// src/server/validateQuiz.ts
function validQuiz(quiz) {
  if (!quiz || typeof quiz.title !== "string" || !quiz.title.trim() || !Array.isArray(quiz.questions) || !quiz.questions.length || quiz.questions.length > 2e3) return false;
  if (quiz.sections !== void 0 && (!Array.isArray(quiz.sections) || quiz.sections.length > 200 || quiz.sections.some((section) => !section || typeof section.id !== "string" || typeof section.name !== "string" || !section.name.trim() || section.name.length > 100 || section.defaultPoints !== void 0 && (!Number.isFinite(section.defaultPoints) || section.defaultPoints < 0 || section.defaultPoints > 1e5)))) return false;
  const sections = new Map((quiz.sections ?? []).map((section) => [section.id, section]));
  if (sections.size !== (quiz.sections?.length ?? 0) || new Set(quiz.questions.map((question) => question?.id)).size !== quiz.questions.length) return false;
  return quiz.questions.every((question) => {
    if (!question || typeof question.id !== "string" || typeof question.text !== "string" || !question.text.trim() || !Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4 || !question.options.every((option) => typeof option === "string" && option.trim()) || !Number.isInteger(question.correctOptionIndex) || question.correctOptionIndex < 0 || question.correctOptionIndex >= question.options.length || !Number.isFinite(question.timeLimit) || question.timeLimit < 1 || question.timeLimit > 600 || !Number.isFinite(question.points) || question.points < 0 || question.points > 1e5) return false;
    if (sections.size && !sections.has(question.sectionId ?? "")) return false;
    const bonus = question.isBonus || sections.get(question.sectionId ?? "")?.isBonus;
    if (bonus && (!Number.isInteger(question.points) || question.points < 5e3 || question.points > 1e4)) return false;
    const audio = question.audio;
    return !audio || typeof audio.name === "string" && audio.name.length <= 160 && typeof audio.url === "string" && (audio.localOnly === true && audio.url === "" || audio.localOnly !== true && /^https?:\/\//i.test(audio.url)) && !audio.file && Number.isFinite(audio.startSeconds) && audio.startSeconds >= 0 && audio.startSeconds <= 86400 && (audio.endSeconds === void 0 || Number.isFinite(audio.endSeconds) && audio.endSeconds > audio.startSeconds && audio.endSeconds <= 86400) && typeof audio.loop === "boolean";
  });
}

// src/utils/quizSections.ts
var bonusPoints = (value) => Math.min(1e4, Math.max(5e3, Number.isFinite(value) ? Math.round(value) : 7500));
function orderQuiz(quiz) {
  if (!quiz.sections?.length) return quiz;
  return { ...quiz, questions: quiz.sections.flatMap((section) => quiz.questions.filter((question) => question.sectionId === section.id).map((question) => ({
    ...question,
    isBonus: Boolean(section.isBonus || question.isBonus),
    points: section.isBonus || question.isBonus ? bonusPoints(question.points) : question.points
  }))) };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path3.dirname(__filename);
var portArgument = process.argv.indexOf("--port");
var PORT = Number(process.env.PORT ?? (portArgument >= 0 ? process.argv[portArgument + 1] : 3e3));
var app = express3();
app.disable("x-powered-by");
var questionImages;
var server = http.createServer(app);
var wss = new WebSocketServer({ server, maxPayload: 16 * 1024 * 1024, perMessageDeflate: false });
var rooms = /* @__PURE__ */ new Map();
var socketMeta = /* @__PURE__ */ new Map();
var roomClients = /* @__PURE__ */ new Map();
var sessions = /* @__PURE__ */ new Map();
var sessionSockets = /* @__PURE__ */ new Map();
var botTimers = /* @__PURE__ */ new Map();
var questionTimers = /* @__PURE__ */ new Map();
var revealTimers = /* @__PURE__ */ new Map();
var lastActivity = /* @__PURE__ */ new Map();
var progressTimers = /* @__PURE__ */ new Map();
var musicStore;
function send(ws, message) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...message, serverNow: Date.now() }));
}
function broadcast(code, message, hostMessage) {
  const serverNow = Date.now();
  const encoded = JSON.stringify({ ...message, serverNow });
  const hostEncoded = hostMessage ? JSON.stringify({ ...hostMessage, serverNow }) : encoded;
  for (const ws of roomClients.get(code) ?? []) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (ws.bufferedAmount > 4 * 1024 * 1024) {
      ws.terminate();
      continue;
    }
    ws.send(socketMeta.get(ws)?.isHost ? hostEncoded : encoded);
  }
}
function updateRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  broadcast(
    code,
    { type: "ROOM_UPDATED", room: roomSnapshot(room) },
    { type: "ROOM_UPDATED", room: roomSnapshot(room, true) }
  );
  if (room.status === "PODIUM") {
    for (const ws of roomClients.get(code) ?? []) {
      const id = socketMeta.get(ws)?.playerId;
      if (id && room.players[id]) send(ws, { type: "SELF_UPDATED", player: room.players[id] });
    }
  }
}
function attach(ws, meta, code) {
  if (meta.roomCode && meta.roomCode !== code) detach(ws, meta);
  meta.roomCode = code;
  let clients = roomClients.get(code);
  if (!clients) roomClients.set(code, clients = /* @__PURE__ */ new Set());
  clients.add(ws);
  if (meta.token) {
    sessions.set(meta.token, { roomCode: code, playerId: meta.playerId, isHost: meta.isHost, token: meta.token });
    sessionSockets.set(meta.token, ws);
  }
  lastActivity.set(code, Date.now());
}
function detach(ws, meta) {
  if (!meta.roomCode) return;
  roomClients.get(meta.roomCode)?.delete(ws);
  if (meta.token && sessionSockets.get(meta.token) !== ws) return;
  const room = rooms.get(meta.roomCode);
  if (room && meta.playerId && room.players[meta.playerId]) {
    room.players[meta.playerId].connected = false;
    broadcast(room.code, { type: "PLAYER_CONNECTION", playerId: meta.playerId, connected: false });
  }
  if (meta.token) sessionSockets.delete(meta.token);
}
function generateRoomCode() {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  } while (rooms.has(code));
  return code;
}
function clearQuestionTimers(code) {
  clearTimeout(progressTimers.get(code));
  progressTimers.delete(code);
  for (const timer of botTimers.get(code) ?? []) clearTimeout(timer);
  botTimers.delete(code);
  clearTimeout(questionTimers.get(code));
  questionTimers.delete(code);
  clearTimeout(revealTimers.get(code));
  revealTimers.delete(code);
}
function progress(room) {
  if (progressTimers.has(room.code)) return;
  progressTimers.set(room.code, setTimeout(() => {
    progressTimers.delete(room.code);
    if (rooms.get(room.code) !== room || room.status !== "QUESTION") return;
    const encoded = JSON.stringify({
      type: "ANSWER_PROGRESS",
      answeredCount: Object.keys(room.answers).length,
      questionIndex: room.currentQuestionIndex,
      startedAt: room.questionStartedAt
    });
    for (const ws of roomClients.get(room.code) ?? []) {
      if (socketMeta.get(ws)?.isHost && ws.readyState === WebSocket.OPEN) ws.send(encoded);
    }
  }, 50));
}
function recordAnswer(room, player, optionIndex, timeTakenMs) {
  const question = room.quiz.questions[room.currentQuestionIndex];
  const isCorrect = optionIndex === question.correctOptionIndex;
  const result = calculateSpeedPoints(
    isCorrect,
    room.settings.speedScoring ? timeTakenMs : 0,
    question.timeLimit,
    question.points,
    player.streak,
    room.settings.streakBonus
  );
  const answer = {
    questionId: question.id,
    questionText: question.text,
    optionIndex,
    timeTakenMs,
    isCorrect,
    pointsEarned: result.points
  };
  if (question.isBonus) result.points = Math.min(question.points, result.points);
  answer.pointsEarned = result.points;
  player.score += result.points;
  player.streak = isCorrect ? player.streak + 1 : 0;
  player.highestStreak = Math.max(player.highestStreak, player.streak);
  player.totalAnswerTimeMs += timeTakenMs;
  player.answersCount += 1;
  player.correctAnswersCount = (player.correctAnswersCount || 0) + Number(isCorrect);
  player.lastAnswer = answer;
  (player.answerHistory ??= []).push(answer);
  room.answers[player.id] = answer;
  progress(room);
  checkAllAnswered(room);
  return answer;
}
function rankPlayers(room) {
  const sorted = Object.values(room.players).sort((a, b) => b.score - a.score || a.totalAnswerTimeMs - b.totalAnswerTimeMs);
  sorted.forEach((player, index) => {
    player.rank = index + 1;
  });
  return sorted;
}
function revealQuestion(code) {
  const room = rooms.get(code);
  if (!room || room.status !== "QUESTION") return;
  clearQuestionTimers(code);
  room.status = "REVEAL";
  rankPlayers(room);
  updateRoom(code);
}
function checkAllAnswered(room) {
  if (!room.settings.autoAdvanceCountdown || revealTimers.has(room.code)) return;
  const active = Object.values(room.players).filter((player) => player.connected || player.isSimulated);
  if (active.length && active.every((player) => room.answers[player.id])) {
    const startedAt = room.questionStartedAt;
    revealTimers.set(room.code, setTimeout(() => {
      if (rooms.get(room.code)?.questionStartedAt === startedAt) revealQuestion(room.code);
    }, 1200));
  }
}
function startQuestion(room, index) {
  clearQuestionTimers(room.code);
  const question = room.quiz.questions[index];
  if (!question) return;
  room.currentQuestionIndex = index;
  room.status = "QUESTION";
  room.questionStartedAt = Date.now();
  room.timeLimit = question.timeLimit;
  room.answers = {};
  updateRoom(room.code);
  questionTimers.set(room.code, setTimeout(() => revealQuestion(room.code), question.timeLimit * 1e3));
  const startedAt = room.questionStartedAt;
  const timers = [];
  for (const bot of Object.values(room.players).filter((p) => p.isSimulated)) {
    const minDelay = Math.min(1200, question.timeLimit * 100);
    const maxDelay = Math.max(minDelay, question.timeLimit * 1e3 - 100);
    const delay = Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
    const wrong = question.options.map((_, i) => i).filter((i) => i !== question.correctOptionIndex);
    const option = Math.random() < 0.75 ? question.correctOptionIndex : wrong[Math.floor(Math.random() * wrong.length)];
    timers.push(setTimeout(() => {
      if (room.status === "QUESTION" && room.questionStartedAt === startedAt && !room.answers[bot.id]) {
        recordAnswer(room, bot, option, Date.now() - startedAt);
      }
    }, delay));
  }
  botTimers.set(room.code, timers);
}
function advanceToQuestion(room, index) {
  const question = room.quiz.questions[index];
  if (!question) {
    showPodium(room);
    return;
  }
  const section = room.quiz.sections?.find((section2) => section2.id === question.sectionId);
  if (section && (index === 0 || room.quiz.questions[index - 1].sectionId !== section.id)) {
    clearQuestionTimers(room.code);
    room.currentQuestionIndex = index;
    room.questionStartedAt = 0;
    room.timeLimit = question.timeLimit;
    room.answers = {};
    room.status = "SECTION_INTRO";
    updateRoom(room.code);
  } else startQuestion(room, index);
}
function showPodium(room) {
  clearQuestionTimers(room.code);
  room.status = "PODIUM";
  const players = rankPlayers(room);
  const count = players.length || 1;
  const answers = players.reduce((sum, p) => sum + p.answersCount, 0);
  room.roomAverages = {
    avgScore: Math.round(players.reduce((sum, p) => sum + p.score, 0) / count),
    avgAccuracy: answers ? Math.round(players.reduce((sum, p) => sum + (p.correctAnswersCount || 0), 0) / answers * 100) : 0,
    avgResponseTimeMs: answers ? Math.round(players.reduce((sum, p) => sum + p.totalAnswerTimeMs, 0) / answers) : 0
  };
  updateRoom(room.code);
}
wss.on("connection", (ws) => {
  const meta = { alive: true };
  socketMeta.set(ws, meta);
  ws.on("pong", () => {
    meta.alive = true;
  });
  ws.on("error", () => {
  });
  ws.on("message", async (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (!msg || typeof msg.type !== "string") return;
      if (meta.roomCode) lastActivity.set(meta.roomCode, Date.now());
      if (msg.type.startsWith("HOST_") && msg.type !== "HOST_CREATE_ROOM" && (!meta.isHost || !("roomCode" in msg) || meta.roomCode !== msg.roomCode)) {
        send(ws, { type: "ERROR", message: "Only the host can control this room." });
        return;
      }
      switch (msg.type) {
        case "TIME_SYNC": {
          if (Number.isFinite(msg.clientSentAt)) send(ws, { type: "TIME_SYNC", clientSentAt: msg.clientSentAt, serverReceivedAt: Date.now() });
          break;
        }
        case "HOST_CREATE_ROOM": {
          if (!validQuiz(msg.quiz)) {
            send(ws, { type: "ERROR", message: "Check your sections, questions and audio settings. Bonus questions need 5,000\u201310,000 points." });
            return;
          }
          const code = generateRoomCode();
          let preparedQuiz;
          try {
            preparedQuiz = await questionImages.prepareQuiz(code, orderQuiz(msg.quiz));
          } catch (error) {
            questionImages.removeRoom(code);
            send(ws, { type: "ERROR", message: error instanceof Error ? error.message : "Quiz media could not be prepared." });
            return;
          }
          if (ws.readyState !== WebSocket.OPEN) {
            questionImages.removeRoom(code);
            return;
          }
          const previousToken = meta.token;
          detach(ws, meta);
          if (previousToken) {
            sessions.delete(previousToken);
            sessionSockets.delete(previousToken);
          }
          const room = {
            code,
            quiz: preparedQuiz,
            status: "LOBBY",
            currentQuestionIndex: -1,
            questionStartedAt: 0,
            timeLimit: msg.quiz.questions[0].timeLimit,
            players: {},
            answers: {},
            maxPlayers: 60,
            createdAt: Date.now(),
            lobbyMusic: null,
            lobbyMusicPlaying: false,
            settings: {
              speedScoring: msg.settings?.speedScoring ?? true,
              streakBonus: msg.settings?.streakBonus ?? true,
              autoAdvanceCountdown: msg.settings?.autoAdvanceCountdown ?? true
            }
          };
          rooms.set(code, room);
          meta.roomCode = void 0;
          meta.playerId = void 0;
          meta.isHost = true;
          meta.token = randomUUID2();
          attach(ws, meta, code);
          send(ws, { type: "ROOM_CREATED", roomCode: code, room: roomSnapshot(room, true), resumeToken: meta.token, hostToken: meta.token });
          break;
        }
        case "RESUME_SESSION": {
          const session = sessions.get(msg.token);
          const room = session?.roomCode && rooms.get(session.roomCode);
          if (!session || !room || session.playerId && !room.players[session.playerId]) {
            send(ws, { type: "SESSION_EXPIRED", message: "This room is no longer available. Join or host a quiz again." });
            return;
          }
          const olderSocket = sessionSockets.get(msg.token);
          Object.assign(meta, session, { alive: true });
          attach(ws, meta, room.code);
          if (olderSocket && olderSocket !== ws) olderSocket.close(4001, "Session resumed");
          const player = meta.playerId ? room.players[meta.playerId] : void 0;
          if (player) player.connected = true;
          const snapshot = roomSnapshot(room, Boolean(meta.isHost));
          if (player && room.answers[player.id]) snapshot.answers[player.id] = room.answers[player.id];
          send(ws, {
            type: "ROOM_RESUMED",
            room: snapshot,
            player: player && (room.status === "PODIUM" ? player : publicPlayer(player)),
            hostToken: meta.isHost ? meta.token : void 0
          });
          if (player) broadcast(room.code, { type: "PLAYER_CONNECTION", playerId: player.id, connected: true });
          break;
        }
        case "PLAYER_JOIN": {
          const room = rooms.get(String(msg.roomCode).toUpperCase().trim());
          if (!room) {
            send(ws, { type: "JOIN_ERROR", message: "Room code not found." });
            return;
          }
          if (meta.roomCode === room.code && meta.playerId && room.players[meta.playerId]) {
            send(ws, {
              type: "JOIN_SUCCESS",
              roomCode: room.code,
              player: publicPlayer(room.players[meta.playerId]),
              room: roomSnapshot(room, Boolean(meta.isHost)),
              resumeToken: meta.token,
              hostToken: meta.isHost ? meta.token : void 0
            });
            return;
          }
          if (Object.keys(room.players).length >= room.maxPlayers) {
            send(ws, { type: "JOIN_ERROR", message: `Room is full (${room.maxPlayers} players maximum).` });
            return;
          }
          const keepHost = meta.isHost && meta.roomCode === room.code;
          if (!keepHost) {
            const previousToken = meta.token;
            detach(ws, meta);
            if (previousToken) {
              sessions.delete(previousToken);
              sessionSockets.delete(previousToken);
            }
            meta.roomCode = void 0;
          }
          const cleanNick = String(msg.nickname || "Player").trim().slice(0, 16) || "Player";
          let nickname = cleanNick;
          let suffix = 2;
          while (Object.values(room.players).some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) nickname = `${cleanNick}${suffix++}`;
          const player = {
            id: `p_${randomUUID2()}`,
            nickname,
            avatar: FUN_AVATARS.includes(msg.avatar) ? msg.avatar : FUN_AVATARS[0],
            score: 0,
            streak: 0,
            highestStreak: 0,
            totalAnswerTimeMs: 0,
            answersCount: 0,
            connected: true
          };
          room.players[player.id] = player;
          meta.playerId = player.id;
          meta.isHost = Boolean(keepHost);
          if (!keepHost) meta.token = randomUUID2();
          attach(ws, meta, room.code);
          send(ws, {
            type: "JOIN_SUCCESS",
            roomCode: room.code,
            player,
            room: roomSnapshot(room, Boolean(meta.isHost)),
            resumeToken: meta.token,
            hostToken: meta.isHost ? meta.token : void 0
          });
          broadcast(room.code, { type: "PLAYER_JOINED", player });
          break;
        }
        case "HOST_ADD_BOTS": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "LOBBY" || !Number.isInteger(msg.count)) return;
          const count = Math.max(0, Math.min(msg.count, room.maxPlayers - Object.keys(room.players).length));
          for (let i = 0; i < count; i++) {
            const names = BOT_NAMES.filter((n) => !Object.values(room.players).some((p) => p.nickname === n));
            const player = {
              id: `bot_${randomUUID2()}`,
              nickname: names[Math.floor(Math.random() * names.length)] || `Bot${Object.keys(room.players).length + 1}`,
              avatar: FUN_AVATARS[Math.floor(Math.random() * FUN_AVATARS.length)],
              score: 0,
              streak: 0,
              highestStreak: 0,
              totalAnswerTimeMs: 0,
              answersCount: 0,
              isSimulated: true,
              connected: true
            };
            room.players[player.id] = player;
          }
          updateRoom(room.code);
          break;
        }
        case "HOST_REMOVE_BOTS": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "LOBBY") return;
          for (const player of Object.values(room.players)) if (player.isSimulated) delete room.players[player.id];
          updateRoom(room.code);
          break;
        }
        case "HOST_KICK_PLAYER": {
          const room = rooms.get(msg.roomCode);
          if (!room || !room.players[msg.playerId]) return;
          delete room.players[msg.playerId];
          delete room.answers[msg.playerId];
          for (const client of [...roomClients.get(room.code) ?? []]) {
            const info = socketMeta.get(client);
            if (info?.playerId === msg.playerId) {
              send(client, { type: "KICKED", reason: "You were removed by the room host." });
              roomClients.get(room.code)?.delete(client);
              if (info.token) {
                sessions.delete(info.token);
                sessionSockets.delete(info.token);
              }
              info.roomCode = void 0;
              info.playerId = void 0;
              info.isHost = false;
              info.token = void 0;
            }
          }
          for (const [token, session] of sessions) if (session.roomCode === room.code && session.playerId === msg.playerId) sessions.delete(token);
          updateRoom(room.code);
          if (room.status === "QUESTION") checkAllAnswered(room);
          break;
        }
        case "HOST_SET_LOBBY_MUSIC": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "LOBBY" || !room.lobbyMusic || typeof msg.playing !== "boolean") return;
          room.lobbyMusicPlaying = msg.playing;
          updateRoom(room.code);
          break;
        }
        case "HOST_START_GAME": {
          const room = rooms.get(msg.roomCode);
          if (room?.status === "LOBBY") advanceToQuestion(room, 0);
          break;
        }
        case "HOST_BEGIN_SECTION": {
          const room = rooms.get(msg.roomCode);
          if (room?.status === "SECTION_INTRO") startQuestion(room, room.currentQuestionIndex);
          break;
        }
        case "HOST_NEXT_QUESTION": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "LEADERBOARD") return;
          if (room.currentQuestionIndex + 1 >= room.quiz.questions.length) showPodium(room);
          else advanceToQuestion(room, room.currentQuestionIndex + 1);
          break;
        }
        case "HOST_REVEAL_QUESTION":
          revealQuestion(msg.roomCode);
          break;
        case "HOST_SHOW_LEADERBOARD": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "REVEAL") return;
          room.status = "LEADERBOARD";
          rankPlayers(room);
          updateRoom(room.code);
          break;
        }
        case "HOST_SHOW_PODIUM": {
          const room = rooms.get(msg.roomCode);
          if (room && ["REVEAL", "LEADERBOARD", "PODIUM"].includes(room.status)) showPodium(room);
          break;
        }
        case "HOST_RESTART_GAME": {
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "PODIUM") return;
          clearQuestionTimers(room.code);
          room.status = "LOBBY";
          room.currentQuestionIndex = -1;
          room.answers = {};
          room.questionStartedAt = 0;
          for (const player of Object.values(room.players)) {
            Object.assign(player, {
              score: 0,
              streak: 0,
              highestStreak: 0,
              totalAnswerTimeMs: 0,
              answersCount: 0,
              correctAnswersCount: 0,
              answerHistory: []
            });
            delete player.lastAnswer;
            delete player.rank;
          }
          delete room.roomAverages;
          updateRoom(room.code);
          break;
        }
        case "PLAYER_SUBMIT_ANSWER": {
          if (meta.roomCode !== msg.roomCode || meta.playerId !== msg.playerId) return;
          const room = rooms.get(msg.roomCode);
          if (!room || room.status !== "QUESTION" || room.answers[msg.playerId]) return;
          const player = room.players[msg.playerId];
          const question = room.quiz.questions[room.currentQuestionIndex];
          if (!player || question.id !== msg.questionId || room.questionStartedAt !== msg.questionStartedAt || !Number.isInteger(msg.optionIndex) || msg.optionIndex < 0 || msg.optionIndex >= question.options.length) return;
          const elapsed = Date.now() - room.questionStartedAt;
          if (elapsed >= question.timeLimit * 1e3) {
            revealQuestion(room.code);
            return;
          }
          const answer = recordAnswer(room, player, msg.optionIndex, Math.max(1, elapsed));
          send(ws, {
            type: "ANSWER_ACCEPTED",
            playerId: player.id,
            optionIndex: answer.optionIndex,
            timeTakenMs: answer.timeTakenMs,
            pointsEarned: answer.pointsEarned,
            isCorrect: answer.isCorrect,
            player: publicPlayer(player),
            answer,
            startedAt: room.questionStartedAt
          });
          break;
        }
        case "LEAVE_ROOM": {
          if (meta.roomCode !== msg.roomCode) return;
          const room = rooms.get(msg.roomCode);
          const id = meta.playerId;
          detach(ws, meta);
          if (meta.token) sessions.delete(meta.token);
          if (room && id && room.status === "LOBBY") {
            delete room.players[id];
            updateRoom(room.code);
          }
          meta.roomCode = void 0;
          meta.playerId = void 0;
          meta.isHost = false;
          meta.token = void 0;
          break;
        }
      }
    } catch {
      send(ws, { type: "ERROR", message: "The request could not be processed. Please try again." });
    }
  });
  ws.on("close", () => {
    detach(ws, meta);
    socketMeta.delete(ws);
  });
});
var heartbeat = setInterval(() => {
  for (const [ws, meta] of socketMeta) {
    if (!meta.alive) {
      ws.terminate();
      continue;
    }
    meta.alive = false;
    if (ws.readyState === WebSocket.OPEN) ws.ping();
  }
}, 3e4);
heartbeat.unref();
var cleanup = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const idle = now - (lastActivity.get(code) ?? room.createdAt);
    const connected = roomClients.get(code)?.size ?? 0;
    if (connected === 0 && idle > 60 * 60 * 1e3 || idle > 6 * 60 * 60 * 1e3) {
      clearQuestionTimers(code);
      for (const ws of roomClients.get(code) ?? []) {
        send(ws, { type: "SESSION_EXPIRED", message: "This room has expired. Start a new quiz." });
        const meta = socketMeta.get(ws);
        if (meta) {
          meta.roomCode = void 0;
          meta.playerId = void 0;
          meta.isHost = false;
          meta.token = void 0;
        }
      }
      for (const [token, session] of sessions) {
        if (session.roomCode === code) {
          sessions.delete(token);
          sessionSockets.delete(token);
        }
      }
      rooms.delete(code);
      roomClients.delete(code);
      lastActivity.delete(code);
      questionImages.removeRoom(code);
      void musicStore?.removeTrack(code);
    }
  }
}, 6e4);
cleanup.unref();
app.get("/api/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ status: "ok", version: "1.6.0", activeRooms: rooms.size, timestamp: Date.now() });
});
async function startServer() {
  questionImages = await installQuestionImages(app);
  musicStore = await installLobbyMusic(app, {
    getRoom: (code) => rooms.get(code),
    isHost: (code, token) => {
      const session = sessions.get(token);
      return session?.roomCode === code && session.isHost === true;
    },
    onChange: (code) => {
      lastActivity.set(code, Date.now());
      updateRoom(code);
    }
  });
  const isDev = process.env.NODE_ENV === "development" || !process.env.NODE_ENV && __filename.endsWith(".ts");
  if (isDev) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const dist = path3.resolve(__dirname, "dist");
    app.use((req, res, next) => {
      if (!["GET", "HEAD"].includes(req.method) || !/\.(js|css|html|svg|json)$/.test(req.path)) return next();
      const filename = path3.resolve(dist, `.${req.path}`);
      if (!filename.startsWith(`${dist}${path3.sep}`)) return next();
      res.vary("Accept-Encoding");
      const encoding = req.acceptsEncodings("br", "gzip", "identity");
      const suffix = encoding === "br" ? ".br" : encoding === "gzip" ? ".gz" : "";
      if (!suffix || !existsSync(filename + suffix)) return next();
      res.type(path3.extname(filename));
      res.setHeader("Content-Encoding", encoding === "br" ? "br" : "gzip");
      res.setHeader("Cache-Control", req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      res.sendFile(filename + suffix);
    });
    app.use(express3.static(dist, { setHeaders(res, file) {
      res.setHeader("Cache-Control", file.includes(`${path3.sep}assets${path3.sep}`) ? "public, max-age=31536000, immutable" : "no-cache");
    } }));
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path3.join(dist, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    const address = server.address();
    console.log(`[Xeno's Quiz Engine v1.6.0] Server ready on port ${typeof address === "object" && address ? address.port : PORT}`);
  });
}
function shutdown() {
  clearInterval(heartbeat);
  clearInterval(cleanup);
  for (const code of rooms.keys()) clearQuestionTimers(code);
  for (const ws of wss.clients) ws.terminate();
  server.close();
  void Promise.allSettled([musicStore?.close(), questionImages?.close()]).finally(() => process.exit(0));
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
