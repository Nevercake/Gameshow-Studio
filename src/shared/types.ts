export type GameMode = 'trivia' | 'buzzer';

export type GameFormat = 'standard' | 'jeopardy';

export type GamePhase =
  | 'lobby'
  | 'board'
  | 'question'
  | 'voting'
  | 'reveal'
  | 'leaderboard'
  | 'ended';

export type AnswerArrangement = 'vertical' | 'horizontal' | 'grid';

export type StageWidgetId =
  | 'header'
  | 'question'
  | 'answers'
  | 'timer'
  | 'players'
  | 'leaderboard';

export interface StageWidgetConfig {
  id: StageWidgetId;
  label: string;
  x: number;
  y: number;
  width: number;
  scale: number;
  visible: boolean;
  zIndex: number;
  align: 'left' | 'center' | 'right';
}

export interface StageLayoutPreset {
  id: string;
  name: string;
  isBuiltIn?: boolean;
  widgets: Record<StageWidgetId, StageWidgetConfig>;
}

export interface ShowTheme {
  id: string;
  name: string;
  isBuiltIn?: boolean;
  stageBg: string;
  stageBgSecondary: string;
  surfaceBg: string;
  surfaceBorder: string;
  textPrimary: string;
  textMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  choiceColors: [string, string, string, string];
  borderRadius: 'sharp' | 'rounded' | 'arcade';
  fontStyle: 'broadcast' | 'editorial' | 'arcade';
}

export interface QuestionItem {
  id: string;
  mode: GameMode;
  category: string;
  prompt: string;
  choices: string[];
  correctIndex: number | null;
  points: number;
  timeLimitSec: number;
  hostNote?: string;
}

export interface GamePack {
  id: string;
  title: string;
  subtitle: string;
  source: 'builtin' | 'sheets' | 'custom';
  sheetTitle?: string;
  questions: QuestionItem[];
}

export interface SavedGame {
  id: string;
  title: string;
  subtitle: string;
  isBuiltIn?: boolean;
  gameFormat?: GameFormat;
  thumbnailUrl?: string;
  questions: QuestionItem[];
  themeId: string;
  layoutId: string;
  answerArrangement: AnswerArrangement;
  autoAdvance: boolean;
  autoAdvanceDelaySec: number;
  autoReveal?: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  streak: number;
  connected: boolean;
  joinedAt: number;
  hasAnswered: boolean;
  didAnswerRound: boolean;
  roundPoints: number;
  buzzedAt: number | null;
}

export interface HostPlayerView extends PlayerState {
  currentChoice: number | null;
  currentText: string | null;
  votedForId: string | null;
}

export interface ChoiceVoter {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export interface JeopardyTileSummary {
  id: string;
  category: string;
  points: number;
  completed: boolean;
}

export interface PublicQuestionView {
  id: string;
  mode: GameMode;
  category: string;
  prompt: string;
  choices: string[];
  points: number;
  timeLimitSec: number;
  correctIndex: number | null;
  revealedAnswerText: string | null;
  choiceCounts: number[];
  choiceVoters: ChoiceVoter[][];
}

export interface PublicRoomState {
  roomCode: string;
  showTitle: string;
  gameFormat: GameFormat;
  phase: GamePhase;
  questionIndex: number;
  totalQuestions: number;
  currentQuestion: PublicQuestionView | null;
  jeopardyBoard: JeopardyTileSummary[];
  completedQuestionIds: string[];
  timeRemaining: number;
  timerPaused: boolean;
  allowLateJoin: boolean;
  maxPlayers: number;
  players: PlayerState[];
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
}

export interface HostRoomState extends PublicRoomState {
  hostPlayers: HostPlayerView[];
  secretCorrectIndex: number | null;
  secretHostNote: string;
  allQuestions: QuestionItem[];
  packTitle: string;
}

export const GAME_THUMBNAILS = {
  jeopardy: '/uploads/jeopardy_default.jpg',
  trivia: '/uploads/trivia_default.jpg',
} as const;

export const PLAYER_AVATARS = [
  '🎙️',
  '🦊',
  '⚡',
  '👑',
  '🎭',
  '🚀',
  '🐉',
  '🎲',
  '🌟',
  '🎸',
  '🦉',
  '🔥',
];

export const PLAYER_COLORS = [
  '#38BDF8',
  '#4ADE80',
  '#FACC15',
  '#C084FC',
  '#FB7185',
  '#F97316',
  '#2DD4BF',
  '#60A5FA',
  '#F59E0B',
  '#EC4899',
  '#F87171',
  '#A78BFA',
];

export const BUILTIN_THEMES: ShowTheme[] = [
  {
    id: 'maroon-jeopardy',
    name: 'Maroon & Gold Board',
    isBuiltIn: true,
    stageBg: '#2C2006',
    stageBgSecondary: '#171002',
    surfaceBg: '#4D0F18',
    surfaceBorder: '#8D6E25',
    textPrimary: '#FFFFFF',
    textMuted: '#E7D5A3',
    accentPrimary: '#FACC15',
    accentSecondary: '#38BDF8',
    choiceColors: ['#7F1D1D', '#1E3A8A', '#92400E', '#065F46'],
    borderRadius: 'sharp',
    fontStyle: 'broadcast',
  },
  {
    id: 'midnight-broadcast',
    name: 'Midnight Broadcast',
    isBuiltIn: true,
    stageBg: '#090D16',
    stageBgSecondary: '#171E31',
    surfaceBg: '#131A29',
    surfaceBorder: '#2A354D',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    accentPrimary: '#F59E0B',
    accentSecondary: '#38BDF8',
    choiceColors: ['#E11D48', '#2563EB', '#D97706', '#059669'],
    borderRadius: 'rounded',
    fontStyle: 'broadcast',
  },
  {
    id: 'velvet-prime',
    name: 'Velvet Primetime',
    isBuiltIn: true,
    stageBg: '#160B1E',
    stageBgSecondary: '#2C1338',
    surfaceBg: '#21112B',
    surfaceBorder: '#47255B',
    textPrimary: '#FDF8FF',
    textMuted: '#C4B5FD',
    accentPrimary: '#FBBF24',
    accentSecondary: '#F472B6',
    choiceColors: ['#DB2777', '#7C3AED', '#EA580C', '#0D9488'],
    borderRadius: 'arcade',
    fontStyle: 'broadcast',
  },
  {
    id: 'emerald-quiz',
    name: 'Emerald Quiz Desk',
    isBuiltIn: true,
    stageBg: '#061A14',
    stageBgSecondary: '#0E3327',
    surfaceBg: '#0C261E',
    surfaceBorder: '#1E4E3E',
    textPrimary: '#F0FDF9',
    textMuted: '#86EFAC',
    accentPrimary: '#FACC15',
    accentSecondary: '#34D399',
    choiceColors: ['#DC2626', '#0284C7', '#CA8A04', '#16A34A'],
    borderRadius: 'sharp',
    fontStyle: 'editorial',
  },
  {
    id: 'cobalt-arena',
    name: 'Cobalt Arcade',
    isBuiltIn: true,
    stageBg: '#071326',
    stageBgSecondary: '#0E294D',
    surfaceBg: '#0C1E38',
    surfaceBorder: '#1E3E6B',
    textPrimary: '#F0F9FF',
    textMuted: '#7DD3FC',
    accentPrimary: '#FF6B2C',
    accentSecondary: '#22D3EE',
    choiceColors: ['#EF4444', '#3B82F6', '#F59E0B', '#10B981'],
    borderRadius: 'arcade',
    fontStyle: 'arcade',
  },
  {
    id: 'studio-daylight',
    name: 'Studio Daylight',
    isBuiltIn: true,
    stageBg: '#F4F1EA',
    stageBgSecondary: '#E5DFD3',
    surfaceBg: '#FFFFFF',
    surfaceBorder: '#D6CFC2',
    textPrimary: '#18181B',
    textMuted: '#57534E',
    accentPrimary: '#DC2626',
    accentSecondary: '#0284C7',
    choiceColors: ['#DC2626', '#2563EB', '#D97706', '#059669'],
    borderRadius: 'rounded',
    fontStyle: 'editorial',
  },
];

export const DEFAULT_WIDGETS: Record<StageWidgetId, StageWidgetConfig> = {
  header: {
    id: 'header',
    label: 'Show Header & Category',
    x: 4,
    y: 4,
    width: 68,
    scale: 1,
    visible: true,
    zIndex: 20,
    align: 'left',
  },
  timer: {
    id: 'timer',
    label: 'Countdown Timer',
    x: 74,
    y: 4,
    width: 22,
    scale: 1,
    visible: true,
    zIndex: 25,
    align: 'right',
  },
  question: {
    id: 'question',
    label: 'Question / Prompt Card',
    x: 4,
    y: 17,
    width: 68,
    scale: 1,
    visible: true,
    zIndex: 20,
    align: 'left',
  },
  answers: {
    id: 'answers',
    label: 'Board / Answer Choices',
    x: 4,
    y: 42,
    width: 68,
    scale: 1,
    visible: true,
    zIndex: 20,
    align: 'left',
  },
  players: {
    id: 'players',
    label: 'Player Podiums / Roster',
    x: 74,
    y: 17,
    width: 22,
    scale: 1,
    visible: true,
    zIndex: 15,
    align: 'left',
  },
  leaderboard: {
    id: 'leaderboard',
    label: 'Leaderboard Standings',
    x: 16,
    y: 18,
    width: 68,
    scale: 1,
    visible: true,
    zIndex: 30,
    align: 'center',
  },
};

export const BUILTIN_LAYOUTS: StageLayoutPreset[] = [
  {
    id: 'jeopardy-board-stage',
    name: 'Jeopardy Board & Bottom Podiums',
    isBuiltIn: true,
    widgets: {
      ...structuredClone(DEFAULT_WIDGETS),
      header: { ...DEFAULT_WIDGETS.header, x: 7, y: 2, width: 64, visible: false },
      timer: { ...DEFAULT_WIDGETS.timer, x: 80, y: 2, width: 16, scale: 0.85, visible: true },
      question: { ...DEFAULT_WIDGETS.question, x: 8, y: 12, width: 84, align: 'center' },
      answers: { ...DEFAULT_WIDGETS.answers, x: 8, y: 5, width: 84, align: 'center' },
      players: { ...DEFAULT_WIDGETS.players, x: 6, y: 81, width: 88, align: 'center' },
      leaderboard: { ...DEFAULT_WIDGETS.leaderboard, x: 14, y: 14, width: 72 },
    },
  },
  {
    id: 'classic-broadcast',
    name: 'Classic Broadcast',
    isBuiltIn: true,
    widgets: structuredClone(DEFAULT_WIDGETS),
  },
  {
    id: 'streamer-cam-corner',
    name: 'Streamer Cam Reserve (Bottom-Right)',
    isBuiltIn: true,
    widgets: {
      ...structuredClone(DEFAULT_WIDGETS),
      header: { ...DEFAULT_WIDGETS.header, x: 4, y: 4, width: 68 },
      timer: { ...DEFAULT_WIDGETS.timer, x: 75, y: 4, width: 21 },
      question: { ...DEFAULT_WIDGETS.question, x: 4, y: 17, width: 68 },
      answers: { ...DEFAULT_WIDGETS.answers, x: 4, y: 42, width: 68 },
      players: { ...DEFAULT_WIDGETS.players, x: 75, y: 17, width: 21 },
      leaderboard: { ...DEFAULT_WIDGETS.leaderboard, x: 8, y: 18, width: 60 },
    },
  },
  {
    id: 'center-stage-focus',
    name: 'Center Stage (Wide Answers)',
    isBuiltIn: true,
    widgets: {
      ...structuredClone(DEFAULT_WIDGETS),
      header: { ...DEFAULT_WIDGETS.header, x: 6, y: 4, width: 68 },
      timer: { ...DEFAULT_WIDGETS.timer, x: 76, y: 4, width: 18 },
      question: { ...DEFAULT_WIDGETS.question, x: 6, y: 17, width: 88, align: 'center' },
      answers: { ...DEFAULT_WIDGETS.answers, x: 6, y: 41, width: 88, align: 'center' },
      players: { ...DEFAULT_WIDGETS.players, x: 6, y: 80, width: 88 },
      leaderboard: { ...DEFAULT_WIDGETS.leaderboard, x: 14, y: 18, width: 72 },
    },
  },
];

const JEOPARDY_CLUES: QuestionItem[] = [
  // Category 1: DIDN'T ASK
  { id: 'jep-1-200', mode: 'buzzer', category: "DIDN'T ASK", prompt: 'This popular 2020 space-mafia game turned "sus" into everyday stream slang.', choices: [], correctIndex: null, points: 200, timeLimitSec: 25, hostNote: 'What is Among Us?' },
  { id: 'jep-1-400', mode: 'buzzer', category: "DIDN'T ASK", prompt: 'This blue hedgehog starred in a 2020 movie that famously redesigned his teeth after fan backlash.', choices: [], correctIndex: null, points: 400, timeLimitSec: 25, hostNote: 'Who is Sonic the Hedgehog?' },
  { id: 'jep-1-600', mode: 'buzzer', category: "DIDN'T ASK", prompt: 'This IKEA stuffed shark became an unofficial mascot for streamers everywhere.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'What is Blåhaj?' },
  { id: 'jep-1-800', mode: 'buzzer', category: "DIDN'T ASK", prompt: 'In 2021, Twitch viewers spent 16 days watching a real-world storm drain in this city.', choices: [], correctIndex: null, points: 800, timeLimitSec: 30, hostNote: 'What is Newcastle (Drummond Central puddle)?' },
  { id: 'jep-1-1000', mode: 'buzzer', category: "DIDN'T ASK", prompt: 'This obscure 1995 CD-ROM trivia game hosted by Cookie Masterson inspired modern party games.', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is You Don\'t Know Jack?' },

  // Category 2: GAME PLAN
  { id: 'jep-2-200', mode: 'buzzer', category: 'GAME PLAN', prompt: 'In chess, this is the only piece that can jump over other pieces.', choices: [], correctIndex: null, points: 200, timeLimitSec: 20, hostNote: 'What is the Knight?' },
  { id: 'jep-2-400', mode: 'buzzer', category: 'GAME PLAN', prompt: 'This battle royale island location is notorious for hot-dropping in Fortnite Chapter 1.', choices: [], correctIndex: null, points: 400, timeLimitSec: 25, hostNote: 'What is Tilted Towers?' },
  { id: 'jep-2-600', mode: 'buzzer', category: 'GAME PLAN', prompt: 'This 3-letter speedrun abbreviation means finishing a game as fast as possible with any glitch allowed.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'What is Any%?' },
  { id: 'jep-2-800', mode: 'buzzer', category: 'GAME PLAN', prompt: 'In competitive Counter-Strike, this pistol round strategy involves all five players rushing one site immediately.', choices: [], correctIndex: null, points: 800, timeLimitSec: 25, hostNote: 'What is Rush B (or Eco Rush)?' },
  { id: 'jep-2-1000', mode: 'buzzer', category: 'GAME PLAN', prompt: 'Named after a fighting game mechanic, this frame-perfect trick cancels an animation early to gain advantage.', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is Animation Canceling / L-Canceling?' },

  // Category 3: FRICTION
  { id: 'jep-3-200', mode: 'buzzer', category: 'FRICTION', prompt: 'Mario Kart drivers dread this spiked shell that hunts down whoever is in 1st place.', choices: [], correctIndex: null, points: 200, timeLimitSec: 20, hostNote: 'What is the Blue Shell (Spiny Shell)?' },
  { id: 'jep-3-400', mode: 'buzzer', category: 'FRICTION', prompt: 'In Monopoly, landing on this colorful avenue with a hotel costs $2,000 in rent.', choices: [], correctIndex: null, points: 400, timeLimitSec: 25, hostNote: 'What is Boardwalk?' },
  { id: 'jep-3-600', mode: 'buzzer', category: 'FRICTION', prompt: 'This co-op climbing game pairs two players by a rope and tests friendships on icy cliffs.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'What is Chained Together / Bread & Fred?' },
  { id: 'jep-3-800', mode: 'buzzer', category: 'FRICTION', prompt: 'In Overwatch, this support hero can accidentally pull a teammate off the map with Life Grip.', choices: [], correctIndex: null, points: 800, timeLimitSec: 25, hostNote: 'Who is Lifeweaver?' },
  { id: 'jep-3-1000', mode: 'buzzer', category: 'FRICTION', prompt: 'Bennett Foddy\'s notoriously frustrating cauldron-climbing game shares this subtitle.', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is Getting Over It with Bennett Foddy?' },

  // Category 4: PLAYERS
  { id: 'jep-4-200', mode: 'buzzer', category: 'PLAYERS', prompt: 'This Italian plumber has been Nintendo\'s mascot since Donkey Kong in 1981.', choices: [], correctIndex: null, points: 200, timeLimitSec: 20, hostNote: 'Who is Mario?' },
  { id: 'jep-4-400', mode: 'buzzer', category: 'PLAYERS', prompt: 'This green-clad silent protagonist is often mistakenly called Zelda.', choices: [], correctIndex: null, points: 400, timeLimitSec: 20, hostNote: 'Who is Link?' },
  { id: 'jep-4-600', mode: 'buzzer', category: 'PLAYERS', prompt: 'In Elden Ring, this legendary naked pot-headed co-op summon soloed Malenia for thousands of players.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'Who is Let Me Solo Her?' },
  { id: 'jep-4-800', mode: 'buzzer', category: 'PLAYERS', prompt: 'This World of Warcraft paladin became a meme by screaming his own name before charging into Upper Blackrock Spire.', choices: [], correctIndex: null, points: 800, timeLimitSec: 25, hostNote: 'Who is Leeroy Jenkins?' },
  { id: 'jep-4-1000', mode: 'buzzer', category: 'PLAYERS', prompt: 'This Street Fighter III EVO 2004 moment by Daigo Umehara is known simply as "Moment ____".', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is Moment 37?' },

  // Category 5: HOSTING
  { id: 'jep-5-200', mode: 'buzzer', category: 'HOSTING', prompt: 'This free open-source broadcasting software is used by most Twitch streamers to compose scenes.', choices: [], correctIndex: null, points: 200, timeLimitSec: 20, hostNote: 'What is OBS Studio?' },
  { id: 'jep-5-400', mode: 'buzzer', category: 'HOSTING', prompt: 'Streamers often say "F in chat" to pay respects, referencing a prompt from this 2014 Call of Duty game.', choices: [], correctIndex: null, points: 400, timeLimitSec: 25, hostNote: 'What is Call of Duty: Advanced Warfare?' },
  { id: 'jep-5-600', mode: 'buzzer', category: 'HOSTING', prompt: 'This hardware deck of programmable LCD keys by Elgato lets hosts trigger scenes and sound effects.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'What is Stream Deck?' },
  { id: 'jep-5-800', mode: 'buzzer', category: 'HOSTING', prompt: 'This legendary Canadian-American gameshow host led Jeopardy! for 37 seasons.', choices: [], correctIndex: null, points: 800, timeLimitSec: 25, hostNote: 'Who is Alex Trebek?' },
  { id: 'jep-5-1000', mode: 'buzzer', category: 'HOSTING', prompt: 'In broadcast audio, this dynamic filter automatically lowers background music volume whenever the host speaks.', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is Sidechain Compression / Ducking?' },

  // Category 6: WILDCARD
  { id: 'jep-6-200', mode: 'buzzer', category: 'WILDCARD', prompt: 'How many bits make up one byte?', choices: [], correctIndex: null, points: 200, timeLimitSec: 20, hostNote: 'What is 8?' },
  { id: 'jep-6-400', mode: 'buzzer', category: 'WILDCARD', prompt: 'This Konami cheat code starts with "Up, Up, Down, Down...".', choices: [], correctIndex: null, points: 400, timeLimitSec: 25, hostNote: 'What is the Konami Code?' },
  { id: 'jep-6-600', mode: 'buzzer', category: 'WILDCARD', prompt: 'This 1999 Matrix food source inspired the falling green code rain.', choices: [], correctIndex: null, points: 600, timeLimitSec: 25, hostNote: 'What are Japanese sushi/cookbook recipes?' },
  { id: 'jep-6-800', mode: 'buzzer', category: 'WILDCARD', prompt: 'The piano has this exact total number of black and white keys.', choices: [], correctIndex: null, points: 800, timeLimitSec: 25, hostNote: 'What is 88?' },
  { id: 'jep-6-1000', mode: 'buzzer', category: 'WILDCARD', prompt: 'This programming language was created by Brendan Eich in just 10 days in 1995.', choices: [], correctIndex: null, points: 1000, timeLimitSec: 30, hostNote: 'What is JavaScript?' },
];

export const BUILTIN_PACKS: GamePack[] = [
  {
    id: 'pack-jeopardy-maroon',
    title: 'Grand Jeopardy Board (30 Clues)',
    subtitle: '6 categories × 5 point tiers (200–1,000) for live buzzer play',
    source: 'builtin',
    questions: JEOPARDY_CLUES,
  },
  {
    id: 'pack-trivia-showdown',
    title: 'Stream Trivia Showdown',
    subtitle: 'Fast-paced 4-choice trivia built for Twitch & Discord voice',
    source: 'builtin',
    questions: [
      {
        id: 'ts-1',
        mode: 'trivia',
        category: 'Gaming History',
        prompt: 'Which 1998 stealth-action game had players plug their controller into Port 2 to defeat Psycho Mantis?',
        choices: ['Syphon Filter', 'Metal Gear Solid', 'Tenchu: Stealth Assassins', 'Thief: The Dark Project'],
        correctIndex: 1,
        points: 200,
        timeLimitSec: 25,
        hostNote: 'Classic Kojima fourth-wall break on PS1.',
      },
      {
        id: 'ts-2',
        mode: 'trivia',
        category: 'Internet Culture',
        prompt: 'What was the original name of Twitch before it rebranded in 2011 for gaming broadcasts?',
        choices: ['StreamBox', 'Justin.tv', 'ClipCast', 'ArcadeLive'],
        correctIndex: 1,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Founded by Justin Kan & Emmett Shear.',
      },
      {
        id: 'ts-3',
        mode: 'trivia',
        category: 'Science & Space',
        prompt: 'Which planet in our solar system rotates on its side at an axial tilt of nearly 98 degrees?',
        choices: ['Neptune', 'Venus', 'Uranus', 'Saturn'],
        correctIndex: 2,
        points: 250,
        timeLimitSec: 25,
        hostNote: 'Scientists believe a massive early collision knocked it sideways.',
      },
      {
        id: 'ts-4',
        mode: 'trivia',
        category: 'Cinema & VFX',
        prompt: 'In The Matrix (1999), what real-world food did the falling green digital code come from?',
        choices: ['Japanese sushi recipes', 'Italian pasta labels', 'Korean subway signs', 'Phone book pages'],
        correctIndex: 0,
        points: 300,
        timeLimitSec: 25,
        hostNote: 'Production designer Simon Whiteley scanned his wife’s Japanese cookbooks.',
      },
      {
        id: 'ts-5',
        mode: 'trivia',
        category: 'Music & Audio',
        prompt: 'How many keys are on a standard full-size concert grand piano?',
        choices: ['76', '84', '88', '92'],
        correctIndex: 2,
        points: 200,
        timeLimitSec: 20,
        hostNote: '52 white keys and 36 black keys.',
      },
    ],
  },
  {
    id: 'pack-pop-culture-cinema',
    title: 'Pop Culture & Cinema',
    subtitle: 'Blockbusters, animation, music & viral classics (6 rounds)',
    source: 'builtin',
    questions: [
      {
        id: 'pc-1',
        mode: 'trivia',
        category: 'Animation',
        prompt: 'Which 2001 Studio Ghibli film became the first anime feature to win the Academy Award for Best Animated Feature?',
        choices: ['Princess Mononoke', 'Spirited Away', 'Howl’s Moving Castle', 'My Neighbor Totoro'],
        correctIndex: 1,
        points: 200,
        timeLimitSec: 25,
        hostNote: 'Directed by Hayao Miyazaki; won at the 75th Academy Awards.',
      },
      {
        id: 'pc-2',
        mode: 'trivia',
        category: 'Box Office',
        prompt: 'Which movie was the first feature film to cross $1 billion at the worldwide box office during its original theatrical run?',
        choices: ['Jurassic Park', 'Titanic', 'Star Wars: The Phantom Menace', 'Avatar'],
        correctIndex: 1,
        points: 250,
        timeLimitSec: 25,
        hostNote: 'Titanic (1997) crossed $1B in early 1998.',
      },
      {
        id: 'pc-3',
        mode: 'trivia',
        category: 'Music Icons',
        prompt: 'Which 1983 album holds the record as the best-selling studio album of all time?',
        choices: ['Back in Black', 'The Dark Side of the Moon', 'Thriller', 'Rumours'],
        correctIndex: 2,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Michael Jackson’s Thriller (released late 1982, dominated 1983).',
      },
      {
        id: 'pc-4',
        mode: 'trivia',
        category: 'Television',
        prompt: 'In the TV series Breaking Bad, what color is the signature crystal product Walter White cooks?',
        choices: ['Emerald Green', 'Crystal Blue', 'Amber Gold', 'Violet'],
        correctIndex: 1,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Known on the show as "Blue Sky".',
      },
      {
        id: 'pc-5',
        mode: 'trivia',
        category: 'Soundtracks',
        prompt: 'Who composed the iconic film scores for Jaws, Star Wars, Jurassic Park, and Indiana Jones?',
        choices: ['Hans Zimmer', 'Danny Elfman', 'John Williams', 'Howard Shore'],
        correctIndex: 2,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'John Williams has over 50 Academy Award nominations.',
      },
      {
        id: 'pc-6',
        mode: 'trivia',
        category: 'Video Game Film',
        prompt: 'In The Super Mario Bros. Movie (2023), which actor voiced Bowser?',
        choices: ['Seth Rogen', 'Jack Black', 'Charlie Day', 'Keegan-Michael Key'],
        correctIndex: 1,
        points: 250,
        timeLimitSec: 20,
        hostNote: 'Jack Black also performed the viral song "Peaches".',
      },
    ],
  },
  {
    id: 'pack-science-world',
    title: 'Science & World Oddities',
    subtitle: 'Space, nature, geography & wild true facts (6 rounds)',
    source: 'builtin',
    questions: [
      {
        id: 'sw-1',
        mode: 'trivia',
        category: 'Marine Biology',
        prompt: 'How many hearts does an octopus have?',
        choices: ['1', '2', '3', '5'],
        correctIndex: 2,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Two pump blood to the gills, and one pumps it to the body.',
      },
      {
        id: 'sw-2',
        mode: 'trivia',
        category: 'World Geography',
        prompt: 'Which country has the longest total coastline in the world?',
        choices: ['Russia', 'Indonesia', 'Australia', 'Canada'],
        correctIndex: 3,
        points: 250,
        timeLimitSec: 25,
        hostNote: 'Canada’s coastline stretches over 202,000 kilometers.',
      },
      {
        id: 'sw-3',
        mode: 'trivia',
        category: 'Chemistry',
        prompt: 'What is the only metal on Earth that is liquid at standard room temperature?',
        choices: ['Gallium', 'Mercury', 'Lead', 'Bismuth'],
        correctIndex: 1,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Mercury melts at -38.8°C (gallium melts slightly above room temp at ~30°C).',
      },
      {
        id: 'sw-4',
        mode: 'trivia',
        category: 'Astronomy',
        prompt: 'A single day (one full rotation on its axis) is longer than a year on which planet?',
        choices: ['Mercury', 'Venus', 'Mars', 'Neptune'],
        correctIndex: 1,
        points: 300,
        timeLimitSec: 25,
        hostNote: 'Venus takes 243 Earth days to rotate once, vs. 225 Earth days to orbit the Sun.',
      },
      {
        id: 'sw-5',
        mode: 'trivia',
        category: 'Inventions',
        prompt: 'What everyday snack was invented in 1945 after Percy Spencer noticed a magnetron melted a candy bar in his pocket?',
        choices: ['Popcorn via microwave', 'Toaster pastries', 'Freeze-dried ice cream', 'Caramel corn'],
        correctIndex: 0,
        points: 250,
        timeLimitSec: 25,
        hostNote: 'Popcorn kernels were the first food deliberately cooked with a microwave.',
      },
      {
        id: 'sw-6',
        mode: 'trivia',
        category: 'Earth Science',
        prompt: 'Which ocean is the deepest on Earth, home to the Mariana Trench?',
        choices: ['Atlantic Ocean', 'Indian Ocean', 'Pacific Ocean', 'Southern Ocean'],
        correctIndex: 2,
        points: 200,
        timeLimitSec: 20,
        hostNote: 'Challenger Deep reaches nearly 11,000 meters (36,000 feet).',
      },
    ],
  },
];

export const BUILTIN_GAMES: SavedGame[] = [
  {
    id: 'game-maroon-jeopardy',
    title: 'Jeopardy',
    subtitle: '6x5 Maroon & Gold board with live buzzers and bottom player podiums',
    isBuiltIn: true,
    gameFormat: 'jeopardy',
    thumbnailUrl: GAME_THUMBNAILS.jeopardy,
    questions: JEOPARDY_CLUES,
    themeId: 'maroon-jeopardy',
    layoutId: 'jeopardy-board-stage',
    answerArrangement: 'grid',
    autoAdvance: false,
    autoAdvanceDelaySec: 6,
    autoReveal: false,
  },
  {
    id: 'game-trivia-showdown',
    title: 'Trivia',
    subtitle: '5 classic 4-choice rounds with Midnight Broadcast theme',
    isBuiltIn: true,
    gameFormat: 'standard',
    thumbnailUrl: GAME_THUMBNAILS.trivia,
    questions: BUILTIN_PACKS[1].questions,
    themeId: 'midnight-broadcast',
    layoutId: 'classic-broadcast',
    answerArrangement: 'grid',
    autoAdvance: false,
    autoAdvanceDelaySec: 6,
    autoReveal: false,
  },
];
