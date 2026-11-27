import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BUILTIN_GAMES,
  BUILTIN_LAYOUTS,
  BUILTIN_PACKS,
  BUILTIN_THEMES,
  PLAYER_AVATARS,
  PLAYER_COLORS,
} from './src/shared/types.ts';
import type {
  AnswerArrangement,
  ChoiceVoter,
  GameFormat,
  GamePack,
  GamePhase,
  HostPlayerView,
  HostRoomState,
  PlayerState,
  PublicRoomState,
  QuestionItem,
  SavedGame,
  ShowTheme,
  StageLayoutPreset,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = 12;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'studio-store.json');

interface StudioStore {
  customGames: SavedGame[];
  customThemes: ShowTheme[];
  customLayouts: StageLayoutPreset[];
  customPacks: GamePack[];
}

function loadStore(): StudioStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        customGames: Array.isArray(parsed.customGames) ? parsed.customGames : [],
        customThemes: Array.isArray(parsed.customThemes) ? parsed.customThemes : [],
        customLayouts: Array.isArray(parsed.customLayouts) ? parsed.customLayouts : [],
        customPacks: Array.isArray(parsed.customPacks) ? parsed.customPacks : [],
      };
    }
  } catch (err) {
    console.error('Failed to read studio store:', err);
  }
  return { customGames: [], customThemes: [], customLayouts: [], customPacks: [] };
}

function saveStore(store: StudioStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to write studio store:', err);
  }
}

const studioStore: StudioStore = loadStore();

interface InternalPlayer {
  id: string;
  token: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  streak: number;
  connected: boolean;
  joinedAt: number;
  currentChoice: number | null;
  currentText: string | null;
  votedForId: string | null;
  roundPoints: number;
  buzzedAt: number | null;
}

interface ClientSocket {
  ws: WebSocket;
  role: 'host' | 'stage' | 'player';
  roomCode: string;
  playerId?: string;
  stageKey?: string;
}

interface ServerRoom {
  roomCode: string;
  hostKey: string;
  showTitle: string;
  packTitle: string;
  gameFormat: GameFormat;
  phase: GamePhase;
  questions: QuestionItem[];
  questionIndex: number;
  completedQuestionIds: Set<string>;
  timeRemaining: number;
  timerPaused: boolean;
  allowLateJoin: boolean;
  players: Map<string, InternalPlayer>;
  buzzWinnerId: string | null;
  buzzQueueIds: string[];
  confettiCounter: number;
  answerArrangement: AnswerArrangement;
  autoAdvance: boolean;
  autoAdvanceDelaySec: number;
  autoAdvanceCountdown: number;
  autoReveal: boolean;
  theme: ShowTheme;
  layout: StageLayoutPreset;
  stageKey?: string;
  clients: Set<ClientSocket>;
  lastActivityAt: number;
}

const rooms = new Map<string, ServerRoom>();
const stageChannels = new Map<string, string>(); // stageKey -> active roomCode
const waitingStageClients = new Map<string, Set<ClientSocket>>();

function normalizeStageKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(cleaned) ? cleaned : undefined;
}

function bindStageKeyToRoom(stageKey: string | undefined, room: ServerRoom): void {
  if (!stageKey) return;
  const prevCode = stageChannels.get(stageKey);
  room.stageKey = stageKey;
  stageChannels.set(stageKey, room.roomCode);

  // Move any stage sockets still attached to an older room using the same stageKey
  if (prevCode && prevCode !== room.roomCode) {
    const prevRoom = rooms.get(prevCode);
    if (prevRoom) {
      for (const c of Array.from(prevRoom.clients)) {
        if (c.role === 'stage' && c.stageKey === stageKey) {
          prevRoom.clients.delete(c);
          c.roomCode = room.roomCode;
          room.clients.add(c);
          if (c.ws.readyState === WebSocket.OPEN) {
            c.ws.send(JSON.stringify({ type: 'joined', role: 'stage', roomCode: room.roomCode }));
            c.ws.send(JSON.stringify({ type: 'state', state: buildPublicState(room) }));
          }
        }
      }
    }
  }

  // Attach any idle waiting OBS Stage clients listening on this stageKey
  const waiters = waitingStageClients.get(stageKey);
  if (waiters && waiters.size > 0) {
    for (const c of waiters) {
      c.roomCode = room.roomCode;
      room.clients.add(c);
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(JSON.stringify({ type: 'joined', role: 'stage', roomCode: room.roomCode }));
        c.ws.send(JSON.stringify({ type: 'state', state: buildPublicState(room) }));
      }
    }
    waitingStageClients.delete(stageKey);
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

interface RoomGamePayload {
  showTitle?: string;
  packTitle?: string;
  gameFormat?: GameFormat;
  questions?: QuestionItem[];
  theme?: ShowTheme;
  layout?: StageLayoutPreset;
  answerArrangement?: AnswerArrangement;
  autoAdvance?: boolean;
  autoAdvanceDelaySec?: number;
  autoReveal?: boolean;
  stageKey?: string;
}

function createRoom(options?: RoomGamePayload): ServerRoom {
  const roomCode = generateRoomCode();
  const defaultPack = BUILTIN_PACKS[0];
  const questions =
    Array.isArray(options?.questions) && options.questions.length > 0
      ? structuredClone(options.questions)
      : structuredClone(defaultPack.questions);

  const arrangement: AnswerArrangement =
    options?.answerArrangement === 'horizontal' ||
    options?.answerArrangement === 'grid' ||
    options?.answerArrangement === 'vertical'
      ? options.answerArrangement
      : 'grid';

  const gameFormat: GameFormat =
    options?.gameFormat === 'jeopardy' ? 'jeopardy' : 'standard';

  const room: ServerRoom = {
    roomCode,
    hostKey: crypto.randomBytes(16).toString('hex'),
    showTitle: (options?.showTitle || 'Jeopardy').slice(0, 60),
    packTitle: (options?.packTitle || options?.showTitle || defaultPack.title).slice(0, 64),
    gameFormat,
    phase: 'lobby',
    questions,
    questionIndex: 0,
    completedQuestionIds: new Set(),
    timeRemaining: 0,
    timerPaused: false,
    allowLateJoin: true,
    players: new Map(),
    buzzWinnerId: null,
    buzzQueueIds: [],
    confettiCounter: 0,
    answerArrangement: arrangement,
    autoAdvance: Boolean(options?.autoAdvance),
    autoAdvanceDelaySec:
      typeof options?.autoAdvanceDelaySec === 'number' && options.autoAdvanceDelaySec >= 2
        ? Math.min(30, Math.round(options.autoAdvanceDelaySec))
        : 6,
    autoAdvanceCountdown: 0,
    autoReveal: Boolean(options?.autoReveal),
    theme: options?.theme ? structuredClone(options.theme) : structuredClone(BUILTIN_THEMES[0]),
    layout: options?.layout ? structuredClone(options.layout) : structuredClone(BUILTIN_LAYOUTS[0]),
    stageKey: normalizeStageKey(options?.stageKey),
    clients: new Set(),
    lastActivityAt: Date.now(),
  };
  rooms.set(roomCode, room);
  bindStageKeyToRoom(room.stageKey, room);
  return room;
}

function applyGameToRoom(room: ServerRoom, options: RoomGamePayload): void {
  if (typeof options.showTitle === 'string' && options.showTitle.trim()) {
    room.showTitle = options.showTitle.trim().slice(0, 60);
  }
  if (typeof options.packTitle === 'string' && options.packTitle.trim()) {
    room.packTitle = options.packTitle.trim().slice(0, 64);
  }
  room.gameFormat = options.gameFormat === 'jeopardy' ? 'jeopardy' : 'standard';
  if (Array.isArray(options.questions)) {
    room.questions = structuredClone(options.questions.slice(0, 100));
  }
  if (options.theme) {
    room.theme = structuredClone(options.theme);
  }
  if (options.layout) {
    room.layout = structuredClone(options.layout);
  }
  if (
    options.answerArrangement === 'vertical' ||
    options.answerArrangement === 'horizontal' ||
    options.answerArrangement === 'grid'
  ) {
    room.answerArrangement = options.answerArrangement;
  }
  if (typeof options.autoAdvance === 'boolean') {
    room.autoAdvance = options.autoAdvance;
  }
  if (typeof options.autoAdvanceDelaySec === 'number' && options.autoAdvanceDelaySec >= 2) {
    room.autoAdvanceDelaySec = Math.min(30, Math.round(options.autoAdvanceDelaySec));
  }
  room.autoReveal = Boolean(options.autoReveal);

  // Reset show progress while keeping all Stage screens and Players connected!
  room.phase = 'lobby';
  room.questionIndex = 0;
  room.completedQuestionIds.clear();
  room.timeRemaining = 0;
  room.timerPaused = false;
  resetRoundSubmissions(room);
  for (const p of room.players.values()) {
    p.score = 0;
    p.streak = 0;
  }
}

function getCurrentQuestion(room: ServerRoom): QuestionItem | null {
  if (room.questionIndex < 0 || room.questionIndex >= room.questions.length) {
    return null;
  }
  return room.questions[room.questionIndex];
}

function didPlayerAnswerCurrentRound(room: ServerRoom, p: InternalPlayer): boolean {
  const q = getCurrentQuestion(room);
  if (!q) return false;
  if (q.mode === 'buzzer') {
    return p.buzzedAt !== null;
  }
  return p.currentChoice !== null;
}

function buildPublicState(room: ServerRoom): PublicRoomState {
  const q = getCurrentQuestion(room);
  const showQuestion =
    room.phase !== 'lobby' &&
    room.phase !== 'board' &&
    room.phase !== 'ended' &&
    room.phase !== 'leaderboard' &&
    q !== null;

  const players: PlayerState[] = Array.from(room.players.values()).map((p) => {
    const answered = didPlayerAnswerCurrentRound(room, p);
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      score: p.score,
      streak: p.streak,
      connected: p.connected,
      joinedAt: p.joinedAt,
      hasAnswered: answered,
      didAnswerRound: answered,
      roundPoints: p.roundPoints,
      buzzedAt: p.buzzedAt,
    };
  });

  let choiceCounts: number[] = [];
  let choiceVoters: ChoiceVoter[][] = [];
  if (q && q.choices.length > 0) {
    if (room.phase === 'reveal') {
      choiceCounts = q.choices.map(() => 0);
      choiceVoters = q.choices.map(() => []);
      for (const p of room.players.values()) {
        if (p.currentChoice !== null && p.currentChoice >= 0 && p.currentChoice < q.choices.length) {
          choiceCounts[p.currentChoice] += 1;
          choiceVoters[p.currentChoice].push({
            id: p.id,
            name: p.name,
            avatar: p.avatar,
            color: p.color,
          });
        }
      }
    } else {
      choiceCounts = q.choices.map(() => 0);
      choiceVoters = q.choices.map(() => []);
    }
  }

  let revealedAnswerText: string | null = null;
  if (room.phase === 'reveal' && q) {
    if (q.mode === 'trivia' && q.correctIndex !== null && q.choices[q.correctIndex]) {
      revealedAnswerText = q.choices[q.correctIndex];
    } else if (q.hostNote) {
      revealedAnswerText = q.hostNote;
    }
  }

  const jeopardyBoard = room.questions.map((item) => ({
    id: item.id,
    category: item.category,
    points: item.points,
    completed: room.completedQuestionIds.has(item.id),
  }));

  return {
    roomCode: room.roomCode,
    showTitle: room.showTitle,
    gameFormat: room.gameFormat,
    phase: room.phase,
    questionIndex: room.questionIndex,
    totalQuestions: room.questions.length,
    currentQuestion:
      showQuestion && q
        ? {
            id: q.id,
            mode: q.mode,
            category: q.category,
            prompt: q.prompt,
            choices: q.choices,
            points: q.points,
            timeLimitSec: q.timeLimitSec,
            correctIndex: room.phase === 'reveal' ? q.correctIndex : null,
            revealedAnswerText,
            choiceCounts,
            choiceVoters,
          }
        : null,
    jeopardyBoard,
    completedQuestionIds: Array.from(room.completedQuestionIds),
    timeRemaining: room.timeRemaining,
    timerPaused: room.timerPaused,
    allowLateJoin: room.allowLateJoin,
    maxPlayers: MAX_PLAYERS,
    players,
    buzzWinnerId: room.buzzWinnerId,
    buzzQueueIds: room.buzzQueueIds,
    confettiCounter: room.confettiCounter,
    answerArrangement: room.answerArrangement,
    autoAdvance: room.autoAdvance,
    autoAdvanceDelaySec: room.autoAdvanceDelaySec,
    autoAdvanceCountdown: room.autoAdvanceCountdown,
    autoReveal: room.autoReveal,
    theme: room.theme,
    layout: room.layout,
  };
}

function buildHostState(room: ServerRoom): HostRoomState {
  const pub = buildPublicState(room);
  const q = pub.currentQuestion ? getCurrentQuestion(room) : null;
  const hostPlayers: HostPlayerView[] = Array.from(room.players.values()).map((p) => {
    const answered = didPlayerAnswerCurrentRound(room, p);
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      score: p.score,
      streak: p.streak,
      connected: p.connected,
      joinedAt: p.joinedAt,
      hasAnswered: answered,
      didAnswerRound: answered,
      roundPoints: p.roundPoints,
      buzzedAt: p.buzzedAt,
      currentChoice: p.currentChoice,
      currentText: p.currentText,
      votedForId: p.votedForId,
    };
  });

  return {
    ...pub,
    hostPlayers,
    secretCorrectIndex: q?.correctIndex ?? null,
    secretHostNote: q?.hostNote ?? '',
    allQuestions: room.questions,
    packTitle: room.packTitle,
  };
}

function broadcastRoom(room: ServerRoom): void {
  room.lastActivityAt = Date.now();
  const publicPayload = JSON.stringify({ type: 'state', state: buildPublicState(room) });
  let hostPayload: string | null = null;

  for (const client of room.clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.role === 'host') {
      if (!hostPayload) {
        hostPayload = JSON.stringify({ type: 'state', state: buildHostState(room) });
      }
      client.ws.send(hostPayload);
    } else {
      client.ws.send(publicPayload);
    }
  }
}

function resetRoundSubmissions(room: ServerRoom): void {
  for (const p of room.players.values()) {
    p.currentChoice = null;
    p.currentText = null;
    p.votedForId = null;
    p.roundPoints = 0;
    p.buzzedAt = null;
  }
  room.buzzWinnerId = null;
  room.buzzQueueIds = [];
  room.autoAdvanceCountdown = 0;
}

function startQuestionPhase(room: ServerRoom, idx: number): void {
  if (room.questions.length === 0) {
    room.phase = 'lobby';
    return;
  }
  const safeIdx = Math.max(0, Math.min(idx, room.questions.length - 1));
  room.questionIndex = safeIdx;
  resetRoundSubmissions(room);
  const q = room.questions[safeIdx];
  room.phase = 'question';
  room.timeRemaining = q.timeLimitSec || 25;
  room.timerPaused = false;
}

function advanceToNextQuestionOrEnd(room: ServerRoom): void {
  if (room.gameFormat === 'jeopardy') {
    if (room.completedQuestionIds.size >= room.questions.length && room.questions.length > 0) {
      room.phase = 'ended';
      room.timeRemaining = 0;
      room.autoAdvanceCountdown = 0;
      room.confettiCounter += 1;
    } else {
      resetRoundSubmissions(room);
      room.phase = 'board';
      room.timeRemaining = 0;
    }
    return;
  }

  if (room.questionIndex + 1 < room.questions.length) {
    startQuestionPhase(room, room.questionIndex + 1);
  } else {
    room.phase = 'ended';
    room.timeRemaining = 0;
    room.autoAdvanceCountdown = 0;
    room.confettiCounter += 1;
  }
}

function scoreAndReveal(room: ServerRoom): void {
  const q = getCurrentQuestion(room);
  if (!q || room.phase === 'reveal') return;

  if (room.gameFormat === 'jeopardy') {
    room.completedQuestionIds.add(q.id);
  }

  if (q.mode === 'trivia') {
    for (const p of room.players.values()) {
      if (q.correctIndex !== null && p.currentChoice === q.correctIndex) {
        const streakBonus = Math.min(3, p.streak) * 50;
        const speedBonus = Math.round((room.timeRemaining / Math.max(1, q.timeLimitSec)) * 50);
        const earned = q.points + streakBonus + speedBonus;
        p.score += earned;
        p.roundPoints = earned;
        p.streak += 1;
      } else {
        p.roundPoints = 0;
        p.streak = 0;
      }
    }
  }

  room.phase = 'reveal';
  room.timeRemaining = 0;
  room.timerPaused = false;
  room.autoAdvanceCountdown = room.autoAdvance ? room.autoAdvanceDelaySec : 0;
}

function checkAllLockedIn(room: ServerRoom): void {
  if (!room.autoReveal) return;
  const q = getCurrentQuestion(room);
  if (!q) return;

  const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
  if (connectedPlayers.length === 0) return;

  if (room.phase === 'question' && q.mode === 'trivia') {
    const allPicked = connectedPlayers.every((p) => p.currentChoice !== null);
    if (allPicked) {
      scoreAndReveal(room);
    }
  }
}

// Global 1-second server tick for active rooms
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.clients.size === 0 && now - room.lastActivityAt > 2 * 60 * 60 * 1000) {
      rooms.delete(code);
      continue;
    }

    if (
      (room.phase === 'question' || room.phase === 'voting') &&
      !room.timerPaused &&
      room.timeRemaining > 0
    ) {
      room.timeRemaining -= 1;
      if (room.timeRemaining <= 0) {
        const q = getCurrentQuestion(room);
        if (q?.mode === 'buzzer') {
          room.completedQuestionIds.add(q.id);
          room.phase = 'reveal';
          room.autoAdvanceCountdown = room.autoAdvance ? room.autoAdvanceDelaySec : 0;
        } else {
          scoreAndReveal(room);
        }
      }
      broadcastRoom(room);
    } else if (
      (room.phase === 'reveal' || room.phase === 'leaderboard') &&
      room.autoAdvance &&
      !room.timerPaused &&
      room.autoAdvanceCountdown > 0
    ) {
      room.autoAdvanceCountdown -= 1;
      if (room.autoAdvanceCountdown <= 0) {
        advanceToNextQuestionOrEnd(room);
      }
      broadcastRoom(room);
    }
  }
}, 1000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'public', 'uploads')));

  app.post('/api/rooms', (req, res) => {
    const body = req.body || {};
    const room = createRoom({
      showTitle: typeof body.showTitle === 'string' ? body.showTitle.trim() : undefined,
      packTitle: typeof body.packTitle === 'string' ? body.packTitle.trim() : undefined,
      gameFormat: body.gameFormat,
      questions: Array.isArray(body.questions) ? body.questions : undefined,
      theme: body.theme,
      layout: body.layout,
      answerArrangement: body.answerArrangement,
      autoAdvance: body.autoAdvance,
      autoAdvanceDelaySec: body.autoAdvanceDelaySec,
      autoReveal: body.autoReveal,
      stageKey: typeof body.stageKey === 'string' ? body.stageKey : undefined,
    });
    res.json({
      roomCode: room.roomCode,
      hostKey: room.hostKey,
      state: buildHostState(room),
    });
  });

  // Reuse existing room code when switching to another game!
  app.post('/api/rooms/:code/load-game', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    const body = req.body || {};
    if (body.hostKey !== room.hostKey) {
      return res.status(403).json({ error: 'Invalid host credentials' });
    }
    applyGameToRoom(room, {
      showTitle: typeof body.showTitle === 'string' ? body.showTitle.trim() : undefined,
      packTitle: typeof body.packTitle === 'string' ? body.packTitle.trim() : undefined,
      gameFormat: body.gameFormat,
      questions: Array.isArray(body.questions) ? body.questions : undefined,
      theme: body.theme,
      layout: body.layout,
      answerArrangement: body.answerArrangement,
      autoAdvance: body.autoAdvance,
      autoAdvanceDelaySec: body.autoAdvanceDelaySec,
      autoReveal: body.autoReveal,
    });
    const reqStageKey = normalizeStageKey(body.stageKey);
    if (reqStageKey) {
      bindStageKeyToRoom(reqStageKey, room);
    }
    broadcastRoom(room);
    res.json({
      roomCode: room.roomCode,
      hostKey: room.hostKey,
      state: buildHostState(room),
    });
  });

  // Generate a brand-new room code on demand (disconnects old code)
  app.post('/api/rooms/:code/new-code', (req, res) => {
    const oldCode = String(req.params.code || '').toUpperCase().trim();
    const oldRoom = rooms.get(oldCode);
    if (!oldRoom) {
      return res.status(404).json({ error: 'Room not found' });
    }
    const body = req.body || {};
    if (body.hostKey !== oldRoom.hostKey) {
      return res.status(403).json({ error: 'Invalid host credentials' });
    }

    const effectiveStageKey = normalizeStageKey(body.stageKey) || oldRoom.stageKey;
    const newRoom = createRoom({
      showTitle: oldRoom.showTitle,
      packTitle: oldRoom.packTitle,
      gameFormat: oldRoom.gameFormat,
      questions: oldRoom.questions,
      theme: oldRoom.theme,
      layout: oldRoom.layout,
      answerArrangement: oldRoom.answerArrangement,
      autoAdvance: oldRoom.autoAdvance,
      autoAdvanceDelaySec: oldRoom.autoAdvanceDelaySec,
      autoReveal: oldRoom.autoReveal,
      stageKey: effectiveStageKey,
    });

    // Migrate permanent OBS Stage clients seamlessly; close legacy room-code-only clients
    for (const c of Array.from(oldRoom.clients)) {
      if (c.role === 'stage' && c.stageKey && c.stageKey === effectiveStageKey) {
        oldRoom.clients.delete(c);
        c.roomCode = newRoom.roomCode;
        newRoom.clients.add(c);
        if (c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(JSON.stringify({ type: 'joined', role: 'stage', roomCode: newRoom.roomCode }));
          c.ws.send(JSON.stringify({ type: 'state', state: buildPublicState(newRoom) }));
        }
      } else if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(JSON.stringify({ type: 'error', message: 'Host rotated to a new room code.' }));
        c.ws.close();
      }
    }
    rooms.delete(oldCode);

    res.json({
      roomCode: newRoom.roomCode,
      hostKey: newRoom.hostKey,
      state: buildHostState(newRoom),
    });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    res.json({
      roomCode: room.roomCode,
      showTitle: room.showTitle,
      phase: room.phase,
      playerCount: room.players.size,
      maxPlayers: MAX_PLAYERS,
      allowLateJoin: room.allowLateJoin,
    });
  });

  app.get('/api/presets', (_req, res) => {
    const customGameIds = new Set(studioStore.customGames.map((g) => g.id));
    const mergedGames = [
      ...BUILTIN_GAMES.filter((g) => !customGameIds.has(g.id)),
      ...studioStore.customGames,
    ];
    res.json({
      games: mergedGames,
      themes: [...BUILTIN_THEMES, ...studioStore.customThemes],
      layouts: [...BUILTIN_LAYOUTS, ...studioStore.customLayouts],
      packs: [...BUILTIN_PACKS, ...studioStore.customPacks],
    });
  });

  app.post('/api/presets/games', (req, res) => {
    const game = req.body as SavedGame;
    if (!game || typeof game.title !== 'string' || !game.title.trim()) {
      return res.status(400).json({ error: 'Game title is required' });
    }
    const clean: SavedGame = {
      id:
        typeof game.id === 'string' && game.id
          ? game.id
          : `game-${crypto.randomBytes(4).toString('hex')}`,
      title: game.title.trim().slice(0, 60),
      subtitle: typeof game.subtitle === 'string' ? game.subtitle.slice(0, 120) : '',
      isBuiltIn: typeof game.isBuiltIn === 'boolean' ? game.isBuiltIn : true,
      gameFormat: game.gameFormat === 'jeopardy' ? 'jeopardy' : 'standard',
      thumbnailUrl:
        typeof game.thumbnailUrl === 'string' &&
        (game.thumbnailUrl.startsWith('/') ||
          game.thumbnailUrl.startsWith('data:image/') ||
          game.thumbnailUrl.startsWith('http://') ||
          game.thumbnailUrl.startsWith('https://'))
          ? game.thumbnailUrl
          : undefined,
      questions: Array.isArray(game.questions) ? game.questions.slice(0, 100) : [],
      themeId: typeof game.themeId === 'string' ? game.themeId : BUILTIN_THEMES[0].id,
      layoutId: typeof game.layoutId === 'string' ? game.layoutId : BUILTIN_LAYOUTS[0].id,
      answerArrangement:
        game.answerArrangement === 'vertical' || game.answerArrangement === 'horizontal'
          ? game.answerArrangement
          : 'grid',
      autoAdvance: Boolean(game.autoAdvance),
      autoAdvanceDelaySec:
        typeof game.autoAdvanceDelaySec === 'number'
          ? Math.max(2, Math.min(30, Math.round(game.autoAdvanceDelaySec)))
          : 6,
      autoReveal: Boolean(game.autoReveal),
    };
    const existingIdx = studioStore.customGames.findIndex((g) => g.id === clean.id);
    if (existingIdx >= 0) {
      studioStore.customGames[existingIdx] = clean;
    } else {
      studioStore.customGames.push(clean);
    }
    saveStore(studioStore);
    res.json({ game: clean });
  });

  app.post('/api/upload-image', (req, res) => {
    try {
      const { data, filename } = req.body || {};
      if (typeof data !== 'string' || !data.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Valid image data URL is required' });
      }
      const match = data.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ error: 'Invalid base64 image data' });
      }
      const rawExt = match[1].toLowerCase();
      const ext = rawExt === 'jpeg' ? 'jpg' : rawExt === 'svg+xml' ? 'svg' : rawExt;
      const buffer = Buffer.from(match[2], 'base64');
      const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const safeName = (filename || 'cover').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
      const outputFilename = `${safeName}_${Date.now()}.${ext}`;
      const filePath = path.join(uploadsDir, outputFilename);
      fs.writeFileSync(filePath, buffer);
      return res.json({ url: `/uploads/${outputFilename}` });
    } catch (err: any) {
      console.error('Failed to upload image:', err);
      return res.status(500).json({ error: err?.message || 'Failed to save image' });
    }
  });

  app.delete('/api/presets/games/:id', (_req, res) => {
    return res.status(403).json({ error: 'Deleting games is not permitted' });
  });

  app.post('/api/presets/themes', (req, res) => {
    const theme = req.body as ShowTheme;
    if (!theme || typeof theme.name !== 'string' || !theme.name.trim()) {
      return res.status(400).json({ error: 'Theme name is required' });
    }
    const clean: ShowTheme = {
      ...theme,
      id:
        typeof theme.id === 'string' && theme.id && !theme.isBuiltIn
          ? theme.id
          : `theme-${crypto.randomBytes(4).toString('hex')}`,
      name: theme.name.trim().slice(0, 48),
      isBuiltIn: false,
    };
    const existingIdx = studioStore.customThemes.findIndex((t) => t.id === clean.id);
    if (existingIdx >= 0) {
      studioStore.customThemes[existingIdx] = clean;
    } else {
      studioStore.customThemes.push(clean);
    }
    saveStore(studioStore);
    res.json({ theme: clean });
  });

  app.delete('/api/presets/themes/:id', (req, res) => {
    const id = String(req.params.id || '');
    studioStore.customThemes = studioStore.customThemes.filter((t) => t.id !== id);
    saveStore(studioStore);
    res.json({ ok: true });
  });

  app.post('/api/presets/layouts', (req, res) => {
    const layout = req.body as StageLayoutPreset;
    if (!layout || typeof layout.name !== 'string' || !layout.name.trim() || !layout.widgets) {
      return res.status(400).json({ error: 'Layout name and widgets are required' });
    }
    const clean: StageLayoutPreset = {
      id:
        typeof layout.id === 'string' && layout.id && !layout.isBuiltIn
          ? layout.id
          : `layout-${crypto.randomBytes(4).toString('hex')}`,
      name: layout.name.trim().slice(0, 48),
      isBuiltIn: false,
      widgets: layout.widgets,
    };
    const existingIdx = studioStore.customLayouts.findIndex((l) => l.id === clean.id);
    if (existingIdx >= 0) {
      studioStore.customLayouts[existingIdx] = clean;
    } else {
      studioStore.customLayouts.push(clean);
    }
    saveStore(studioStore);
    res.json({ layout: clean });
  });

  app.delete('/api/presets/layouts/:id', (req, res) => {
    const id = String(req.params.id || '');
    studioStore.customLayouts = studioStore.customLayouts.filter((l) => l.id !== id);
    saveStore(studioStore);
    res.json({ ok: true });
  });

  app.post('/api/presets/packs', (req, res) => {
    const pack = req.body as GamePack;
    if (
      !pack ||
      typeof pack.title !== 'string' ||
      !pack.title.trim() ||
      !Array.isArray(pack.questions)
    ) {
      return res.status(400).json({ error: 'Pack title and questions are required' });
    }
    const clean: GamePack = {
      id:
        typeof pack.id === 'string' && pack.id && pack.source !== 'builtin'
          ? pack.id
          : `pack-${crypto.randomBytes(4).toString('hex')}`,
      title: pack.title.trim().slice(0, 64),
      subtitle: typeof pack.subtitle === 'string' ? pack.subtitle.slice(0, 120) : 'Custom pack',
      source: pack.source === 'sheets' ? 'sheets' : 'custom',
      sheetTitle: typeof pack.sheetTitle === 'string' ? pack.sheetTitle.slice(0, 64) : undefined,
      questions: pack.questions.slice(0, 100),
    };
    const existingIdx = studioStore.customPacks.findIndex((p) => p.id === clean.id);
    if (existingIdx >= 0) {
      studioStore.customPacks[existingIdx] = clean;
    } else {
      studioStore.customPacks.push(clean);
    }
    saveStore(studioStore);
    res.json({ pack: clean });
  });

  app.delete('/api/presets/packs/:id', (req, res) => {
    const id = String(req.params.id || '');
    studioStore.customPacks = studioStore.customPacks.filter((p) => p.id !== id);
    saveStore(studioStore);
    res.json({ ok: true });
  });

  app.post('/api/sheets/public', async (req, res) => {
    const rawId = String(req.body?.spreadsheetId || '').trim();
    if (!/^[a-zA-Z0-9-_]{20,120}$/.test(rawId)) {
      return res.status(400).json({ error: 'Invalid Google Spreadsheet ID.' });
    }
    const rawGid = req.body?.gid !== undefined ? String(req.body.gid).trim() : '';
    const gid = /^\d{1,20}$/.test(rawGid) ? rawGid : null;
    const sheetTitle =
      typeof req.body?.sheetTitle === 'string' && req.body.sheetTitle.trim()
        ? req.body.sheetTitle.trim().slice(0, 100)
        : null;

    const params = new URLSearchParams({ tqx: 'out:csv' });
    if (sheetTitle) {
      params.set('sheet', sheetTitle);
    } else if (gid) {
      params.set('gid', gid);
    }

    const csvUrl = `https://docs.google.com/spreadsheets/d/${rawId}/gviz/tq?${params.toString()}`;
    const exportUrl = `https://docs.google.com/spreadsheets/d/${rawId}/export?format=csv${
      gid ? `&gid=${gid}` : ''
    }`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let csvResp = await fetch(csvUrl, { signal: controller.signal, redirect: 'follow' });
      clearTimeout(timeout);

      let csvText = await csvResp.text();
      const redirectedToLogin =
        csvResp.url.includes('accounts.google.com') ||
        csvText.trimStart().toLowerCase().startsWith('<!doctype') ||
        csvText.trimStart().toLowerCase().startsWith('<html');

      if ((!csvResp.ok || redirectedToLogin) && !sheetTitle) {
        const ctrl2 = new AbortController();
        const t2 = setTimeout(() => ctrl2.abort(), 8000);
        csvResp = await fetch(exportUrl, { signal: ctrl2.signal, redirect: 'follow' });
        clearTimeout(t2);
        csvText = await csvResp.text();
      }

      const stillBlocked =
        !csvResp.ok ||
        csvResp.url.includes('accounts.google.com') ||
        csvText.trimStart().toLowerCase().startsWith('<!doctype') ||
        csvText.trimStart().toLowerCase().startsWith('<html');

      if (stillBlocked) {
        return res.status(403).json({
          requiresAuth: true,
          error:
            'This Google Sheet is private. Set Share → "Anyone with the link" (Viewer) to import without signing in, or sign in with Google.',
        });
      }

      let title = 'Google Sheet';
      const tabs: Array<{ gid: string; title: string }> = [];
      try {
        const metaCtrl = new AbortController();
        const metaTimer = setTimeout(() => metaCtrl.abort(), 4000);
        const htmlResp = await fetch(
          `https://docs.google.com/spreadsheets/d/${rawId}/htmlview`,
          { signal: metaCtrl.signal, redirect: 'follow' }
        );
        clearTimeout(metaTimer);
        if (htmlResp.ok && !htmlResp.url.includes('accounts.google.com')) {
          const html = await htmlResp.text();
          const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
          if (titleMatch?.[1]) {
            title = titleMatch[1].replace(/\s*-\s*Google Sheets\s*$/i, '').trim() || title;
          }
          const tabRegex = /items\.push\(\{name:\s*"([^"]+)",\s*pageUrl:\s*"[^"]*gid=(\d+)"/g;
          let m: RegExpExecArray | null;
          while ((m = tabRegex.exec(html)) !== null) {
            if (!tabs.some((t) => t.gid === m![2])) {
              tabs.push({ title: m[1], gid: m[2] });
            }
          }
        }
      } catch {
        // Metadata enhancement is best-effort only
      }

      return res.json({
        spreadsheetId: rawId,
        title,
        csv: csvText,
        tabs,
        activeGid: gid || tabs[0]?.gid || null,
      });
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Failed to reach Google Sheets.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let clientMeta: ClientSocket | null = null;

    ws.on('message', (rawData) => {
      let msg: any;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'join') {
        const role = msg.role as 'host' | 'stage' | 'player';
        const stageKey = normalizeStageKey(msg.stageKey);
        let roomCode = String(msg.roomCode || '').toUpperCase().trim();

        if (role === 'stage' && stageKey && !roomCode) {
          const mappedCode = stageChannels.get(stageKey);
          const mappedRoom = mappedCode ? rooms.get(mappedCode) : undefined;
          if (mappedRoom) {
            clientMeta = { ws, role: 'stage', roomCode: mappedRoom.roomCode, stageKey };
            mappedRoom.clients.add(clientMeta);
            ws.send(JSON.stringify({ type: 'joined', role: 'stage', roomCode: mappedRoom.roomCode }));
            ws.send(JSON.stringify({ type: 'state', state: buildPublicState(mappedRoom) }));
            return;
          }
          // Standby mode for OBS before Host launches a room
          clientMeta = { ws, role: 'stage', roomCode: '', stageKey };
          if (!waitingStageClients.has(stageKey)) {
            waitingStageClients.set(stageKey, new Set());
          }
          waitingStageClients.get(stageKey)!.add(clientMeta);
          ws.send(JSON.stringify({ type: 'stage_waiting', stageKey }));
          return;
        }

        const room = rooms.get(roomCode);

        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: `Room "${roomCode}" not found.` }));
          return;
        }

        if (role === 'host') {
          if (msg.hostKey !== room.hostKey) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid host credentials for this room.' }));
            return;
          }
          clientMeta = { ws, role: 'host', roomCode };
          room.clients.add(clientMeta);
          ws.send(JSON.stringify({ type: 'joined', role: 'host', roomCode }));
          ws.send(JSON.stringify({ type: 'state', state: buildHostState(room) }));
          return;
        }

        if (role === 'stage') {
          clientMeta = { ws, role: 'stage', roomCode, stageKey };
          room.clients.add(clientMeta);
          ws.send(JSON.stringify({ type: 'joined', role: 'stage', roomCode }));
          ws.send(JSON.stringify({ type: 'state', state: buildPublicState(room) }));
          return;
        }

        if (role === 'player') {
          const requestedToken = typeof msg.playerToken === 'string' ? msg.playerToken : '';
          let player: InternalPlayer | undefined;

          if (requestedToken) {
            for (const p of room.players.values()) {
              if (p.token === requestedToken) {
                player = p;
                break;
              }
            }
          }

          if (!player) {
            if (!room.allowLateJoin && room.phase !== 'lobby') {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  message: 'This show has locked late joins while in progress.',
                })
              );
              return;
            }
            if (room.players.size >= MAX_PLAYERS) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  message: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).`,
                })
              );
              return;
            }
            const cleanName = String(msg.name || 'Player').trim().slice(0, 18);
            if (!cleanName) {
              ws.send(JSON.stringify({ type: 'error', message: 'Please enter a display name.' }));
              return;
            }

            const idx = room.players.size;
            const avatar =
              typeof msg.avatar === 'string' && msg.avatar.trim()
                ? msg.avatar.trim().slice(0, 4)
                : PLAYER_AVATARS[idx % PLAYER_AVATARS.length];
            const color =
              typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)
                ? msg.color
                : PLAYER_COLORS[idx % PLAYER_COLORS.length];

            const playerId = `p-${crypto.randomBytes(5).toString('hex')}`;
            const token = crypto.randomBytes(12).toString('hex');
            player = {
              id: playerId,
              token,
              name: cleanName,
              avatar,
              color,
              score: 0,
              streak: 0,
              connected: true,
              joinedAt: Date.now(),
              currentChoice: null,
              currentText: null,
              votedForId: null,
              roundPoints: 0,
              buzzedAt: null,
            };
            room.players.set(playerId, player);
          } else {
            player.connected = true;
            if (typeof msg.name === 'string' && msg.name.trim()) {
              player.name = msg.name.trim().slice(0, 18);
            }
            if (typeof msg.avatar === 'string' && msg.avatar.trim()) {
              player.avatar = msg.avatar.trim().slice(0, 4);
            }
            if (typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)) {
              player.color = msg.color;
            }
          }

          clientMeta = { ws, role: 'player', roomCode, playerId: player.id };
          room.clients.add(clientMeta);
          ws.send(
            JSON.stringify({
              type: 'joined',
              role: 'player',
              roomCode,
              playerId: player.id,
              playerToken: player.token,
            })
          );
          broadcastRoom(room);
        }
        return;
      }

      if (!clientMeta) return;
      const room = rooms.get(clientMeta.roomCode);
      if (!room) return;

      if (clientMeta.role === 'player' && clientMeta.playerId) {
        const player = room.players.get(clientMeta.playerId);
        if (!player) return;

        if (msg.type === 'player:leave') {
          room.players.delete(player.id);
          room.clients.delete(clientMeta);
          if (room.buzzWinnerId === player.id) {
            room.buzzWinnerId = room.buzzQueueIds[0] || null;
          }
          checkAllLockedIn(room);
          broadcastRoom(room);
          return;
        }

        const q = getCurrentQuestion(room);
        if (!q) return;

        if (msg.type === 'player:answer_choice' && room.phase === 'question') {
          const choiceIdx = Number(msg.choiceIndex);
          if (
            q.mode === 'trivia' &&
            Number.isInteger(choiceIdx) &&
            choiceIdx >= 0 &&
            choiceIdx < q.choices.length
          ) {
            player.currentChoice = choiceIdx;
            checkAllLockedIn(room);
            broadcastRoom(room);
          }
          return;
        }

        if (msg.type === 'player:buzz' && room.phase === 'question' && q.mode === 'buzzer') {
          if (!room.buzzQueueIds.includes(player.id)) {
            player.buzzedAt = Date.now();
            room.buzzQueueIds.push(player.id);
            if (!room.buzzWinnerId) {
              room.buzzWinnerId = player.id;
              room.timerPaused = true;
            }
            broadcastRoom(room);
          }
          return;
        }
        return;
      }

      if (clientMeta.role === 'host') {
        if (msg.type === 'host:update_meta') {
          if (typeof msg.showTitle === 'string' && msg.showTitle.trim()) {
            room.showTitle = msg.showTitle.trim().slice(0, 60);
          }
          if (typeof msg.allowLateJoin === 'boolean') {
            room.allowLateJoin = msg.allowLateJoin;
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:set_options') {
          if (msg.gameFormat === 'jeopardy' || msg.gameFormat === 'standard') {
            room.gameFormat = msg.gameFormat;
          }
          if (
            msg.answerArrangement === 'vertical' ||
            msg.answerArrangement === 'horizontal' ||
            msg.answerArrangement === 'grid'
          ) {
            room.answerArrangement = msg.answerArrangement;
          }
          if (typeof msg.autoAdvance === 'boolean') {
            room.autoAdvance = msg.autoAdvance;
            if (room.autoAdvance && (room.phase === 'reveal' || room.phase === 'leaderboard')) {
              room.autoAdvanceCountdown = room.autoAdvanceDelaySec;
            } else if (!room.autoAdvance) {
              room.autoAdvanceCountdown = 0;
            }
          }
          if (typeof msg.autoAdvanceDelaySec === 'number') {
            room.autoAdvanceDelaySec = Math.max(2, Math.min(30, Math.round(msg.autoAdvanceDelaySec)));
          }
          if (typeof msg.autoReveal === 'boolean') {
            room.autoReveal = msg.autoReveal;
            if (room.autoReveal) {
              checkAllLockedIn(room);
            }
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:set_theme' && msg.theme) {
          room.theme = msg.theme;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:set_layout' && msg.layout) {
          room.layout = msg.layout;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:load_pack' && Array.isArray(msg.questions)) {
          room.questions = msg.questions.slice(0, 100);
          room.packTitle =
            typeof msg.packTitle === 'string' && msg.packTitle.trim()
              ? msg.packTitle.trim().slice(0, 64)
              : 'Custom Show Pack';
          if (room.questionIndex >= room.questions.length) {
            room.questionIndex = 0;
          }
          if (msg.resetToLobby) {
            room.phase = 'lobby';
            room.timeRemaining = 0;
            room.completedQuestionIds.clear();
            resetRoundSubmissions(room);
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:start_game') {
          if (room.gameFormat === 'jeopardy') {
            resetRoundSubmissions(room);
            room.completedQuestionIds.clear();
            room.phase = 'board';
            room.timeRemaining = 0;
          } else {
            startQuestionPhase(room, 0);
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:return_to_board') {
          const q = getCurrentQuestion(room);
          if (q && (room.phase === 'question' || room.phase === 'reveal')) {
            room.completedQuestionIds.add(q.id);
          }
          resetRoundSubmissions(room);
          room.phase = 'board';
          room.timeRemaining = 0;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:pick_clue') {
          if (room.phase === 'lobby' || room.phase === 'ended') return;
          const idx = room.questions.findIndex((item) => item.id === msg.questionId);
          if (idx >= 0) {
            startQuestionPhase(room, idx);
            broadcastRoom(room);
          }
          return;
        }

        if (msg.type === 'host:jump_question') {
          const idx = Number(msg.index);
          if (Number.isInteger(idx)) {
            startQuestionPhase(room, idx);
            broadcastRoom(room);
          }
          return;
        }

        if (msg.type === 'host:toggle_pause') {
          room.timerPaused = !room.timerPaused;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:add_time') {
          const delta = Number(msg.seconds) || 10;
          room.timeRemaining = Math.max(0, Math.min(300, room.timeRemaining + delta));
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:reveal') {
          scoreAndReveal(room);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:show_leaderboard') {
          room.phase = 'leaderboard';
          room.timeRemaining = 0;
          room.autoAdvanceCountdown = room.autoAdvance ? room.autoAdvanceDelaySec : 0;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:next_question') {
          advanceToNextQuestionOrEnd(room);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:end_show') {
          room.phase = 'ended';
          room.timeRemaining = 0;
          room.autoAdvanceCountdown = 0;
          room.confettiCounter += 1;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:reset_lobby') {
          room.phase = 'lobby';
          room.questionIndex = 0;
          room.completedQuestionIds.clear();
          room.timeRemaining = 0;
          resetRoundSubmissions(room);
          for (const p of room.players.values()) {
            p.score = 0;
            p.streak = 0;
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:trigger_confetti') {
          room.confettiCounter += 1;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:judge_buzzer') {
          const q = getCurrentQuestion(room);
          if (!q || !room.buzzWinnerId) return;
          const winner = room.players.get(room.buzzWinnerId);
          if (!winner) return;

          if (msg.correct === true) {
            winner.score += q.points;
            winner.roundPoints = q.points;
            winner.streak += 1;
            room.completedQuestionIds.add(q.id);
            room.phase = 'reveal';
            room.confettiCounter += 1;
            room.autoAdvanceCountdown = room.autoAdvance ? room.autoAdvanceDelaySec : 0;
          } else {
            winner.streak = 0;
            winner.roundPoints = -Math.round(q.points / 2);
            winner.score -= Math.round(q.points / 2);
            room.buzzQueueIds = room.buzzQueueIds.filter((id) => id !== winner.id);
            room.buzzWinnerId = room.buzzQueueIds[0] || null;
            if (!room.buzzWinnerId) {
              room.timerPaused = false;
            }
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:clear_buzz') {
          room.buzzWinnerId = null;
          room.buzzQueueIds = [];
          for (const p of room.players.values()) {
            p.buzzedAt = null;
          }
          room.timerPaused = false;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:adjust_score') {
          const player = room.players.get(String(msg.playerId || ''));
          const delta = Number(msg.delta) || 0;
          if (player && Number.isFinite(delta)) {
            player.score += Math.round(delta);
            broadcastRoom(room);
          }
          return;
        }

        if (msg.type === 'host:kick_player') {
          const playerId = String(msg.playerId || '');
          room.players.delete(playerId);
          for (const c of room.clients) {
            if (c.role === 'player' && c.playerId === playerId && c.ws.readyState === WebSocket.OPEN) {
              c.ws.send(JSON.stringify({ type: 'kicked', message: 'You were removed by the Host.' }));
            }
          }
          checkAllLockedIn(room);
          broadcastRoom(room);
          return;
        }
      }
    });

    ws.on('close', () => {
      if (!clientMeta) return;
      if (clientMeta.stageKey) {
        const waiters = waitingStageClients.get(clientMeta.stageKey);
        if (waiters) {
          waiters.delete(clientMeta);
          if (waiters.size === 0) waitingStageClients.delete(clientMeta.stageKey);
        }
      }
      if (!clientMeta.roomCode) return;
      const room = rooms.get(clientMeta.roomCode);
      if (!room) return;
      room.clients.delete(clientMeta);
      if (clientMeta.role === 'player' && clientMeta.playerId) {
        // Closing the player screen tab is equivalent to clicking "Leave Game"
        const leavingPlayerId = clientMeta.playerId;
        const hasOtherClient = Array.from(room.clients).some(
          (c) => c.role === 'player' && c.playerId === leavingPlayerId
        );
        if (!hasOtherClient) {
          room.players.delete(leavingPlayerId);
          if (room.buzzWinnerId === leavingPlayerId) {
            room.buzzWinnerId = room.buzzQueueIds[0] || null;
          }
          checkAllLockedIn(room);
          broadcastRoom(room);
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Gameshow Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
