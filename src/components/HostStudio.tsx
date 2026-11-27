import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Grid,
  Home,
  Layers,
  Lock,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { StageCanvas } from './StageCanvas';
import type { HostSocketReturn } from '../hooks/useRoomSocket';
import {
  BUILTIN_LAYOUTS,
  BUILTIN_THEMES,
  DEFAULT_WIDGETS,
} from '../shared/types';
import type {
  AnswerArrangement,
  GameFormat,
  GameMode,
  GamePack,
  PublicRoomState,
  QuestionItem,
  SavedGame,
  ShowTheme,
  StageLayoutPreset,
  StageWidgetConfig,
  StageWidgetId,
} from '../shared/types';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from '../lib/firebaseAuth';
import {
  autoDetectColumnMapping,
  extractSheetGid,
  extractSpreadsheetId,
  fetchPublicSpreadsheet,
  fetchSpreadsheetMetadata,
  fetchSheetValues,
  parseDelimitedText,
  parseRowsToQuestions,
  type SheetColumnMapping,
  type SpreadsheetMetadata,
} from '../lib/sheetsParser';

type StudioTab = 'play' | 'layout' | 'design';

interface HostStudioProps {
  mode: 'live' | 'edit';
  roomCode?: string;
  stageKey?: string;
  socket?: HostSocketReturn;
  activeGame: SavedGame;
  themes: ShowTheme[];
  layouts: StageLayoutPreset[];
  packs: GamePack[];
  onUpdatePresets: (next: {
    themes?: ShowTheme[];
    layouts?: StageLayoutPreset[];
    packs?: GamePack[];
  }) => void;
  onSaveGame: (game: SavedGame) => Promise<SavedGame | null>;
  onLaunchGame: (game: SavedGame) => Promise<void>;
  onRotateRoomCode?: () => Promise<void> | void;
  rotatingCode?: boolean;
  onExit: () => void;
}

const WIDGET_IDS: StageWidgetId[] = [
  'header',
  'timer',
  'question',
  'answers',
  'players',
  'leaderboard',
];

interface CollapsiblePanelProps {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

const CollapsiblePanel: React.FC<CollapsiblePanelProps> = ({
  title,
  badge,
  defaultOpen = true,
  rightSlot,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="bg-[#131924] border border-slate-800 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between gap-3 bg-[#161D2B]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
        >
          {open ? (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          )}
          <span className="text-sm font-bold text-white truncate">{title}</span>
          {badge && (
            <span className="text-xs font-mono-tabular text-slate-400 shrink-0">
              · {badge}
            </span>
          )}
        </button>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
      {open && <div className="p-4 border-t border-slate-800/80">{children}</div>}
    </div>
  );
};

export const HostStudio: React.FC<HostStudioProps> = ({
  mode,
  roomCode = '',
  stageKey = '',
  socket,
  activeGame,
  themes,
  layouts,
  packs,
  onUpdatePresets,
  onSaveGame,
  onLaunchGame,
  onRotateRoomCode,
  rotatingCode = false,
  onExit,
}) => {
  const liveState = socket?.state || null;
  const [activeTab, setActiveTab] = useState<StudioTab>(
    mode === 'live' ? 'play' : 'layout'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Local draft game state for Edit mode (and mirrored in Live mode for saving back)
  const [draftGame, setDraftGame] = useState<SavedGame>(activeGame);

  useEffect(() => {
    setDraftGame(activeGame);
  }, [activeGame.id]);

  // Layout Designer state
  const [selectedWidgetId, setSelectedWidgetId] = useState<StageWidgetId>('question');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [newLayoutName, setNewLayoutName] = useState('');

  // Design Theme state
  const currentThemeObj = useMemo(() => {
    if (mode === 'live' && liveState) return liveState.theme;
    return themes.find((t) => t.id === draftGame.themeId) || BUILTIN_THEMES[0];
  }, [mode, liveState, themes, draftGame.themeId]);

  const [draftTheme, setDraftTheme] = useState<ShowTheme>(currentThemeObj);

  useEffect(() => {
    setDraftTheme(currentThemeObj);
  }, [currentThemeObj.id]);

  const currentLayoutObj = useMemo(() => {
    if (mode === 'live' && liveState) return liveState.layout;
    return layouts.find((l) => l.id === draftGame.layoutId) || BUILTIN_LAYOUTS[0];
  }, [mode, liveState, layouts, draftGame.layoutId]);

  // Construct preview state for StageCanvas when in pre-game Edit mode
  const stagePreviewState: PublicRoomState = useMemo(() => {
    if (mode === 'live' && liveState) return liveState;
    const firstQ = draftGame.questions[0];
    const isJep = (draftGame.gameFormat || 'standard') === 'jeopardy';
    const previewPhase = isJep
      ? activeTab === 'layout' && selectedWidgetId === 'question'
        ? 'question'
        : 'board'
      : firstQ
      ? 'question'
      : 'lobby';

    return {
      roomCode: 'EDIT',
      showTitle: draftGame.title,
      gameFormat: isJep ? 'jeopardy' : 'standard',
      phase: previewPhase,
      questionIndex: 0,
      totalQuestions: draftGame.questions.length,
      currentQuestion: firstQ
        ? {
            id: firstQ.id,
            mode: firstQ.mode,
            category: firstQ.category,
            prompt: firstQ.prompt,
            choices: firstQ.choices,
            points: firstQ.points,
            timeLimitSec: firstQ.timeLimitSec,
            correctIndex: null,
            revealedAnswerText: firstQ.hostNote || null,
            choiceCounts: firstQ.choices.map(() => 0),
            choiceVoters: firstQ.choices.map(() => []),
          }
        : null,
      jeopardyBoard: draftGame.questions.map((q) => ({
        id: q.id,
        category: q.category,
        points: q.points,
        completed: false,
      })),
      completedQuestionIds: [],
      timeRemaining: firstQ?.timeLimitSec || 25,
      timerPaused: false,
      allowLateJoin: true,
      maxPlayers: 12,
      players: [
        { id: 'ex-1', name: 'Player 1', avatar: '🦊', color: '#4ADE80', score: 600, streak: 2, connected: true, joinedAt: 1, hasAnswered: true, didAnswerRound: true, roundPoints: 0, buzzedAt: null },
        { id: 'ex-2', name: 'Player 2', avatar: '⚡', color: '#60A5FA', score: 400, streak: 0, connected: true, joinedAt: 2, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
        { id: 'ex-3', name: 'Player 3', avatar: '👑', color: '#FDE047', score: 800, streak: 1, connected: true, joinedAt: 3, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
      ],
      buzzWinnerId: null,
      buzzQueueIds: [],
      confettiCounter: 0,
      answerArrangement: draftGame.answerArrangement,
      autoAdvance: draftGame.autoAdvance,
      autoAdvanceDelaySec: draftGame.autoAdvanceDelaySec,
      autoAdvanceCountdown: 0,
      autoReveal: Boolean(draftGame.autoReveal),
      theme: draftTheme,
      layout: currentLayoutObj,
    };
  }, [mode, liveState, draftGame, draftTheme, currentLayoutObj, activeTab, selectedWidgetId]);

  // Active questions list (from live room or draft game)
  const activeQuestions =
    mode === 'live' && liveState ? liveState.allQuestions : draftGame.questions;
  const activeFormat: GameFormat =
    mode === 'live' && liveState
      ? liveState.gameFormat
      : draftGame.gameFormat || 'standard';
  const activeArrangement =
    mode === 'live' && liveState
      ? liveState.answerArrangement
      : draftGame.answerArrangement;
  const activeAutoAdvance =
    mode === 'live' && liveState ? liveState.autoAdvance : draftGame.autoAdvance;
  const activeAutoReveal =
    mode === 'live' && liveState ? liveState.autoReveal : Boolean(draftGame.autoReveal);
  const activeTitle =
    mode === 'live' && liveState ? liveState.showTitle : draftGame.title;

  const filteredPacks = useMemo(() => {
    if (activeFormat === 'jeopardy') {
      return packs.filter(
        (p) => p.questions.length > 0 && p.questions.every((q) => q.mode === 'buzzer')
      );
    }
    return packs.filter(
      (p) => p.questions.length > 0 && p.questions.some((q) => q.mode === 'trivia')
    );
  }, [packs, activeFormat]);

  const liveJeopardyColumns = useMemo(() => {
    if (!liveState || liveState.gameFormat !== 'jeopardy') return [];
    const map = new Map<string, typeof liveState.jeopardyBoard>();
    for (const tile of liveState.jeopardyBoard) {
      const cat = tile.category || 'GENERAL';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(tile);
    }
    return Array.from(map.entries())
      .slice(0, 6)
      .map(([category, tiles]) => ({
        category,
        tiles: [...tiles].sort((a, b) => a.points - b.points),
      }));
  }, [liveState]);

  // Google Sheets OAuth & Importer state
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedSheetTab, setSelectedSheetTab] = useState('');
  const [rawSheetRows, setRawSheetRows] = useState<string[][]>([]);
  const [colMapping, setColMapping] = useState<SheetColumnMapping | null>(null);
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [pasteCsvText, setPasteCsvText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);

  // Question builder & inline editor state
  const [newQMode, setNewQMode] = useState<GameMode>('trivia');
  const [newQCategory, setNewQCategory] = useState('General');
  const [newQPrompt, setNewQPrompt] = useState('');
  const [newQChoices, setNewQChoices] = useState(['', '', '', '']);
  const [newQCorrect, setNewQCorrect] = useState<number>(0);
  const [newQPoints, setNewQPoints] = useState<number>(200);
  const [newQTime, setNewQTime] = useState<number>(25);
  const [newQNote, setNewQNote] = useState('');
  const [newPackName, setNewPackName] = useState('');

  // Setup Modal state (Load pack / import Sheets / edit questions -> Save Questions -> Start Game)
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupQuestions, setSetupQuestions] = useState<QuestionItem[]>([]);
  const [setupPackTitle, setSetupPackTitle] = useState('');
  const [setupEditingQId, setSetupEditingQId] = useState<string | null>(null);
  const [setupSaving, setSetupSaving] = useState(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  useEffect(() => {
    const unsub = initAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsGoogleAuth(false);
      },
      () => {
        setGoogleUser(null);
        setNeedsGoogleAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const stageUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    if (stageKey) return `${window.location.origin}/?view=stage&key=${encodeURIComponent(stageKey)}`;
    if (!roomCode) return '';
    return `${window.location.origin}/?view=stage&room=${roomCode}`;
  }, [roomCode, stageKey]);

  const playerUrl = useMemo(() => {
    if (typeof window === 'undefined' || !roomCode) return '';
    return `${window.location.origin}/?view=player&room=${roomCode}`;
  }, [roomCode]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const flashSaved = (msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast(null), 2200);
  };

  // Sync helpers that work identically in Edit mode and Live mode
  const setQuestionsList = (nextQuestions: QuestionItem[], packTitleOverride?: string) => {
    setDraftGame((prev) => ({ ...prev, questions: nextQuestions }));
    if (mode === 'live' && socket) {
      socket.send({
        type: 'host:load_pack',
        packTitle: packTitleOverride || liveState?.packTitle || draftGame.title,
        questions: nextQuestions,
      });
    }
  };

  const updateArrangement = (answerArrangement: AnswerArrangement) => {
    setDraftGame((prev) => ({ ...prev, answerArrangement }));
    if (mode === 'live' && socket) {
      socket.send({ type: 'host:set_options', answerArrangement });
    }
  };

  const updateAutoAdvance = (autoAdvance: boolean, autoAdvanceDelaySec?: number) => {
    setDraftGame((prev) => ({
      ...prev,
      autoAdvance,
      autoAdvanceDelaySec: autoAdvanceDelaySec ?? prev.autoAdvanceDelaySec,
    }));
    if (mode === 'live' && socket) {
      socket.send({
        type: 'host:set_options',
        autoAdvance,
        autoAdvanceDelaySec: autoAdvanceDelaySec ?? liveState?.autoAdvanceDelaySec ?? 6,
      });
    }
  };

  const updateAutoReveal = (autoReveal: boolean) => {
    setDraftGame((prev) => ({ ...prev, autoReveal }));
    if (mode === 'live' && socket) {
      socket.send({ type: 'host:set_options', autoReveal });
    }
  };

  // --- Layout Handlers ---
  const handleUpdateWidget = (id: StageWidgetId, patch: Partial<StageWidgetConfig>) => {
    const nextLayout: StageLayoutPreset = {
      ...currentLayoutObj,
      widgets: {
        ...currentLayoutObj.widgets,
        [id]: {
          ...currentLayoutObj.widgets[id],
          ...patch,
        },
      },
    };
    if (mode === 'live' && socket) {
      socket.send({ type: 'host:set_layout', layout: nextLayout });
    } else {
      // Update custom layout in memory or local preset list
      const updatedLayouts = layouts.map((l) =>
        l.id === nextLayout.id ? nextLayout : l
      );
      onUpdatePresets({ layouts: updatedLayouts });
    }
  };

  const handleApplyLayoutPreset = (preset: StageLayoutPreset) => {
    setDraftGame((prev) => ({ ...prev, layoutId: preset.id }));
    if (mode === 'live' && socket) {
      socket.send({ type: 'host:set_layout', layout: structuredClone(preset) });
    }
  };

  const handleSaveLayoutPreset = async () => {
    if (!newLayoutName.trim()) return;
    const payload: StageLayoutPreset = {
      id: '',
      name: newLayoutName.trim(),
      widgets: currentLayoutObj.widgets,
    };
    const res = await fetch('/api/presets/layouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const { layout } = await res.json();
      onUpdatePresets({ layouts: [...layouts, layout] });
      handleApplyLayoutPreset(layout);
      setNewLayoutName('');
      flashSaved('Layout saved');
    }
  };

  const handleDeleteLayout = async (id: string) => {
    const res = await fetch(`/api/presets/layouts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onUpdatePresets({ layouts: layouts.filter((l) => l.id !== id) });
    }
  };

  // --- Design Theme Handlers ---
  const applyThemeLive = (next: ShowTheme) => {
    setDraftTheme(next);
    setDraftGame((prev) => ({ ...prev, themeId: next.id }));
    if (mode === 'live' && socket) {
      socket.send({ type: 'host:set_theme', theme: next });
    }
  };

  const handleSaveTheme = async (asNew: boolean) => {
    const payload: ShowTheme = {
      ...draftTheme,
      id: asNew || draftTheme.isBuiltIn ? '' : draftTheme.id,
      name: asNew && draftTheme.isBuiltIn ? `${draftTheme.name} Custom` : draftTheme.name,
      isBuiltIn: false,
    };
    const res = await fetch('/api/presets/themes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const { theme } = await res.json();
      const idx = themes.findIndex((t) => t.id === theme.id);
      const nextThemes =
        idx >= 0
          ? themes.map((t, i) => (i === idx ? theme : t))
          : [...themes, theme];
      onUpdatePresets({ themes: nextThemes });
      applyThemeLive(theme);
      flashSaved('Theme saved');
    }
  };

  const handleDeleteTheme = async (id: string) => {
    const res = await fetch(`/api/presets/themes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onUpdatePresets({ themes: themes.filter((t) => t.id !== id) });
    }
  };

  // --- Setup Modal Helpers ---
  const openSetupModal = () => {
    setSetupQuestions(structuredClone(activeQuestions));
    setSetupPackTitle(liveState?.packTitle || activeTitle);
    setSetupEditingQId(null);
    if (activeFormat === 'jeopardy') setNewQMode('buzzer');
    setShowSetupModal(true);
  };

  const handleSaveSetupQuestions = async () => {
    setSetupSaving(true);
    try {
      setQuestionsList(setupQuestions, setupPackTitle || activeTitle);
      if (!draftGame.isBuiltIn) {
        const toSave: SavedGame = {
          ...draftGame,
          title: activeTitle,
          gameFormat: activeFormat,
          questions: setupQuestions,
          themeId: draftTheme.id,
          layoutId: currentLayoutObj.id,
          answerArrangement: activeArrangement,
          autoAdvance: activeAutoAdvance,
          autoReveal: activeAutoReveal,
          autoAdvanceDelaySec:
            mode === 'live' && liveState
              ? liveState.autoAdvanceDelaySec
              : draftGame.autoAdvanceDelaySec,
        };
        const saved = await onSaveGame(toSave);
        if (saved) setDraftGame(saved);
      }
      setShowSetupModal(false);
      flashSaved('Questions saved');
    } finally {
      setSetupSaving(false);
    }
  };

  // --- Google Sheets Handlers ---
  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setSheetError(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        setNeedsGoogleAuth(false);
      }
    } catch (err: any) {
      setSheetError(err?.message || 'Google sign-in failed.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const applyRowsToSetup = (rows: string[][], titleHint: string, tabHint?: string) => {
    // Auto-clear existing Setup questions first, then load the newly fetched rows
    setSetupQuestions([]);
    setSetupEditingQId(null);
    setRawSheetRows(rows);

    if (rows.length === 0) {
      setColMapping(null);
      setSheetError('No rows found in that spreadsheet tab.');
      return;
    }

    const detected = autoDetectColumnMapping(rows[0]);
    setColMapping(detected);

    const parsed = parseRowsToQuestions(rows, detected, hasHeaderRow, activeFormat);
    const nextTitle = tabHint ? `${titleHint} (${tabHint})` : titleHint;
    setSetupQuestions(structuredClone(parsed));
    setSetupPackTitle(nextTitle);

    if (parsed.length > 0) {
      flashSaved(`Loaded ${parsed.length} questions into Setup`);
    } else {
      setSheetError('Spreadsheet loaded, but no valid question rows were found.');
    }
  };

  const handleLoadSpreadsheet = async () => {
    setSheetError(null);
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setSheetError('Paste a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    const gid = extractSheetGid(sheetUrlInput);

    setSheetLoading(true);
    try {
      // Try sign-in-free public Google Sheets URL import first
      try {
        const pub = await fetchPublicSpreadsheet(id, { gid });
        const rows = parseDelimitedText(pub.csv);
        const sheetTitle = pub.title || 'Google Sheet';
        const matchedTab =
          pub.tabs.find((t) => t.gid === (gid || pub.activeGid))?.title ||
          pub.tabs[0]?.title ||
          'Sheet1';

        setSheetMeta({
          spreadsheetId: id,
          title: sheetTitle,
          sheets:
            pub.tabs.length > 0
              ? pub.tabs.map((t, i) => ({
                  sheetId: Number(t.gid) || i,
                  title: t.title,
                  gid: t.gid,
                  rowCount: rows.length,
                  columnCount: rows[0]?.length || 4,
                }))
              : [
                  {
                    sheetId: Number(gid) || 0,
                    title: 'Sheet1',
                    gid: gid || undefined,
                    rowCount: rows.length,
                    columnCount: rows[0]?.length || 4,
                  },
                ],
        });
        setSelectedSheetTab(matchedTab);
        applyRowsToSetup(rows, sheetTitle, pub.tabs.length > 1 ? matchedTab : undefined);
        return;
      } catch (pubErr: any) {
        // If private and user has an OAuth token, seamlessly fall back to Google Sheets API
        const token = getAccessToken();
        if (!token) {
          setSheetError(
            pubErr?.message ||
              'Could not read spreadsheet. Make sure it is shared as "Anyone with the link" (Viewer).'
          );
          return;
        }
        const meta = await fetchSpreadsheetMetadata(id, token);
        setSheetMeta(meta);
        const firstTab = meta.sheets[0]?.title || '';
        setSelectedSheetTab(firstTab);
        if (firstTab) {
          await loadTabRows(id, firstTab, token, meta);
        }
      }
    } catch (err: any) {
      setSheetError(err?.message || 'Could not load spreadsheet.');
    } finally {
      setSheetLoading(false);
    }
  };

  const loadTabRows = async (
    spreadsheetId: string,
    tabTitle: string,
    tokenOverride?: string,
    metaOverride?: SpreadsheetMetadata | null
  ) => {
    setSheetLoading(true);
    setSheetError(null);
    const metaRef = metaOverride ?? sheetMeta;
    const titleHint = metaRef?.title || 'Google Sheet';
    try {
      const token = tokenOverride || getAccessToken();
      if (token) {
        const rows = await fetchSheetValues(spreadsheetId, tabTitle, token);
        applyRowsToSetup(rows, titleHint, tabTitle);
        return;
      }

      const matchedGid = metaRef?.sheets.find((s) => s.title === tabTitle)?.gid;
      const pub = await fetchPublicSpreadsheet(spreadsheetId, {
        gid: matchedGid,
        sheetTitle: tabTitle,
      });
      const rows = parseDelimitedText(pub.csv);
      applyRowsToSetup(rows, pub.title || titleHint, tabTitle);
    } catch (err: any) {
      setSheetError(err?.message || 'Could not load sheet tab.');
    } finally {
      setSheetLoading(false);
    }
  };

  const parsedPreviewQuestions = useMemo(() => {
    if (!colMapping || rawSheetRows.length === 0) return [];
    return parseRowsToQuestions(rawSheetRows, colMapping, hasHeaderRow, activeFormat);
  }, [rawSheetRows, colMapping, hasHeaderRow, activeFormat]);

  const handleParsePastedDelimited = () => {
    const rows = parseDelimitedText(pasteCsvText);
    if (rows.length === 0) return;
    setSheetMeta(null);
    setSheetError(null);
    applyRowsToSetup(rows, 'Imported Sheet Pack');
    setShowPasteBox(false);
  };

  const handleSaveSetupAsPack = async () => {
    if (!newPackName.trim() || setupQuestions.length === 0) return;
    const res = await fetch('/api/presets/packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newPackName.trim(),
        subtitle: `${setupQuestions.length} questions`,
        source: 'custom',
        questions: setupQuestions,
      }),
    });
    if (res.ok) {
      const { pack } = await res.json();
      onUpdatePresets({ packs: [...packs, pack] });
      setNewPackName('');
      flashSaved('Question pack saved');
    }
  };

  const handleDeletePack = async (packId: string) => {
    const res = await fetch(`/api/presets/packs/${encodeURIComponent(packId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onUpdatePresets({ packs: packs.filter((p) => p.id !== packId) });
      flashSaved('Question pack deleted');
    }
  };

  if (mode === 'live' && socket?.error) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#131924] border border-slate-800 rounded-2xl p-6 text-center">
          <h1 className="font-display text-2xl font-bold text-white mb-2">Host Connection Error</h1>
          <p className="text-sm text-slate-400 mb-5">{socket.error}</p>
          <button
            onClick={onExit}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Back to Games
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'live' && !liveState) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="font-mono-tabular text-amber-400 text-lg font-bold mb-1">
            HOST CONSOLE · {roomCode}
          </div>
          <div className="text-sm text-slate-400">
            {socket?.connected ? 'Loading room state...' : 'Connecting to Gameshow Studio...'}
          </div>
        </div>
      </div>
    );
  }

  const currentQ =
    mode === 'live' && liveState
      ? liveState.allQuestions[liveState.questionIndex] || null
      : activeQuestions[0] || null;
  const selectedWidget = currentLayoutObj.widgets[selectedWidgetId];

  const tabs: Array<{ id: StudioTab; label: string }> =
    mode === 'live'
      ? [
          { id: 'play', label: 'Play' },
          { id: 'layout', label: 'Layout' },
          { id: 'design', label: 'Theme' },
        ]
      : [
          { id: 'layout', label: 'Layout' },
          { id: 'design', label: 'Theme' },
        ];

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Studio Top Bar */}
      <header className="border-b border-slate-800/90 bg-[#0F141E] px-4 lg:px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
        {/* Zone 1: Home button (returns to Game Thumbnails) */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onExit}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            title="Back to All Games"
          >
            <Home className="w-3.5 h-3.5 text-amber-400" />
            <span>Home</span>
          </button>
          {mode === 'live' && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-tabular text-sm font-bold text-amber-400 whitespace-nowrap">
                ROOM {roomCode}
              </span>
            </>
          )}
          {saveToast && (
            <span className="text-xs font-semibold text-emerald-400">{saveToast}</span>
          )}
        </div>

        {/* Zone 2: Tabs */}
        <nav className="flex items-center gap-1 bg-[#0B0E14] p-1 rounded-xl border border-slate-800">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Launch Player & Stage Screens / Play Game */}
        <div className="flex items-center gap-2 shrink-0">
          {mode === 'live' ? (
            <a
              href={stageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Stage Screen</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <button
              onClick={() =>
                onLaunchGame({
                  ...draftGame,
                  title: activeTitle,
                  gameFormat: activeFormat,
                  questions: activeQuestions,
                  themeId: draftTheme.id,
                  layoutId: currentLayoutObj.id,
                  answerArrangement: activeArrangement,
                  autoAdvance: activeAutoAdvance,
                  autoReveal: activeAutoReveal,
                })
              }
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play This Game</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Studio Body */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 lg:p-6 space-y-5">
        {/* TAB 1: PLAY (LIVE HOST CONTROL PANEL) */}
        {activeTab === 'play' && mode === 'live' && liveState && socket && (
          <div className="space-y-5">
            {/* GIANT OBVIOUS HOST ACTION BAR */}
            <div className="bg-[#131924] border-2 border-slate-700/80 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
              <div className="flex flex-wrap items-center gap-3">
                {liveState.phase === 'lobby' ? (
                  <>
                    <button
                      onClick={() => socket.send({ type: 'host:start_game' })}
                      disabled={liveState.allQuestions.length === 0}
                      className="px-8 py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display text-lg font-extrabold inline-flex items-center gap-2.5 shadow-lg transition-transform active:scale-95 cursor-pointer"
                    >
                      <Play className="w-6 h-6 fill-current" />
                      <span>START GAME</span>
                    </button>
                    <button
                      onClick={openSetupModal}
                      className="px-6 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display text-base font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-5 h-5 text-amber-400" />
                      <span>Setup</span>
                    </button>
                  </>
                ) : (
                  <>
                    {liveState.gameFormat === 'jeopardy' ? (
                      <>
                        {liveState.phase === 'board' && (
                          <div className="px-4 py-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm font-bold">
                            Pick any clue from the Jeopardy Board below to open it on Stage!
                          </div>
                        )}

                        {currentQ?.mode === 'buzzer' &&
                          liveState.phase === 'question' &&
                          liveState.buzzWinnerId && (
                            <div className="flex flex-wrap items-center gap-3 bg-amber-500/15 border-2 border-amber-400 px-4 py-2.5 rounded-2xl">
                              <span className="text-sm font-extrabold text-amber-300">
                                Judge{' '}
                                {liveState.players.find((p) => p.id === liveState.buzzWinnerId)?.name}:
                              </span>
                              <button
                                onClick={() =>
                                  socket.send({ type: 'host:judge_buzzer', correct: true })
                                }
                                className="px-7 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-lg font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                              >
                                <CheckCircle2 className="w-5 h-5" /> CORRECT
                              </button>
                              <button
                                onClick={() =>
                                  socket.send({ type: 'host:judge_buzzer', correct: false })
                                }
                                className="px-7 py-4 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-display text-lg font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                              >
                                <XCircle className="w-5 h-5" /> WRONG
                              </button>
                            </div>
                          )}

                        {liveState.phase === 'question' && (
                          <button
                            onClick={() => socket.send({ type: 'host:reveal' })}
                            className="px-7 py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-lg font-extrabold shadow-lg transition-transform active:scale-95 cursor-pointer"
                          >
                            REVEAL ANSWER
                          </button>
                        )}

                        {(liveState.phase === 'question' ||
                          liveState.phase === 'reveal' ||
                          liveState.phase === 'leaderboard' ||
                          liveState.phase === 'ended') && (
                          <button
                            onClick={() => socket.send({ type: 'host:return_to_board' })}
                            className="px-8 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-lg font-extrabold inline-flex items-center gap-2.5 shadow-lg transition-transform active:scale-95 cursor-pointer"
                          >
                            <Grid className="w-5 h-5" />
                            <span>BACK TO BOARD</span>
                          </button>
                        )}

                        {liveState.phase !== 'ended' && (
                          <button
                            onClick={() => socket.send({ type: 'host:show_leaderboard' })}
                            className="px-5 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                          >
                            <Trophy className="w-4 h-4 text-amber-400" /> Standings
                          </button>
                        )}

                        {(liveState.phase === 'board' || liveState.phase === 'leaderboard') && (
                          <button
                            onClick={() => socket.send({ type: 'host:end_show' })}
                            className="px-6 py-4 rounded-2xl bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 text-sm font-bold cursor-pointer"
                          >
                            Finish Game
                          </button>
                        )}
                      </>
                    ) : (
                      <>

                        {currentQ?.mode === 'buzzer' &&
                          liveState.phase === 'question' &&
                          liveState.buzzWinnerId && (
                            <div className="flex flex-wrap items-center gap-3 bg-amber-500/15 border-2 border-amber-400 px-4 py-2.5 rounded-2xl">
                              <span className="text-sm font-extrabold text-amber-300">
                                Judge{' '}
                                {liveState.players.find((p) => p.id === liveState.buzzWinnerId)?.name}:
                              </span>
                              <button
                                onClick={() =>
                                  socket.send({ type: 'host:judge_buzzer', correct: true })
                                }
                                className="px-7 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-lg font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                              >
                                <CheckCircle2 className="w-5 h-5" /> CORRECT
                              </button>
                              <button
                                onClick={() =>
                                  socket.send({ type: 'host:judge_buzzer', correct: false })
                                }
                                className="px-7 py-4 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-display text-lg font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                              >
                                <XCircle className="w-5 h-5" /> WRONG
                              </button>
                            </div>
                          )}

                        {(liveState.phase === 'question' || liveState.phase === 'voting') &&
                          currentQ?.mode !== 'buzzer' && (
                            <button
                              onClick={() => socket.send({ type: 'host:reveal' })}
                              className="px-7 py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-lg font-extrabold shadow-lg transition-transform active:scale-95 cursor-pointer"
                            >
                              REVEAL & SCORE
                            </button>
                          )}

                        <button
                          onClick={() =>
                            socket.send({
                              type:
                                liveState.phase === 'ended'
                                  ? 'host:reset_lobby'
                                  : 'host:next_question',
                            })
                          }
                          className="px-8 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-lg font-extrabold inline-flex items-center gap-2.5 shadow-lg transition-transform active:scale-95 cursor-pointer"
                        >
                          <SkipForward className="w-6 h-6 fill-current" />
                          <span>
                            {liveState.phase === 'ended'
                              ? 'FINISH GAME'
                              : liveState.questionIndex + 1 < liveState.allQuestions.length
                              ? 'NEXT QUESTION'
                              : 'FINAL RESULTS'}
                          </span>
                        </button>

                        {liveState.phase === 'reveal' && (
                          <button
                            onClick={() => socket.send({ type: 'host:show_leaderboard' })}
                            className="px-5 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                          >
                            <Trophy className="w-4 h-4 text-amber-400" /> Standings
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Timer + Auto Reveal & Auto Proceed (Trivia/Standard only) + Secondary Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                {liveState.gameFormat !== 'jeopardy' && (
                  <>
                    <button
                      onClick={() => updateAutoReveal(!activeAutoReveal)}
                      className={`px-4 py-3 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        activeAutoReveal
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                          : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <Eye className="w-4 h-4" />
                      <span>Auto Reveal: {activeAutoReveal ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      onClick={() =>
                        updateAutoAdvance(!activeAutoAdvance, liveState.autoAdvanceDelaySec)
                      }
                      className={`px-4 py-3 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        activeAutoAdvance
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                      <span>
                        Auto Proceed: {activeAutoAdvance ? 'ON' : 'OFF'}
                        {activeAutoAdvance && liveState.autoAdvanceCountdown > 0
                          ? ` (${liveState.autoAdvanceCountdown}s)`
                          : ''}
                      </span>
                    </button>
                  </>
                )}

                {(liveState.phase === 'question' || liveState.phase === 'voting') && (
                  <>
                    <button
                      onClick={() => socket.send({ type: 'host:toggle_pause' })}
                      className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {liveState.timerPaused ? (
                        <>
                          <Play className="w-4 h-4 text-emerald-400" /> Resume ({liveState.timeRemaining}s)
                        </>
                      ) : (
                        <>
                          <Pause className="w-4 h-4 text-amber-400" /> Pause ({liveState.timeRemaining}s)
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => socket.send({ type: 'host:add_time', seconds: 10 })}
                      className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                    >
                      +10s
                    </button>
                  </>
                )}

                <button
                  onClick={() => setShowResetConfirmModal(true)}
                  className="px-3.5 py-3 rounded-xl border border-slate-700 hover:border-rose-400/60 text-xs font-bold text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Reset
                </button>
              </div>
            </div>

            {/* Collapsible Sections Stack */}
            <div className="space-y-4">
              {/* 1. Private Host Answer (Above Jeopardy Board) */}
              <CollapsiblePanel
                title="Private Answer"
                badge={
                  liveState.gameFormat === 'jeopardy'
                    ? liveState.phase.toUpperCase()
                    : `Round ${liveState.questionIndex + 1}/${Math.max(1, liveState.allQuestions.length)} · ${liveState.phase.toUpperCase()}`
                }
                defaultOpen={true}
                rightSlot={
                  <span className="text-xs text-amber-400 font-semibold inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> Host Only
                  </span>
                }
              >
                {currentQ && liveState.currentQuestion ? (
                  <div className="space-y-3">
                    <div className="text-base font-bold text-white">
                      {currentQ.prompt}
                    </div>
                    <div className="bg-[#0B0E14] border border-slate-800 rounded-xl p-3 text-xs">
                      <div className="text-slate-400 mb-1">Correct Answer</div>
                      <div className="font-bold text-emerald-400 text-sm">
                        {currentQ.mode === 'trivia' && currentQ.correctIndex !== null
                          ? `${['A', 'B', 'C', 'D'][currentQ.correctIndex]} · ${
                              currentQ.choices[currentQ.correctIndex]
                            }`
                          : liveState.secretHostNote || 'Host Adjudicated Buzzer'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#0B0E14] border border-slate-800 rounded-xl p-4 min-h-[72px]" />
                )}
              </CollapsiblePanel>

              {/* 2. Jeopardy Clue Picker Board (Host Control) */}
              {liveState.gameFormat === 'jeopardy' && (
                <CollapsiblePanel
                  title="Jeopardy Clue Board"
                  badge={`${
                    liveState.jeopardyBoard.filter((t) => !t.completed).length
                  }/${liveState.jeopardyBoard.length} left`}
                  defaultOpen={true}
                  rightSlot={
                    liveState.phase === 'lobby' ? (
                      <span className="text-xs font-semibold text-amber-400">
                        Click Start Game to unlock
                      </span>
                    ) : undefined
                  }
                >
                  {liveJeopardyColumns.length === 0 ? (
                    <div className="text-xs text-slate-400 py-4 text-center">
                      Click Setup above to load or add clues to populate the board.
                    </div>
                  ) : (
                    <div
                      style={{
                        gridTemplateColumns: `repeat(${liveJeopardyColumns.length}, minmax(0, 1fr))`,
                      }}
                      className={`grid gap-1.5 bg-[#080405] p-2 rounded-xl border border-[#8D6E25]/60 ${
                        liveState.phase === 'lobby' || liveState.phase === 'ended'
                          ? 'opacity-55'
                          : ''
                      }`}
                    >
                      {liveJeopardyColumns.map((col) => (
                        <div key={col.category} className="space-y-1.5">
                          <div className="bg-[#4D0F18] px-1.5 py-2 rounded text-center text-[11px] font-black uppercase text-white tracking-wide truncate">
                            {col.category}
                          </div>
                          {col.tiles.map((tile) => {
                            const boardLocked =
                              liveState.phase === 'lobby' || liveState.phase === 'ended';
                            const isCurrent =
                              (liveState.phase === 'question' || liveState.phase === 'reveal') &&
                              currentQ?.id === tile.id;
                            return (
                              <button
                                key={tile.id}
                                disabled={boardLocked}
                                onClick={() => {
                                  if (boardLocked) return;
                                  socket.send({
                                    type: 'host:pick_clue',
                                    questionId: tile.id,
                                  });
                                }}
                                className={`w-full py-2.5 rounded font-mono-tabular font-black text-sm transition-all ${
                                  boardLocked
                                    ? 'bg-[#4D0F18] text-[#FACC15] cursor-not-allowed'
                                    : isCurrent
                                    ? 'bg-amber-400 text-slate-950 ring-2 ring-white cursor-pointer'
                                    : tile.completed
                                    ? 'bg-[#2C090E] text-slate-500 line-through opacity-55 hover:opacity-85 cursor-pointer'
                                    : 'bg-[#4D0F18] hover:bg-[#6E1724] text-[#FACC15] cursor-pointer'
                                }`}
                              >
                                {tile.points.toLocaleString()}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsiblePanel>
              )}

              {/* 3. Live Stage Preview (Starts Collapsed) */}
              <CollapsiblePanel
                title="Live Stage Output Preview"
                badge="What Stream Viewers See"
                defaultOpen={false}
                rightSlot={
                  <button
                    onClick={() => setActiveTab('layout')}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    Edit Layout →
                  </button>
                }
              >
                <div className="rounded-xl overflow-hidden border border-slate-800">
                  <StageCanvas state={liveState} editorMode={false} />
                </div>
              </CollapsiblePanel>

              {/* 4. Players & Scoreboard (Below Live Stage Preview) */}
              <CollapsiblePanel
                title="Players & Scoreboard"
                badge={`${liveState.hostPlayers.length}/${liveState.maxPlayers}`}
                defaultOpen={true}
                rightSlot={
                  <button
                    onClick={() =>
                      socket.send({
                        type: 'host:update_meta',
                        allowLateJoin: !liveState.allowLateJoin,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                      liveState.allowLateJoin
                        ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                        : 'border-slate-700 text-slate-400 bg-slate-800/40'
                    }`}
                  >
                    {liveState.allowLateJoin ? (
                      <>
                        <Unlock className="w-3 h-3" /> Late Join On
                      </>
                    ) : (
                      <>
                        <Lock className="w-3 h-3" /> Locked
                      </>
                    )}
                  </button>
                }
              >
                {liveState.hostPlayers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                    No players joined yet. Share the Player Join Link in Discord.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {liveState.hostPlayers.map((p) => (
                      <div
                        key={p.id}
                        className="bg-[#0B0E14] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span>{p.avatar}</span>
                            <span className="text-sm font-bold text-white truncate">
                              {p.name}
                            </span>
                            {!p.connected && (
                              <span className="text-[11px] text-amber-400">Away</span>
                            )}
                            {p.hasAnswered && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                          </div>
                          {p.currentText && (
                            <div className="text-[11px] text-sky-300 truncate mt-0.5">
                              “{p.currentText}”
                            </div>
                          )}
                          {p.currentChoice !== null && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Picked {['A', 'B', 'C', 'D'][p.currentChoice]}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() =>
                              socket.send({
                                type: 'host:adjust_score',
                                playerId: p.id,
                                delta: -100,
                              })
                            }
                            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                            title="Subtract 100 pts"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-tabular text-xs font-bold text-amber-400 w-12 text-center">
                            {p.score}
                          </span>
                          <button
                            onClick={() =>
                              socket.send({
                                type: 'host:adjust_score',
                                playerId: p.id,
                                delta: 100,
                              })
                            }
                            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                            title="Add 100 pts"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() =>
                              socket.send({ type: 'host:kick_player', playerId: p.id })
                            }
                            className="w-7 h-7 rounded-lg hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                            title="Remove player"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CollapsiblePanel>

              {/* 5. Private Room Code & Player Invite (Below Players & Scoreboard, Starts Collapsed) */}
              <CollapsiblePanel
                title="Private Room Code & Invites"
                badge={roomCode}
                defaultOpen={false}
                rightSlot={
                  <button
                    onClick={() => setShowQrModal((v) => !v)}
                    className="text-xs text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" /> {showQrModal ? 'Hide QR' : 'QR'}
                  </button>
                }
              >
                <div className="space-y-3">
                  <div className="bg-[#0B0E14] border border-amber-500/30 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Private Room Code (Hidden on Stage)
                      </div>
                      <div className="font-mono-tabular text-2xl font-extrabold tracking-widest text-amber-400">
                        {roomCode}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => copyText('code', roomCode)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                      >
                        {copiedKey === 'code' ? 'Copied!' : 'Copy'}
                      </button>
                      {onRotateRoomCode && (
                        <button
                          onClick={onRotateRoomCode}
                          disabled={rotatingCode}
                          title="Generate a fresh room code (disconnects current Stage & Players)"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-amber-400/60 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${rotatingCode ? 'animate-spin' : ''}`} />
                          <span>New Code</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {showQrModal && (
                    <div className="bg-white p-3 rounded-xl w-fit mx-auto">
                      <QRCodeSVG value={playerUrl} size={136} />
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                    <div className="bg-[#0B0E14] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-slate-400">Player Join Link (Share in Discord)</div>
                        <div className="font-mono-tabular text-slate-200 truncate">
                          {playerUrl}
                        </div>
                      </div>
                      <button
                        onClick={() => copyText('player', playerUrl)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white shrink-0 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'player' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>

                    <div className="bg-[#0B0E14] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-slate-400">Permanent OBS Stage URL (Never changes)</div>
                        <div className="font-mono-tabular text-slate-200 truncate">
                          {stageUrl}
                        </div>
                      </div>
                      <button
                        onClick={() => copyText('stage', stageUrl)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white shrink-0 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'stage' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                </div>
              </CollapsiblePanel>

              {/* 6. Round Queue (Trivia/Standard only, Starts Collapsed) */}
              {liveState.gameFormat !== 'jeopardy' && (
                <CollapsiblePanel
                  title="Round Queue"
                  badge={`${liveState.allQuestions.length} rounds`}
                  defaultOpen={false}
                >
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {liveState.allQuestions.map((q, idx) => {
                      const isActive =
                        idx === liveState.questionIndex && liveState.phase !== 'lobby';
                      return (
                        <button
                          key={q.id}
                          onClick={() => socket.send({ type: 'host:jump_question', index: idx })}
                          className={`shrink-0 w-52 text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-amber-500/15 border-amber-400'
                              : 'bg-[#0B0E14] border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                            <span className="font-mono-tabular font-bold">
                              #{idx + 1} · {q.mode}
                            </span>
                            <span>{q.points} pts</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-100 line-clamp-2">
                            {q.prompt}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </CollapsiblePanel>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LAYOUT (OBS-STYLE MODULAR STAGE DESIGNER) */}
        {activeTab === 'layout' && (
          <div className="space-y-6">
            {/* Full-Width Stage Layout Editor */}
            <div className="space-y-4">
              <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Stage Layout Editor
                  </h2>
                  <p className="text-xs text-slate-400">
                    Drag modules to position · Drag blue corner handle to scale · Use controls below for precision & presets
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSnapToGrid((s) => !s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                      snapToGrid
                        ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                        : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" /> Snap {snapToGrid ? 'On' : 'Off'}
                  </button>
                  <button
                    onClick={() =>
                      handleApplyLayoutPreset({
                        ...currentLayoutObj,
                        widgets: structuredClone(DEFAULT_WIDGETS),
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Default
                  </button>
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border-2 border-slate-800 shadow-2xl">
                <StageCanvas
                  state={stagePreviewState}
                  editorMode={true}
                  selectedWidgetId={selectedWidgetId}
                  onSelectWidget={setSelectedWidgetId}
                  onUpdateWidget={handleUpdateWidget}
                  snapToGrid={snapToGrid}
                />
              </div>
            </div>

            {/* Layout Inspector, Modules, Saved Presets & Answer Display Below Editor */}
            <div
              className={`grid grid-cols-1 md:grid-cols-2 gap-5 items-start ${
                activeFormat !== 'jeopardy' ? 'xl:grid-cols-4' : 'lg:grid-cols-3'
              }`}
            >
              {/* Selected Widget Precision Inspector */}
              {selectedWidget && (
                <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="text-sm font-bold text-amber-400">
                    {selectedWidget.label}
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-slate-400 flex justify-between">
                        <span>X Position</span>
                        <span className="font-mono-tabular">{selectedWidget.x}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        step={0.5}
                        value={selectedWidget.x}
                        onChange={(e) =>
                          handleUpdateWidget(selectedWidget.id, { x: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 flex justify-between">
                        <span>Y Position</span>
                        <span className="font-mono-tabular">{selectedWidget.y}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={90}
                        step={0.5}
                        value={selectedWidget.y}
                        onChange={(e) =>
                          handleUpdateWidget(selectedWidget.id, { y: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 flex justify-between">
                        <span>Width</span>
                        <span className="font-mono-tabular">{selectedWidget.width}%</span>
                      </span>
                      <input
                        type="range"
                        min={14}
                        max={96}
                        step={0.5}
                        value={selectedWidget.width}
                        onChange={(e) =>
                          handleUpdateWidget(selectedWidget.id, { width: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 flex justify-between">
                        <span>Scale</span>
                        <span className="font-mono-tabular">{selectedWidget.scale.toFixed(2)}x</span>
                      </span>
                      <input
                        type="range"
                        min={0.55}
                        max={1.55}
                        step={0.05}
                        value={selectedWidget.scale}
                        onChange={(e) =>
                          handleUpdateWidget(selectedWidget.id, { scale: Number(e.target.value) })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex gap-1 bg-[#0B0E14] p-1 rounded-lg border border-slate-800">
                      {(['left', 'center', 'right'] as const).map((al) => (
                        <button
                          key={al}
                          onClick={() => handleUpdateWidget(selectedWidget.id, { align: al })}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize cursor-pointer ${
                            selectedWidget.align === al
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-400'
                          }`}
                        >
                          {al}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() =>
                        handleUpdateWidget(selectedWidget.id, {
                          x: Number(((100 - selectedWidget.width) / 2).toFixed(1)),
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      Center X
                    </button>
                  </div>
                </div>
              )}

              {/* Widget Layers List */}
              <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div className="text-sm font-bold text-white">Stage Modules</div>
                <div className="space-y-1.5">
                  {WIDGET_IDS.map((id) => {
                    const w = currentLayoutObj.widgets[id];
                    if (!w) return null;
                    const isSel = selectedWidgetId === id;
                    return (
                      <div
                        key={id}
                        onClick={() => setSelectedWidgetId(id)}
                        className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className="font-semibold truncate">{w.label}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono-tabular text-[11px] text-slate-400">
                            {w.scale.toFixed(2)}x
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateWidget(id, { visible: !w.visible });
                            }}
                            className="text-slate-400 hover:text-white cursor-pointer"
                            title={w.visible ? 'Hide module' : 'Show module'}
                          >
                            {w.visible ? (
                              <Eye className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <EyeOff className="w-4 h-4 text-slate-500" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Saved Layout Presets */}
              <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span>Saved Layouts</span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {layouts.map((preset) => (
                    <div
                      key={preset.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                        currentLayoutObj.id === preset.id
                          ? 'bg-amber-500/15 border-amber-400 text-white'
                          : 'bg-[#0B0E14] border-slate-800 text-slate-300'
                      }`}
                    >
                      <button
                        onClick={() => handleApplyLayoutPreset(preset)}
                        className="flex-1 text-left font-semibold truncate cursor-pointer"
                      >
                        {preset.name}
                      </button>
                      {!preset.isBuiltIn && (
                        <button
                          onClick={() => handleDeleteLayout(preset.id)}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          title="Delete layout"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newLayoutName}
                    onChange={(e) => setNewLayoutName(e.target.value)}
                    placeholder="New layout name"
                    className="flex-1 bg-[#0B0E14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    onClick={handleSaveLayoutPreset}
                    disabled={!newLayoutName.trim()}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Save
                  </button>
                </div>
              </div>

              {/* Choice & Voter Display Arrangement Option (Hidden for Jeopardy) */}
              {activeFormat !== 'jeopardy' && (
                <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <div className="text-sm font-bold text-white">
                    Answer Choices & Voter Display
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    {(
                      [
                        {
                          id: 'grid',
                          title: '2x2 Classic Grid',
                          desc: 'Four tiles in a 2x2 grid · voter badges inside tiles',
                        },
                        {
                          id: 'vertical',
                          title: 'Vertical List',
                          desc: 'Choices stacked vertically · voter icons & names to the right',
                        },
                        {
                          id: 'horizontal',
                          title: 'Horizontal Row',
                          desc: 'Choices side-by-side · voter icons & names underneath',
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => updateArrangement(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          activeArrangement === opt.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-bold">{opt.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DESIGN (GAMESHOW COLOR TEMPLATES) */}
        {activeTab === 'design' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-[#131924] border border-slate-800 rounded-2xl p-5">
                <div className="mb-4">
                  <h2 className="font-display text-lg font-bold text-white">
                    Theme Templates
                  </h2>
                  <p className="text-xs text-slate-400">
                    Choose a color theme or customize tokens on the right and save
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {themes.map((t) => {
                    const isActive = draftTheme.id === t.id;
                    return (
                      <div
                        key={t.id}
                        onClick={() => applyThemeLive(t)}
                        className={`rounded-xl border p-3.5 cursor-pointer transition-all hover:-translate-y-0.5 ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/10'
                            : 'border-slate-800 bg-[#0B0E14] hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2.5">
                          <span className="font-bold text-sm text-white">{t.name}</span>
                          {!t.isBuiltIn && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTheme(t.id);
                              }}
                              className="text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="Delete saved theme"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div
                          style={{
                            background: `linear-gradient(135deg, ${t.stageBg}, ${t.stageBgSecondary})`,
                            borderColor: t.surfaceBorder,
                          }}
                          className="h-14 rounded-lg border p-2 flex items-center justify-between"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              style={{ backgroundColor: t.accentPrimary }}
                              className="w-4 h-4 rounded"
                            />
                            <span
                              style={{ backgroundColor: t.accentSecondary }}
                              className="w-4 h-4 rounded"
                            />
                            {t.choiceColors.map((c, i) => (
                              <span
                                key={i}
                                style={{ backgroundColor: c }}
                                className="w-3 h-3 rounded-sm"
                              />
                            ))}
                          </div>
                          <span style={{ color: t.textPrimary }} className="text-xs font-bold">
                            Aa
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#131924] border border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-300 mb-3">Stage Theme Preview</div>
                <div className="rounded-xl overflow-hidden border border-slate-800">
                  <StageCanvas state={stagePreviewState} editorMode={false} />
                </div>
              </div>
            </div>

            {/* Right Column: Theme Token Customizer */}
            <div className="lg:col-span-5 bg-[#131924] border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Palette className="w-4 h-4 text-amber-400" />
                <span>Modify & Save Theme</span>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Theme Name</label>
                <input
                  type="text"
                  value={draftTheme.name}
                  onChange={(e) => applyThemeLive({ ...draftTheme, name: e.target.value })}
                  className="w-full bg-[#0B0E14] border border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {(
                  [
                    ['stageBg', 'Stage Primary'],
                    ['stageBgSecondary', 'Stage Gradient'],
                    ['surfaceBg', 'Card Surface'],
                    ['surfaceBorder', 'Card Border'],
                    ['textPrimary', 'Primary Text'],
                    ['textMuted', 'Muted Text'],
                    ['accentPrimary', 'Primary Accent'],
                    ['accentSecondary', 'Secondary Accent'],
                  ] as const
                ).map(([field, label]) => (
                  <label
                    key={field}
                    className="bg-[#0B0E14] border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-slate-300 font-medium">{label}</span>
                    <input
                      type="color"
                      value={draftTheme[field]}
                      onChange={(e) =>
                        applyThemeLive({ ...draftTheme, [field]: e.target.value })
                      }
                      className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                    />
                  </label>
                ))}
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-2">Answer Tile Colors (A · B · C · D)</div>
                <div className="grid grid-cols-4 gap-2">
                  {draftTheme.choiceColors.map((col, idx) => (
                    <label
                      key={idx}
                      className="bg-[#0B0E14] border border-slate-800 rounded-xl p-2 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <span className="text-[11px] font-mono-tabular text-slate-400">
                        {['A', 'B', 'C', 'D'][idx]}
                      </span>
                      <input
                        type="color"
                        value={col}
                        onChange={(e) => {
                          const next = [...draftTheme.choiceColors] as [
                            string,
                            string,
                            string,
                            string
                          ];
                          next[idx] = e.target.value;
                          applyThemeLive({ ...draftTheme, choiceColors: next });
                        }}
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-400 mb-1.5">Corner Style</div>
                  <div className="flex gap-1 bg-[#0B0E14] p-1 rounded-xl border border-slate-800">
                    {(['sharp', 'rounded', 'arcade'] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => applyThemeLive({ ...draftTheme, borderRadius: r })}
                        className={`flex-1 py-1.5 rounded-lg capitalize font-semibold cursor-pointer ${
                          draftTheme.borderRadius === r
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1.5">Show Tone</div>
                  <div className="flex gap-1 bg-[#0B0E14] p-1 rounded-xl border border-slate-800">
                    {(['broadcast', 'editorial', 'arcade'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => applyThemeLive({ ...draftTheme, fontStyle: f })}
                        className={`flex-1 py-1.5 rounded-lg capitalize font-semibold cursor-pointer ${
                          draftTheme.fontStyle === f
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                {!draftTheme.isBuiltIn && (
                  <button
                    onClick={() => handleSaveTheme(false)}
                    className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Update Saved Theme
                  </button>
                )}
                <button
                  onClick={() => handleSaveTheme(true)}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save as New Theme
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* SETUP POPUP MODAL */}
      {showSetupModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#131924] border border-slate-700 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 bg-[#0F141E] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-extrabold text-white">
                  Game Setup — {activeTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Load a question pack, import from Google Sheets, or edit questions before starting the game.
                </p>
              </div>
              <button
                onClick={() => setShowSetupModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close setup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 5 Columns: Load Pack & Import Google Sheets */}
              <div className="lg:col-span-5 space-y-5">
                {/* Saved Question Packs */}
                <div className="bg-[#0B0E14] border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">Load Question Pack</span>
                    <span className="text-xs text-slate-400 font-mono-tabular">
                      {filteredPacks.length} packs
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newPackName}
                      onChange={(e) => setNewPackName(e.target.value)}
                      placeholder="Save setup questions as new pack..."
                      className="flex-1 bg-[#131924] border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSetupAsPack}
                      disabled={!newPackName.trim() || setupQuestions.length === 0}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Pack
                    </button>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {filteredPacks.map((pack) => (
                      <div
                        key={pack.id}
                        className="bg-[#131924] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {pack.title}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {pack.questions.length} questions · {pack.subtitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => {
                              setSetupQuestions(structuredClone(pack.questions));
                              setSetupPackTitle(pack.title);
                              setSetupEditingQId(null);
                              flashSaved(`Loaded "${pack.title}" into Setup`);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                          >
                            Load
                          </button>
                          {pack.source !== 'builtin' && (
                            <button
                              type="button"
                              onClick={() => handleDeletePack(pack.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Delete question pack"
                              aria-label={`Delete ${pack.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Import from Google Sheets URL or Paste CSV */}
                <div className="bg-[#0B0E14] border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                      <span>Import from Google Sheets</span>
                    </div>
                    {needsGoogleAuth ? (
                      <button
                        onClick={handleGoogleLogin}
                        disabled={isLoggingIn}
                        className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                      >
                        {isLoggingIn ? 'Signing in...' : 'Private sheet? Sign in'}
                      </button>
                    ) : (
                      <button
                        onClick={logoutGoogle}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                      >
                        Google connected
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Paste any public Google Sheets link (Anyone with the link) — Fetch clears and loads questions automatically.
                  </p>

                  {sheetError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                      {sheetError}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={sheetUrlInput}
                      onChange={(e) => setSheetUrlInput(e.target.value)}
                      placeholder="Paste Google Sheets URL or ID..."
                      className="flex-1 bg-[#131924] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      onClick={handleLoadSpreadsheet}
                      disabled={sheetLoading}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs shrink-0 cursor-pointer"
                    >
                      {sheetLoading ? 'Reading...' : 'Fetch'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      {activeFormat === 'jeopardy'
                        ? 'Columns: Category · Points · Question · Correct'
                        : 'Columns: Category · Question · A · B · C · D · Correct · Points'}
                    </span>
                    <button
                      onClick={() => setShowPasteBox((v) => !v)}
                      className="text-sky-400 hover:text-sky-300 font-semibold shrink-0 ml-2 cursor-pointer"
                    >
                      {showPasteBox ? 'Close CSV Paste' : 'Paste CSV/TSV'}
                    </button>
                  </div>

                  {showPasteBox && (
                    <div className="space-y-2">
                      <textarea
                        rows={3}
                        value={pasteCsvText}
                        onChange={(e) => setPasteCsvText(e.target.value)}
                        placeholder={
                          activeFormat === 'jeopardy'
                            ? 'Category,Points,Question,Correct\nGames,200,What did we just wipe out?,Tomato Town'
                            : 'Category,Question,A,B,C,D,Correct,Points\nInternet,What year did Twitch launch?,2009,2011,2013,2015,B,200'
                        }
                        className="w-full bg-[#131924] border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-slate-200"
                      />
                      <button
                        onClick={handleParsePastedDelimited}
                        className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        Parse Rows
                      </button>
                    </div>
                  )}

                  {rawSheetRows.length > 0 && colMapping && (
                    <div className="bg-[#131924] border border-slate-800 rounded-xl p-3 space-y-2.5">
                      {sheetMeta && (
                        <select
                          value={selectedSheetTab}
                          onChange={(e) => {
                            setSelectedSheetTab(e.target.value);
                            loadTabRows(sheetMeta.spreadsheetId, e.target.value);
                          }}
                          className="w-full bg-[#0B0E14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        >
                          {sheetMeta.sheets.map((s) => (
                            <option key={s.sheetId} value={s.title}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-emerald-400 font-semibold inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Loaded {parsedPreviewQuestions.length} rounds into Setup
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (parsedPreviewQuestions.length === 0) return;
                            const importedTitle = sheetMeta
                              ? `${sheetMeta.title} (${selectedSheetTab})`
                              : 'Imported Sheet Pack';
                            const res = await fetch('/api/presets/packs', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                title: importedTitle,
                                subtitle: `${parsedPreviewQuestions.length} rounds imported`,
                                source: sheetMeta ? 'sheets' : 'custom',
                                sheetTitle: selectedSheetTab || undefined,
                                questions: parsedPreviewQuestions,
                              }),
                            });
                            if (res.ok) {
                              const { pack } = await res.json();
                              onUpdatePresets({ packs: [...packs, pack] });
                              flashSaved('Saved sheet as Question Pack');
                            }
                          }}
                          disabled={parsedPreviewQuestions.length === 0}
                          className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold shrink-0 cursor-pointer"
                        >
                          Save as Pack
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right 7 Columns: Add & Edit Questions */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-[#0B0E14] border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="text-sm font-bold text-white">Add Question</div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <input
                      type="text"
                      value={newQCategory}
                      onChange={(e) => setNewQCategory(e.target.value)}
                      placeholder="Category"
                      className="bg-[#131924] border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      value={newQPoints}
                      onChange={(e) => setNewQPoints(Number(e.target.value) || 200)}
                      placeholder="Points"
                      className="bg-[#131924] border border-slate-700 rounded-lg px-3 py-2 text-white font-mono-tabular"
                    />
                    <select
                      value={newQMode}
                      onChange={(e) => setNewQMode(e.target.value as GameMode)}
                      className="bg-[#131924] border border-slate-700 rounded-lg px-3 py-2 text-white"
                    >
                      <option value="buzzer">Jeopardy</option>
                      <option value="trivia">Trivia (4-Choice)</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={newQPrompt}
                    onChange={(e) => setNewQPrompt(e.target.value)}
                    placeholder="Enter question or clue prompt..."
                    className="w-full bg-[#131924] border border-slate-700 rounded-lg p-2.5 text-sm text-white"
                  />
                  {newQMode === 'trivia' && (
                    <div className="grid grid-cols-2 gap-2">
                      {newQChoices.map((ch, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name="setupNewQCorrect"
                            checked={newQCorrect === idx}
                            onChange={() => setNewQCorrect(idx)}
                            className="accent-emerald-400"
                            title="Correct choice"
                          />
                          <input
                            type="text"
                            value={ch}
                            onChange={(e) => {
                              const copy = [...newQChoices];
                              copy[idx] = e.target.value;
                              setNewQChoices(copy);
                            }}
                            placeholder={`Choice ${['A', 'B', 'C', 'D'][idx]}`}
                            className="w-full bg-[#131924] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newQNote}
                      onChange={(e) => setNewQNote(e.target.value)}
                      placeholder={
                        activeFormat === 'jeopardy'
                          ? 'Correct answer / Host note'
                          : 'Private host note (optional)'
                      }
                      className="flex-1 bg-[#131924] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <button
                      onClick={() => {
                        if (!newQPrompt.trim()) return;
                        const item: QuestionItem = {
                          id: `q-${Date.now().toString(36)}`,
                          mode: newQMode,
                          category: newQCategory.trim() || 'General',
                          prompt: newQPrompt.trim(),
                          choices:
                            newQMode === 'trivia'
                              ? newQChoices.map((c) => c.trim()).filter(Boolean)
                              : [],
                          correctIndex: newQMode === 'trivia' ? newQCorrect : null,
                          points: newQPoints,
                          timeLimitSec: newQTime,
                          hostNote: newQNote.trim() || undefined,
                        };
                        setSetupQuestions((prev) => [...prev, item]);
                        setNewQPrompt('');
                        setNewQChoices(['', '', '', '']);
                        setNewQNote('');
                      }}
                      disabled={!newQPrompt.trim()}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs shrink-0 cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Editable Questions List */}
                <div className="bg-[#0B0E14] border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">
                      Questions in This Game ({setupQuestions.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupQuestions([]);
                        setSetupEditingQId(null);
                      }}
                      disabled={setupQuestions.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 disabled:opacity-40 text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear Questions
                    </button>
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {setupQuestions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                        No questions yet. Load a pack or add questions above.
                      </div>
                    ) : (
                      setupQuestions.map((q, idx) => {
                        const isEditing = setupEditingQId === q.id;
                        return (
                          <div
                            key={q.id}
                            className="bg-[#131924] border border-slate-800 rounded-xl p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] text-slate-400 font-mono-tabular">
                                  #{idx + 1} · {q.category} · {q.points} pts
                                </div>
                                <div className="text-xs font-semibold text-white mt-0.5">
                                  {q.prompt}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() =>
                                    setSetupEditingQId(isEditing ? null : q.id)
                                  }
                                  className="p-1 text-slate-400 hover:text-amber-400 cursor-pointer"
                                  title="Edit question"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() =>
                                    setSetupQuestions((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                                  title="Delete question"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {isEditing && (
                              <div className="pt-2 border-t border-slate-800 space-y-2 text-xs">
                                <textarea
                                  rows={2}
                                  value={q.prompt}
                                  onChange={(e) =>
                                    setSetupQuestions((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, prompt: e.target.value } : item
                                      )
                                    )
                                  }
                                  className="w-full bg-[#0B0E14] border border-slate-700 rounded-lg p-2 text-white"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={q.category}
                                    onChange={(e) =>
                                      setSetupQuestions((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, category: e.target.value } : item
                                        )
                                      )
                                    }
                                    className="bg-[#0B0E14] border border-slate-700 rounded-lg px-2 py-1 text-white"
                                  />
                                  <input
                                    type="number"
                                    value={q.points}
                                    onChange={(e) =>
                                      setSetupQuestions((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? { ...item, points: Number(e.target.value) || 200 }
                                            : item
                                        )
                                      )
                                    }
                                    className="bg-[#0B0E14] border border-slate-700 rounded-lg px-2 py-1 text-white font-mono-tabular"
                                  />
                                </div>
                                {q.mode === 'trivia' && (
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {q.choices.map((ch, cIdx) => (
                                      <div key={cIdx} className="flex items-center gap-1">
                                        {q.mode === 'trivia' && (
                                          <input
                                            type="radio"
                                            name={`setup-correct-${q.id}`}
                                            checked={q.correctIndex === cIdx}
                                            onChange={() =>
                                              setSetupQuestions((prev) =>
                                                prev.map((item, i) =>
                                                  i === idx ? { ...item, correctIndex: cIdx } : item
                                                )
                                              )
                                            }
                                            className="accent-emerald-400"
                                          />
                                        )}
                                        <input
                                          type="text"
                                          value={ch}
                                          onChange={(e) => {
                                            const copy = [...q.choices];
                                            copy[cIdx] = e.target.value;
                                            setSetupQuestions((prev) =>
                                              prev.map((item, i) =>
                                                i === idx ? { ...item, choices: copy } : item
                                              )
                                            );
                                          }}
                                          className="w-full bg-[#0B0E14] border border-slate-700 rounded-lg px-2 py-1 text-white"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                )}
                                <input
                                  type="text"
                                  value={q.hostNote || ''}
                                  onChange={(e) =>
                                    setSetupQuestions((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, hostNote: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder="Answer / Private host note"
                                  className="w-full bg-[#0B0E14] border border-slate-700 rounded-lg px-2 py-1 text-white"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 bg-[#0F141E] flex items-center justify-between gap-4">
              <span className="text-xs text-slate-400 font-mono-tabular">
                {setupQuestions.length} questions ready
              </span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowSetupModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSetupQuestions}
                  disabled={setupSaving || setupQuestions.length === 0}
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{setupSaving ? 'Saving...' : 'Save Questions'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RESET CONFIRMATION MODAL */}
      {showResetConfirmModal && socket && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#131924] border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-extrabold text-white">
                  Are you sure?
                </h3>
              </div>
              <button
                onClick={() => setShowResetConfirmModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-6 py-5 text-sm text-slate-300 leading-relaxed">
              Resetting will clear all player scores and return the show back to the lobby.
            </div>
            <div className="px-6 py-4 border-t border-slate-800 bg-[#0F141E] flex items-center justify-end gap-3">
              <button
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  socket.send({ type: 'host:reset_lobby' });
                  setShowResetConfirmModal(false);
                }}
                className="px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Yes, Reset Game</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
