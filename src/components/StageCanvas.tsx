import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Hand,
  Sparkles,
  Trophy,
  Users,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  PublicRoomState,
  ShowTheme,
  StageWidgetConfig,
  StageWidgetId,
} from '../shared/types';

interface StageCanvasProps {
  state: PublicRoomState;
  editorMode?: boolean;
  selectedWidgetId?: StageWidgetId | null;
  onSelectWidget?: (id: StageWidgetId) => void;
  onUpdateWidget?: (id: StageWidgetId, patch: Partial<StageWidgetConfig>) => void;
  snapToGrid?: boolean;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

function getRadiusClass(radius: ShowTheme['borderRadius'], size: 'sm' | 'md' | 'lg' = 'md') {
  if (radius === 'sharp') {
    return size === 'lg' ? 'rounded-md' : 'rounded-sm';
  }
  if (radius === 'arcade') {
    return size === 'lg' ? 'rounded-3xl' : 'rounded-2xl';
  }
  return size === 'lg' ? 'rounded-2xl' : 'rounded-xl';
}

function getDisplayFontClass(fontStyle: ShowTheme['fontStyle']) {
  if (fontStyle === 'editorial') return 'font-display tracking-tight';
  if (fontStyle === 'arcade') return 'font-display tracking-wide';
  return 'font-display tracking-tight';
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  state,
  editorMode = false,
  selectedWidgetId = null,
  onSelectWidget,
  onUpdateWidget,
  snapToGrid = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x50: boolean; y50: boolean }>({
    x50: false,
    y50: false,
  });
  const [confettiBurst, setConfettiBurst] = useState<number>(0);

  const gameIdentity = `${state.gameFormat}::${state.showTitle}`;
  const prevGameIdentityRef = useRef<string>(gameIdentity);
  const [wipeEvent, setWipeEvent] = useState<{
    id: number;
    title: string;
    format: PublicRoomState['gameFormat'];
  } | null>(null);

  useEffect(() => {
    if (state.confettiCounter > 0) {
      setConfettiBurst(state.confettiCounter);
    }
  }, [state.confettiCounter]);

  useEffect(() => {
    if (editorMode) {
      prevGameIdentityRef.current = gameIdentity;
      return;
    }
    if (prevGameIdentityRef.current !== gameIdentity) {
      prevGameIdentityRef.current = gameIdentity;
      const id = Date.now();
      setWipeEvent({ id, title: state.showTitle, format: state.gameFormat });
      const timer = window.setTimeout(() => {
        setWipeEvent((curr) => (curr?.id === id ? null : curr));
      }, 2350);
      return () => window.clearTimeout(timer);
    }
  }, [gameIdentity, editorMode, state.showTitle, state.gameFormat]);

  const { theme, layout } = state;
  const radiusLg = getRadiusClass(theme.borderRadius, 'lg');
  const radiusMd = getRadiusClass(theme.borderRadius, 'md');
  const displayFont = getDisplayFontClass(theme.fontStyle);

  const sortedPlayers = useMemo(() => {
    return [...state.players].sort((a, b) => b.score - a.score);
  }, [state.players]);

  const buzzWinner = useMemo(
    () => state.players.find((p) => p.id === state.buzzWinnerId) || null,
    [state.players, state.buzzWinnerId]
  );

  // Dragging & Resizing logic for Layout Designer
  const startDrag = (e: React.PointerEvent, widget: StageWidgetConfig) => {
    if (!editorMode || !onUpdateWidget || !containerRef.current) return;
    e.stopPropagation();
    onSelectWidget?.(widget.id);

    const rect = containerRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = widget.x;
    const origY = widget.y;

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;

      let nextX = Math.max(0, Math.min(100 - widget.width, origX + dxPct));
      let nextY = Math.max(0, Math.min(92, origY + dyPct));

      if (snapToGrid) {
        nextX = Math.round(nextX);
        nextY = Math.round(nextY);
      }

      const centerPct = nextX + widget.width / 2;
      const x50 = Math.abs(centerPct - 50) < 1.6;
      const y50 = Math.abs(nextY - 50) < 1.6;
      if (x50) nextX = Number((50 - widget.width / 2).toFixed(1));
      if (y50) nextY = 50;
      setSnapGuides({ x50, y50 });

      onUpdateWidget(widget.id, {
        x: Number(nextX.toFixed(1)),
        y: Number(nextY.toFixed(1)),
      });
    };

    const handleUp = () => {
      setSnapGuides({ x50: false, y50: false });
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startResize = (
    e: React.PointerEvent,
    widget: StageWidgetConfig,
    mode: 'width' | 'scale'
  ) => {
    if (!editorMode || !onUpdateWidget || !containerRef.current) return;
    e.stopPropagation();
    const rect = containerRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = widget.width;
    const origScale = widget.scale;

    const handleMove = (ev: PointerEvent) => {
      if (mode === 'width') {
        const dxPct = ((ev.clientX - startX) / rect.width) * 100;
        const maxW = 100 - widget.x;
        let nextW = Math.max(14, Math.min(maxW, origW + dxPct));
        if (snapToGrid) nextW = Math.round(nextW);
        onUpdateWidget(widget.id, { width: Number(nextW.toFixed(1)) });
      } else {
        const delta = ((ev.clientX - startX) + (ev.clientY - startY)) / 240;
        const nextScale = Math.max(0.55, Math.min(1.55, origScale + delta));
        onUpdateWidget(widget.id, { scale: Number(nextScale.toFixed(2)) });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const renderWidgetWrapper = (
    id: StageWidgetId,
    content: React.ReactNode,
    options?: { showWhenPhase?: boolean }
  ) => {
    const cfg = layout.widgets[id];
    if (!cfg) return null;
    if (!editorMode && (!cfg.visible || options?.showWhenPhase === false)) {
      return null;
    }
    const isSelected = editorMode && selectedWidgetId === id;
    const isHiddenInShow = editorMode && !cfg.visible;

    const alignClass =
      cfg.align === 'center'
        ? 'text-center items-center'
        : cfg.align === 'right'
        ? 'text-right items-end'
        : 'text-left items-start';

    return (
      <div
        key={id}
        onPointerDown={(e) => startDrag(e, cfg)}
        onClick={(e) => {
          if (editorMode) {
            e.stopPropagation();
            onSelectWidget?.(id);
          }
        }}
        style={{
          left: `${cfg.x}%`,
          top: `${cfg.y}%`,
          width: `${cfg.width}%`,
          zIndex: isSelected ? 60 : cfg.zIndex,
          transform: `scale(${cfg.scale})`,
          transformOrigin:
            cfg.align === 'center'
              ? 'top center'
              : cfg.align === 'right'
              ? 'top right'
              : 'top left',
        }}
        className={`absolute flex flex-col ${alignClass} transition-shadow duration-150 ${
          editorMode
            ? `cursor-grab active:cursor-grabbing select-none ${
                isSelected
                  ? 'ring-2 ring-amber-400 shadow-[0_0_0_4px_rgba(245,158,11,0.2)]'
                  : 'ring-1 ring-white/20 hover:ring-amber-300/70'
              }`
            : ''
        }`}
      >
        {editorMode && (
          <>
            <div
              className={`-top-6 left-0 absolute flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono-tabular font-semibold rounded pointer-events-none whitespace-nowrap ${
                isSelected
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900/90 text-slate-200 border border-white/15'
              }`}
            >
              <span>{cfg.label}</span>
              <span className="opacity-70">·</span>
              <span>{cfg.scale.toFixed(2)}x</span>
              {!cfg.visible && <span className="text-rose-400">· Hidden</span>}
            </div>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectWidget?.(id);
                onUpdateWidget?.(id, { visible: !cfg.visible });
              }}
              title={cfg.visible ? 'Hide element on stage' : 'Show element on stage'}
              aria-label={cfg.visible ? `Hide ${cfg.label}` : `Show ${cfg.label}`}
              className={`top-1.5 right-1.5 z-20 absolute w-7 h-7 rounded-lg border flex items-center justify-center shadow-md transition-colors cursor-pointer ${
                cfg.visible
                  ? 'bg-slate-950/90 hover:bg-slate-900 border-white/25 text-emerald-400'
                  : 'bg-rose-950/90 hover:bg-rose-900 border-rose-400/50 text-rose-300'
              }`}
            >
              {cfg.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          </>
        )}

        <div className={`w-full ${isHiddenInShow ? 'opacity-35 grayscale' : ''}`}>{content}</div>

        {editorMode && isSelected && (
          <>
            <div
              onPointerDown={(e) => startResize(e, cfg, 'width')}
              title="Drag to resize width"
              className="absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-8 rounded-full bg-amber-400 border-2 border-slate-950 cursor-ew-resize shadow-md"
            />
            <div
              onPointerDown={(e) => startResize(e, cfg, 'scale')}
              title="Drag to scale size"
              className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-sky-400 border-2 border-slate-950 cursor-nwse-resize shadow-md"
            />
          </>
        )}
      </div>
    );
  };

  const q = state.currentQuestion;
  const isLeaderboardPhase = state.phase === 'leaderboard' || state.phase === 'ended';
  const isJeopardy = state.gameFormat === 'jeopardy';
  const arrangement = state.answerArrangement || 'grid';

  const jeopardyColumns = useMemo(() => {
    const map = new Map<string, typeof state.jeopardyBoard>();
    for (const tile of state.jeopardyBoard || []) {
      const cat = tile.category || 'GENERAL';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(tile);
    }
    const cols = Array.from(map.entries())
      .slice(0, 6)
      .map(([category, tiles]) => ({
        category,
        tiles: [...tiles].sort((a, b) => a.points - b.points),
      }));
    return cols;
  }, [state.jeopardyBoard]);

  const jeopardyMaxRows = useMemo(() => {
    if (jeopardyColumns.length === 0) return 5;
    return Math.max(5, ...jeopardyColumns.map((c) => c.tiles.length));
  }, [jeopardyColumns]);

  const podiumPlayers = useMemo(() => {
    return [...state.players].sort((a, b) => a.joinedAt - b.joinedAt);
  }, [state.players]);

  return (
    <div
      ref={containerRef}
      onClick={() => editorMode && onSelectWidget?.('question')}
      style={{
        background: `radial-gradient(circle at 20% 10%, rgba(255,255,255,0.03) 0%, transparent 45%), radial-gradient(circle at 82% 18%, rgba(255,255,255,0.02) 0%, transparent 45%), linear-gradient(155deg, ${theme.stageBg} 0%, ${theme.stageBgSecondary} 100%)`,
        color: theme.textPrimary,
      }}
      className="relative w-full aspect-video overflow-hidden select-none shadow-2xl"
    >
      {editorMode ? (
        <div className="absolute inset-0 stage-grid-overlay pointer-events-none" />
      ) : (
        <motion.div
          animate={{ opacity: [0.15, 0.35, 0.15], scale: [1, 1.04, 1] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(ellipse at 50% 0%, rgba(255, 255, 255, 0.05), transparent 65%)',
          }}
        />
      )}

      {isJeopardy && (
        <div
          style={{ borderColor: `${theme.surfaceBorder}AA` }}
          className="absolute inset-2.5 rounded-xl border pointer-events-none"
        />
      )}

      {/* Broadcast Wipe Transition when Switching Between Games */}
      <AnimatePresence mode="wait">
        {wipeEvent && !editorMode && (
          <motion.div
            key={`wipe-${wipeEvent.id}`}
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 z-[70] pointer-events-none overflow-hidden"
          >
            {/* Full-bleed Studio Stinger Curtain */}
            <motion.div
              initial={{ x: '-115%' }}
              animate={{ x: ['-115%', '0%', '0%', '115%'] }}
              transition={{
                duration: 2.2,
                times: [0, 0.28, 0.72, 1],
                ease: [0.65, 0, 0.35, 1],
              }}
              onAnimationComplete={() => {
                setWipeEvent((curr) => (curr?.id === wipeEvent.id ? null : curr));
              }}
              style={{
                background: `linear-gradient(135deg, ${theme.stageBgSecondary} 0%, ${theme.surfaceBg} 50%, ${theme.stageBg} 100%)`,
                boxShadow: '0 0 90px rgba(0,0,0,0.95)',
              }}
              className="absolute inset-0 w-full h-full flex items-center justify-center border-l-2 border-r-2 border-white/10"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  scale: [0.94, 1, 1.01, 1.03],
                }}
                transition={{
                  duration: 2.2,
                  times: [0, 0.24, 0.72, 0.96],
                  ease: 'easeInOut',
                }}
                className="text-center px-8 space-y-3"
              >
                <div
                  className="text-xs md:text-sm font-extrabold uppercase tracking-[0.35em]"
                  style={{ color: theme.accentPrimary }}
                >
                  {wipeEvent.format === 'jeopardy' ? 'Now Entering Board' : 'Now Starting Show'}
                </div>
                <div
                  className={`text-3xl md:text-6xl font-black uppercase tracking-tight drop-shadow-2xl ${displayFont}`}
                  style={{ color: theme.textPrimary }}
                >
                  {wipeEvent.title}
                </div>
                <div
                  className="h-1 w-28 mx-auto rounded-full opacity-90"
                  style={{ backgroundColor: theme.accentPrimary }}
                />
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {editorMode && snapGuides.x50 && (
        <div className="absolute inset-y-0 left-1/2 w-px bg-amber-400/90 z-50 pointer-events-none" />
      )}
      {editorMode && snapGuides.y50 && (
        <div className="absolute inset-x-0 top-1/2 h-px bg-amber-400/90 z-50 pointer-events-none" />
      )}

      {/* Confetti Celebration */}
      <AnimatePresence>
        {confettiBurst > 0 && !editorMode && (
          <motion.div
            key={confettiBurst}
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 3.4, ease: 'easeOut' }}
            className="absolute inset-0 pointer-events-none z-50 overflow-hidden"
          >
            {Array.from({ length: 28 }).map((_, i) => {
              const left = `${(i * 37) % 100}%`;
              const delay = (i % 7) * 0.08;
              const color =
                i % 3 === 0
                  ? theme.accentPrimary
                  : i % 3 === 1
                  ? theme.accentSecondary
                  : theme.choiceColors[i % 4];
              return (
                <motion.div
                  key={i}
                  initial={{ y: '-8%', x: 0, rotate: 0, scale: 1 }}
                  animate={{
                    y: '110%',
                    x: (i % 2 === 0 ? 1 : -1) * ((i * 19) % 80),
                    rotate: 360 + i * 45,
                  }}
                  transition={{ duration: 2.6 + (i % 4) * 0.3, delay, ease: 'easeIn' }}
                  style={{ left, backgroundColor: color }}
                  className="absolute top-0 w-3 h-3 rounded-sm"
                />
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. HEADER WIDGET (No Room Code Shown!) */}
      {renderWidgetWrapper(
        'header',
        <div
          style={{
            backgroundColor: `${theme.surfaceBg}E6`,
            borderColor: theme.surfaceBorder,
          }}
          className={`w-full border backdrop-blur-md px-5 py-3 flex items-center justify-between gap-4 shadow-lg ${radiusMd}`}
        >
          <div className="min-w-0">
            <div
              className={`text-xl md:text-2xl font-extrabold truncate ${displayFont}`}
              style={{ color: theme.textPrimary }}
            >
              {state.showTitle}
            </div>
            <div
              className="flex items-center gap-2 text-xs md:text-sm font-medium mt-0.5"
              style={{ color: theme.textMuted }}
            >
              <span>
                {state.phase === 'lobby'
                  ? 'Pre-Show Lobby'
                  : state.phase === 'board'
                  ? 'Jeopardy Board'
                  : state.phase === 'ended'
                  ? 'Final Results'
                  : `Round ${state.questionIndex + 1} of ${Math.max(1, state.totalQuestions)}`}
              </span>
              {q && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: theme.accentPrimary }} className="font-semibold">
                    {q.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">
                    {q.mode === 'buzzer' ? 'Speed Buzzer' : 'Trivia'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="text-right shrink-0">
            <div
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: theme.textMuted }}
            >
              Contestants
            </div>
            <div
              className="font-mono-tabular text-xl md:text-2xl font-bold"
              style={{ color: theme.accentSecondary }}
            >
              {state.players.length}/{state.maxPlayers}
            </div>
          </div>
        </div>
      )}

      {/* 2. TIMER WIDGET */}
      {renderWidgetWrapper(
        'timer',
        <div
          style={{
            backgroundColor: `${theme.surfaceBg}EB`,
            borderColor:
              state.timeRemaining <= 5 && state.phase === 'question'
                ? '#EF4444'
                : theme.surfaceBorder,
          }}
          className={`w-full border backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg ${radiusMd}`}
        >
          <div className="flex items-center gap-2">
            <Clock
              className="w-4 h-4 shrink-0"
              style={{
                color:
                  state.timeRemaining <= 5 && state.phase === 'question'
                    ? '#EF4444'
                    : theme.accentSecondary,
              }}
            />
            <div className="text-left">
              <div className="text-[10px] font-medium" style={{ color: theme.textMuted }}>
                {state.timerPaused
                  ? 'Paused'
                  : state.phase === 'voting'
                  ? 'Voting'
                  : state.phase === 'question'
                  ? 'Time Left'
                  : 'Status'}
              </div>
              <div className="text-xs font-semibold capitalize" style={{ color: theme.textPrimary }}>
                {state.phase === 'lobby' ? 'Waiting' : state.phase}
              </div>
            </div>
          </div>

          <motion.div
            key={state.timeRemaining}
            initial={state.timeRemaining <= 5 && state.timeRemaining > 0 ? { scale: 1.18 } : false}
            animate={{ scale: 1 }}
            transition={{ duration: 0.18 }}
            className="font-mono-tabular text-xl md:text-2xl font-bold"
            style={{
              color:
                state.timeRemaining <= 5 && state.timeRemaining > 0
                  ? '#F87171'
                  : theme.accentPrimary,
            }}
          >
            {state.phase === 'question' || state.phase === 'voting'
              ? `${state.timeRemaining}s`
              : state.autoAdvance && state.autoAdvanceCountdown > 0
              ? `${state.autoAdvanceCountdown}s`
              : '--'}
          </motion.div>
        </div>,
        {
          showWhenPhase: isJeopardy
            ? state.phase === 'question' || state.phase === 'voting' || state.phase === 'reveal'
            : true,
        }
      )}

      {/* 3. QUESTION / PROMPT WIDGET */}
      {renderWidgetWrapper(
        'question',
        <AnimatePresence mode="wait">
          {state.phase === 'lobby' ? (
            <motion.div
              key="lobby-prompt"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: theme.surfaceBorder,
              }}
              className={`w-full border backdrop-blur-md p-6 md:p-8 shadow-xl ${
                isJeopardy ? 'text-center' : ''
              } ${radiusLg}`}
            >
              <div
                className="text-xs font-semibold uppercase tracking-wider mb-2"
                style={{ color: theme.accentSecondary }}
              >
                Live Multiplayer Stage
              </div>
              <h2
                className={`text-2xl md:text-4xl font-extrabold leading-tight ${displayFont}`}
                style={{ color: theme.textPrimary, textWrap: 'balance' }}
              >
                {isJeopardy ? state.showTitle : 'Players are joining the show!'}
              </h2>
              <p className="mt-2.5 text-sm md:text-base" style={{ color: theme.textMuted }}>
                {isJeopardy
                  ? state.players.length === 0
                    ? 'Waiting for contestants to join on phone or computer.'
                    : `${state.players.length} of ${state.maxPlayers} contestants ready`
                  : 'Use the private invite link shared by the Host to enter on phone or computer.'}
              </p>
            </motion.div>
          ) : isLeaderboardPhase ? (
            <motion.div
              key="lb-header-prompt"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: theme.surfaceBorder,
              }}
              className={`w-full border backdrop-blur-md px-6 py-4 shadow-xl flex items-center justify-between ${radiusLg}`}
            >
              <div>
                <div
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: theme.accentPrimary }}
                >
                  {state.phase === 'ended' ? 'Show Finale' : 'Intermission'}
                </div>
                <h2 className={`text-2xl md:text-3xl font-extrabold ${displayFont}`}>
                  {state.phase === 'ended' ? 'Final Showdown Podium' : 'Current Standings'}
                </h2>
              </div>
              <Trophy className="w-9 h-9" style={{ color: theme.accentPrimary }} />
            </motion.div>
          ) : isJeopardy ? (
            <motion.div
              key={`jep-clue-${q?.id || 'empty'}-${state.phase}`}
              initial={!editorMode ? { opacity: 0, scale: 0.84, y: 12 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={!editorMode ? { opacity: 0, scale: 0.92 } : undefined}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backgroundColor: theme.surfaceBg,
                borderColor: buzzWinner ? buzzWinner.color : theme.surfaceBorder,
                boxShadow: buzzWinner
                  ? `0 22px 55px rgba(0,0,0,0.7), 0 0 32px ${buzzWinner.color}38`
                  : '0 22px 50px rgba(0,0,0,0.65)',
              }}
              className={`relative overflow-hidden w-full border-[3px] p-6 md:p-8 text-center flex flex-col items-center gap-10 transition-colors duration-200 ${radiusLg}`}
            >
              <div className="flex items-center justify-center gap-3 flex-wrap">
                <span
                  className="text-xs md:text-sm font-extrabold uppercase tracking-widest"
                  style={{ color: theme.textMuted }}
                >
                  {q?.category || 'CATEGORY'}
                </span>
                <span style={{ color: theme.surfaceBorder }}>·</span>
                <span
                  className="font-mono-tabular text-lg md:text-2xl font-black drop-shadow"
                  style={{ color: theme.accentPrimary }}
                >
                  {(q?.points || 200).toLocaleString()}
                </span>
              </div>

              <h2
                className={`text-xl md:text-4xl font-extrabold leading-snug max-w-4xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)] ${displayFont}`}
                style={{ color: theme.textPrimary, textWrap: 'balance' }}
              >
                {q?.prompt || 'Select a clue from the board to begin.'}
              </h2>

              {q && (state.phase === 'question' || state.phase === 'voting') && (
                <div className="absolute inset-x-0 bottom-0 h-2 bg-black/40 overflow-hidden rounded-b-xl">
                  <motion.div
                    initial={false}
                    animate={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (state.timeRemaining / Math.max(1, q.timeLimitSec)) * 100)
                      )}%`,
                    }}
                    transition={{ duration: 0.45, ease: 'linear' }}
                    style={{
                      backgroundColor:
                        state.timeRemaining <= 5 ? '#EF4444' : theme.accentPrimary,
                      boxShadow: `0 0 12px ${state.timeRemaining <= 5 ? '#EF4444' : theme.accentPrimary}`,
                    }}
                    className="h-full"
                  />
                </div>
              )}

              {state.phase === 'reveal' && q?.revealedAnswerText ? (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    backgroundColor: 'rgba(0,0,0,0.45)',
                    borderColor: theme.accentPrimary,
                  }}
                  className="w-full max-w-2xl border-2 rounded-xl px-5 py-3.5 space-y-2"
                >
                  <div
                    className="text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: theme.textMuted }}
                  >
                    Correct Response
                  </div>
                  <div
                    className={`text-lg md:text-2xl font-extrabold ${displayFont}`}
                    style={{ color: theme.accentPrimary }}
                  >
                    {q.revealedAnswerText}
                  </div>
                  {buzzWinner && buzzWinner.roundPoints > 0 && (
                    <motion.div
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-sm font-extrabold"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {buzzWinner.name} +{buzzWinner.roundPoints.toLocaleString()}
                      </span>
                    </motion.div>
                  )}
                </motion.div>
              ) : q?.mode === 'buzzer' ? (
                <motion.div
                  key={buzzWinner ? `winner-${buzzWinner.id}` : 'armed'}
                  initial={{ scale: 0.94, opacity: 0.7 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                  style={{
                    backgroundColor: buzzWinner ? `${buzzWinner.color}28` : 'rgba(0,0,0,0.32)',
                    borderColor: buzzWinner ? buzzWinner.color : `${theme.surfaceBorder}99`,
                  }}
                  className="w-full max-w-xl border-2 rounded-xl px-5 py-3 flex items-center justify-center gap-3"
                >
                  {buzzWinner ? (
                    <>
                      <span className="text-2xl">{buzzWinner.avatar}</span>
                      <span
                        className={`text-lg md:text-2xl font-extrabold ${displayFont}`}
                        style={{ color: buzzWinner.color }}
                      >
                        {buzzWinner.name} buzzed in!
                      </span>
                    </>
                  ) : (
                    <>
                      <Hand className="w-5 h-5 animate-pulse" style={{ color: theme.accentPrimary }} />
                      <span className="text-sm md:text-base font-bold" style={{ color: theme.textMuted }}>
                        Buzzers Armed — Buzz in to answer
                      </span>
                    </>
                  )}
                </motion.div>
              ) : null}
            </motion.div>
          ) : (
            <motion.div
              key={q?.id || 'empty-q'}
              initial={!editorMode ? { opacity: 0, y: 14, scale: 0.97 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={!editorMode ? { opacity: 0, y: -12, scale: 0.98 } : undefined}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backgroundColor: `${theme.surfaceBg}F0`,
                borderColor: theme.surfaceBorder,
              }}
              className={`relative overflow-hidden w-full border backdrop-blur-md p-5 md:p-6 shadow-xl ${radiusLg}`}
            >
              <div className="flex items-center justify-between gap-4 mb-2">
                <span
                  className="text-xs md:text-sm font-semibold"
                  style={{ color: theme.accentPrimary }}
                >
                  {q ? `${q.category} · ${q.points} pts` : 'Question Preview'}
                </span>
                {q && (
                  <span className="text-xs font-medium" style={{ color: theme.textMuted }}>
                    {state.players.filter((p) => p.hasAnswered).length} / {state.players.length} locked in
                  </span>
                )}
              </div>
              <h2
                className={`text-xl md:text-3xl font-extrabold leading-snug ${displayFont}`}
                style={{ color: theme.textPrimary, textWrap: 'balance' }}
              >
                {q?.prompt || 'Question appears here when the Host starts a round.'}
              </h2>
              {q && (state.phase === 'question' || state.phase === 'voting') && (
                <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                  <motion.div
                    initial={false}
                    animate={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (state.timeRemaining / Math.max(1, q.timeLimitSec)) * 100)
                      )}%`,
                    }}
                    transition={{ duration: 0.45, ease: 'linear' }}
                    style={{
                      backgroundColor:
                        state.timeRemaining <= 5 ? '#EF4444' : theme.accentPrimary,
                    }}
                    className="h-full"
                  />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        {
          showWhenPhase: isJeopardy
            ? state.phase !== 'board' && !isLeaderboardPhase
            : !isLeaderboardPhase,
        }
      )}

      {/* 4. ANSWERS / JEOPARDY 6x5 BOARD / BUZZER STAGE WIDGET */}
      {renderWidgetWrapper(
        'answers',
        <AnimatePresence mode="wait">
          {isJeopardy && state.phase === 'board' && (
            <motion.div
              key="jeopardy-board-grid"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backgroundColor: '#080405',
                borderColor: theme.surfaceBorder,
              }}
              className="w-full border-[3px] rounded-md p-[3px] shadow-[0_18px_45px_rgba(0,0,0,0.7)]"
            >
              <div
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, jeopardyColumns.length || 6)}, minmax(0, 1fr))`,
                }}
                className="grid gap-[3px] bg-[#080405]"
              >
                {/* Category Header Row */}
                {(jeopardyColumns.length > 0
                  ? jeopardyColumns
                  : [
                      { category: 'CATEGORY 1', tiles: [] },
                      { category: 'CATEGORY 2', tiles: [] },
                      { category: 'CATEGORY 3', tiles: [] },
                      { category: 'CATEGORY 4', tiles: [] },
                      { category: 'CATEGORY 5', tiles: [] },
                      { category: 'CATEGORY 6', tiles: [] },
                    ]
                ).map((col, colIdx) => (
                  <div
                    key={`cat-${colIdx}-${col.category}`}
                    style={{ backgroundColor: theme.surfaceBg }}
                    className="h-11 md:h-14 px-2 flex items-center justify-center text-center"
                  >
                    <span
                      style={{ color: theme.textPrimary }}
                      className={`text-[10px] md:text-sm font-black uppercase tracking-wide leading-tight drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)] line-clamp-2 ${displayFont}`}
                    >
                      {col.category}
                    </span>
                  </div>
                ))}

                {/* 5 Point Value Rows */}
                {Array.from({ length: jeopardyMaxRows }).map((_, rowIdx) =>
                  (jeopardyColumns.length > 0
                    ? jeopardyColumns
                    : Array.from({ length: 6 }).map((__, ci) => ({
                        category: `CAT ${ci + 1}`,
                        tiles: [],
                      }))
                  ).map((col, colIdx) => {
                    const tile = col.tiles[rowIdx];
                    const isBlank = !tile || tile.completed;
                    return (
                      <div
                        key={`cell-${colIdx}-${rowIdx}-${tile?.id || 'empty'}`}
                        style={{ backgroundColor: theme.surfaceBg }}
                        className="h-10 md:h-[52px] flex items-center justify-center overflow-hidden"
                      >
                        <AnimatePresence>
                          {!isBlank && tile && (
                            <motion.span
                              initial={!editorMode ? { opacity: 0, scale: 0.82 } : false}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.7 }}
                              transition={{
                                duration: 0.25,
                                delay: editorMode ? 0 : Math.min(0.32, colIdx * 0.03 + rowIdx * 0.02),
                              }}
                              style={{ color: theme.accentPrimary }}
                              className="font-mono-tabular text-base md:text-2xl font-black drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]"
                            >
                              {tile.points.toLocaleString()}
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}

          {state.phase === 'lobby' && (
            <motion.div
              key="lobby-ready-grid"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                backgroundColor: `${theme.surfaceBg}D9`,
                borderColor: theme.surfaceBorder,
              }}
              className={`w-full border p-5 backdrop-blur-md ${radiusLg}`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
                  Contestants Ready ({state.players.length}/{state.maxPlayers})
                </div>
                <div className="text-xs" style={{ color: theme.textMuted }}>
                  {state.allowLateJoin ? 'Late join open' : 'Room locked'}
                </div>
              </div>
              {state.players.length === 0 ? (
                <div
                  className="py-8 text-center text-sm border border-dashed rounded-xl"
                  style={{ borderColor: theme.surfaceBorder, color: theme.textMuted }}
                >
                  Waiting for contestants to connect
                </div>
              ) : (
                <div className="grid grid-cols-3 md:grid-cols-4 gap-2.5">
                  {state.players.map((p) => (
                    <motion.div
                      key={p.id}
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                      style={{
                        backgroundColor: `${p.color}1C`,
                        borderColor: `${p.color}66`,
                      }}
                      className={`border px-3 py-2 flex items-center gap-2 ${radiusMd}`}
                    >
                      <span className="text-lg">{p.avatar}</span>
                      <span className="text-xs md:text-sm font-semibold truncate">{p.name}</span>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {!isJeopardy && q && q.mode === 'trivia' && !isLeaderboardPhase && state.phase !== 'lobby' && (
            <motion.div
              key={`choices-${q.id}-${arrangement}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className={
                arrangement === 'vertical'
                  ? 'w-full flex flex-col gap-2.5'
                  : arrangement === 'horizontal'
                  ? 'w-full grid grid-cols-2 md:grid-cols-4 gap-3 items-start'
                  : 'w-full grid grid-cols-2 gap-3 md:gap-4'
              }
            >
              {q.choices.map((choice, idx) => {
                const tileColor = theme.choiceColors[idx % 4];
                const isReveal = state.phase === 'reveal';
                const isCorrect = isReveal && q.correctIndex === idx;
                const isDimmed =
                  isReveal && q.mode === 'trivia' && q.correctIndex !== null && !isCorrect;
                const count = q.choiceCounts?.[idx] ?? 0;
                const voters = q.choiceVoters?.[idx] || [];
                const totalAnswers = Math.max(
                  1,
                  (q.choiceCounts || []).reduce((acc, n) => acc + n, 0)
                );
                const pct = isReveal ? Math.round((count / totalAnswers) * 100) : 0;

                if (arrangement === 'vertical') {
                  return (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{
                        opacity: isDimmed ? 0.45 : 1,
                        scale: isCorrect ? 1.015 : 1,
                      }}
                      transition={{ duration: 0.22, delay: idx * 0.04 }}
                      style={{
                        backgroundColor: `${theme.surfaceBg}F2`,
                        borderColor: isCorrect ? theme.accentPrimary : `${tileColor}80`,
                        boxShadow: isCorrect
                          ? `0 0 24px ${theme.accentPrimary}40`
                          : '0 6px 16px rgba(0,0,0,0.2)',
                      }}
                      className={`relative overflow-hidden border-2 px-4 py-3 flex items-center justify-between gap-4 ${radiusMd}`}
                    >
                      {isReveal && (
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                          style={{ backgroundColor: `${tileColor}2E` }}
                          className="absolute inset-y-0 left-0 pointer-events-none"
                        />
                      )}

                      <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                        <div
                          style={{ backgroundColor: tileColor }}
                          className="w-8 h-8 md:w-9 md:h-9 rounded-lg flex items-center justify-center font-mono-tabular font-bold text-white shrink-0 shadow-sm"
                        >
                          {CHOICE_LABELS[idx]}
                        </div>
                        <div className="text-sm md:text-base font-bold leading-snug break-words">
                          {choice}
                        </div>
                        {isCorrect && (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        )}
                      </div>

                      {/* Voter Icons & Names to the Right */}
                      {isReveal && (
                        <div className="relative z-10 flex items-center gap-1.5 flex-wrap justify-end max-w-[45%]">
                          {voters.map((v) => (
                            <motion.div
                              key={v.id}
                              initial={{ scale: 0.7, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              style={{
                                backgroundColor: `${v.color}26`,
                                borderColor: `${v.color}80`,
                              }}
                              className="border px-2 py-0.5 rounded-md flex items-center gap-1 text-xs font-semibold"
                            >
                              <span>{v.avatar}</span>
                              <span className="truncate max-w-[84px]">{v.name}</span>
                            </motion.div>
                          ))}
                          <span className="font-mono-tabular text-xs font-bold pl-1 opacity-80">
                            ({count})
                          </span>
                        </div>
                      )}
                    </motion.div>
                  );
                }

                if (arrangement === 'horizontal') {
                  return (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{
                        opacity: isDimmed ? 0.45 : 1,
                        scale: isCorrect ? 1.02 : 1,
                      }}
                      transition={{ duration: 0.22, delay: idx * 0.04 }}
                      className="flex flex-col gap-2"
                    >
                      <div
                        style={{
                          backgroundColor: `${theme.surfaceBg}F2`,
                          borderColor: isCorrect ? theme.accentPrimary : `${tileColor}80`,
                          boxShadow: isCorrect
                            ? `0 0 24px ${theme.accentPrimary}40`
                            : '0 6px 16px rgba(0,0,0,0.2)',
                        }}
                        className={`relative overflow-hidden border-2 p-3.5 flex flex-col gap-2 min-h-[108px] ${radiusMd}`}
                      >
                        {isReveal && (
                          <motion.div
                            initial={{ height: 0 }}
                            animate={{ height: `${pct}%` }}
                            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                            style={{ backgroundColor: `${tileColor}2E` }}
                            className="absolute inset-x-0 bottom-0 pointer-events-none"
                          />
                        )}
                        <div className="relative z-10 flex items-center justify-between">
                          <span
                            style={{ backgroundColor: tileColor }}
                            className="w-7 h-7 rounded-lg flex items-center justify-center font-mono-tabular text-xs font-bold text-white"
                          >
                            {CHOICE_LABELS[idx]}
                          </span>
                          {isReveal && (
                            <div className="flex items-center gap-1 font-mono-tabular text-xs font-bold">
                              {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                              <span>{count}</span>
                            </div>
                          )}
                        </div>
                        <div className="relative z-10 text-sm font-bold leading-snug break-words">
                          {choice}
                        </div>
                      </div>

                      {/* Voter Names Underneath Each Horizontal Choice */}
                      {isReveal && voters.length > 0 && (
                        <div className="flex flex-col gap-1 px-1">
                          {voters.map((v) => (
                            <motion.div
                              key={v.id}
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              style={{
                                backgroundColor: `${v.color}22`,
                                borderColor: `${v.color}66`,
                              }}
                              className="border px-2 py-1 rounded-lg flex items-center gap-1.5 text-xs font-semibold"
                            >
                              <span>{v.avatar}</span>
                              <span className="truncate">{v.name}</span>
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  );
                }

                // Classic 2x2 Grid
                return (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{
                      opacity: isDimmed ? 0.42 : 1,
                      scale: isCorrect ? 1.02 : 1,
                    }}
                    transition={{ duration: 0.22, delay: idx * 0.04 }}
                    style={{
                      backgroundColor: `${theme.surfaceBg}F2`,
                      borderColor: isCorrect ? theme.accentPrimary : `${tileColor}80`,
                      boxShadow: isCorrect
                        ? `0 0 28px ${theme.accentPrimary}45`
                        : '0 8px 20px rgba(0,0,0,0.22)',
                    }}
                    className={`relative overflow-hidden border-2 p-3.5 md:p-4 flex flex-col gap-2 ${radiusMd}`}
                  >
                    {isReveal && (
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        style={{ backgroundColor: `${tileColor}33` }}
                        className="absolute inset-y-0 left-0 pointer-events-none"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-3">
                      <div
                        style={{ backgroundColor: tileColor }}
                        className="w-8 h-8 md:w-10 md:h-10 rounded-lg flex items-center justify-center font-mono-tabular font-bold text-white shrink-0 shadow-sm"
                      >
                        {CHOICE_LABELS[idx]}
                      </div>
                      <div className="flex-1 min-w-0 text-sm md:text-lg font-bold leading-snug break-words">
                        {choice}
                      </div>
                      {isReveal && (
                        <div className="flex items-center gap-1.5 font-mono-tabular text-xs md:text-sm font-bold shrink-0">
                          {isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                          <span>{count}</span>
                        </div>
                      )}
                    </div>
                    {isReveal && voters.length > 0 && (
                      <div className="relative z-10 flex flex-wrap gap-1 pt-1">
                        {voters.map((v) => (
                          <span
                            key={v.id}
                            style={{
                              backgroundColor: `${v.color}24`,
                              borderColor: `${v.color}66`,
                            }}
                            className="border px-1.5 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <span>{v.avatar}</span>
                            <span>{v.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {!isJeopardy && q && q.mode === 'buzzer' && !isLeaderboardPhase && state.phase !== 'lobby' && (
            <motion.div
              key={`buzzer-stage-${state.buzzWinnerId || 'open'}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                backgroundColor: buzzWinner
                  ? `${buzzWinner.color}22`
                  : `${theme.surfaceBg}EB`,
                borderColor: buzzWinner ? buzzWinner.color : theme.surfaceBorder,
              }}
              className={`w-full border-2 p-6 text-center backdrop-blur-md shadow-xl ${radiusLg}`}
            >
              {buzzWinner ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="text-4xl">{buzzWinner.avatar}</div>
                  <div
                    className={`text-2xl md:text-3xl font-extrabold ${displayFont}`}
                    style={{ color: buzzWinner.color }}
                  >
                    {buzzWinner.name} buzzed in first!
                  </div>
                  <div className="text-sm" style={{ color: theme.textMuted }}>
                    Waiting for Host verdict · Queue: {state.buzzQueueIds.length}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Hand className="w-10 h-10" style={{ color: theme.accentPrimary }} />
                  <div className={`text-xl md:text-2xl font-bold ${displayFont}`}>
                    Buzzers Armed — Hit your button to answer!
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        {
          showWhenPhase: isJeopardy
            ? state.phase === 'board'
            : !isLeaderboardPhase,
        }
      )}

      {/* 5. PLAYER PODIUMS (Jeopardy Horizontal Colored-Cap Row vs Sidebar Roster) */}
      {renderWidgetWrapper(
        'players',
        isJeopardy ? (
          <div className="w-full flex items-stretch justify-center gap-2.5 md:gap-4 pt-6">
            {(podiumPlayers.length > 0
              ? podiumPlayers
              : [
                  { id: 'demo-1', name: 'Contestant 1', avatar: '🎙️', color: '#4ADE80', score: 0, streak: 0, connected: true, joinedAt: 1, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
                  { id: 'demo-2', name: 'Contestant 2', avatar: '🦊', color: '#60A5FA', score: 0, streak: 0, connected: true, joinedAt: 2, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
                  { id: 'demo-3', name: 'Contestant 3', avatar: '⚡', color: '#86EFAC', score: 0, streak: 0, connected: true, joinedAt: 3, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
                  { id: 'demo-4', name: 'Contestant 4', avatar: '👑', color: '#FDE047', score: 0, streak: 0, connected: true, joinedAt: 4, hasAnswered: false, didAnswerRound: false, roundPoints: 0, buzzedAt: null },
                ]
            )
              .slice(0, 12)
              .map((p) => {
                const isWinner = state.buzzWinnerId === p.id;
                const isRight = p.roundPoints > 0;
                const isWrong = p.roundPoints < 0;
                return (
                  <div key={p.id} className="relative flex-1 min-w-0 max-w-[200px]">
                    <AnimatePresence>
                      {(isRight || isWrong) && (
                        <motion.div
                          key={`delta-${p.id}-${p.roundPoints}`}
                          initial={{ opacity: 0, y: 14, scale: 0.7 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -10, scale: 0.85 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                          className={`-top-7 left-1/2 -translate-x-1/2 absolute z-30 px-2.5 py-0.5 rounded-full border-2 font-mono-tabular text-xs md:text-sm font-black inline-flex items-center gap-1 whitespace-nowrap shadow-xl ${
                            isRight
                              ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                              : 'bg-rose-600 border-rose-200 text-white'
                          }`}
                        >
                          {isRight ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {isRight
                              ? `+${p.roundPoints.toLocaleString()}`
                              : p.roundPoints.toLocaleString()}
                          </span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <motion.div
                      layout
                      animate={{ scale: isWinner || isRight ? 1.05 : 1 }}
                      style={{
                        borderColor: isRight
                          ? '#10B981'
                          : isWrong
                          ? '#EF4444'
                          : isWinner
                          ? theme.accentPrimary
                          : `${theme.surfaceBorder}CC`,
                        boxShadow: isRight
                          ? '0 0 24px rgba(16,185,129,0.55)'
                          : isWrong
                          ? '0 0 24px rgba(239,68,68,0.5)'
                          : isWinner
                          ? `0 0 24px ${theme.accentPrimary}66`
                          : '0 8px 20px rgba(0,0,0,0.55)',
                      }}
                      className={`w-full rounded-xl overflow-hidden border-2 flex flex-col ${
                        !p.connected && podiumPlayers.length > 0 ? 'opacity-55' : ''
                      }`}
                    >
                      <div
                        style={{ backgroundColor: p.color }}
                        className="px-2 py-1 text-center flex items-center justify-center gap-1"
                      >
                        <span className="text-[#090D16] font-extrabold text-[11px] md:text-sm truncate">
                          {p.name}
                        </span>
                        {!p.connected && podiumPlayers.length > 0 && (
                          <WifiOff className="w-3 h-3 text-[#090D16] shrink-0" />
                        )}
                      </div>
                      <div
                        style={{ backgroundColor: '#1B1306' }}
                        className="px-2 py-1.5 md:py-2 text-center"
                      >
                        <span className="font-mono-tabular font-black text-lg md:text-3xl text-white leading-none tracking-tight">
                          {p.score.toLocaleString()}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                );
              })}
          </div>
        ) : (
          <div
            style={{
              backgroundColor: `${theme.surfaceBg}E6`,
              borderColor: theme.surfaceBorder,
            }}
            className={`w-full border backdrop-blur-md p-3 shadow-lg ${radiusMd}`}
          >
            <div className="flex items-center justify-between mb-2 px-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: theme.textMuted }}>
                <Users className="w-3.5 h-3.5" />
                <span>Players</span>
              </div>
              <span className="font-mono-tabular text-xs font-bold" style={{ color: theme.accentSecondary }}>
                {state.players.length}/{state.maxPlayers}
              </span>
            </div>
            <div className="flex flex-col gap-1.5 max-h-72 overflow-hidden">
              {sortedPlayers.length === 0 ? (
                <div className="text-xs py-3 text-center" style={{ color: theme.textMuted }}>
                  No players yet
                </div>
              ) : (
                sortedPlayers.slice(0, 12).map((p) => {
                  const isRight = p.roundPoints > 0;
                  const isWrong =
                    p.roundPoints < 0 ||
                    (state.phase === 'reveal' &&
                      q?.mode === 'trivia' &&
                      q.correctIndex !== null &&
                      p.didAnswerRound &&
                      p.roundPoints === 0);

                  return (
                    <motion.div
                      layout
                      key={p.id}
                      animate={
                        isRight || isWrong
                          ? { scale: [1, 1.04, 1] }
                          : { scale: 1 }
                      }
                      transition={{ duration: 0.3 }}
                      style={{
                        borderColor: isRight
                          ? '#10B981'
                          : isWrong
                          ? '#EF4444'
                          : 'transparent',
                        backgroundColor: isRight
                          ? 'rgba(16,185,129,0.16)'
                          : isWrong
                          ? 'rgba(239,68,68,0.16)'
                          : 'rgba(0,0,0,0.2)',
                      }}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm shrink-0">{p.avatar}</span>
                        <span
                          className="text-xs font-semibold truncate"
                          style={{ color: p.connected ? theme.textPrimary : theme.textMuted }}
                        >
                          {p.name}
                        </span>
                        {!p.connected && <WifiOff className="w-3 h-3 text-slate-400 shrink-0" />}
                        {p.hasAnswered && (state.phase === 'question' || state.phase === 'voting') && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                        {isRight && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        {isWrong && (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        {p.streak >= 2 && !isRight && !isWrong && (
                          <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AnimatePresence>
                          {isRight && (
                            <motion.span
                              initial={{ opacity: 0, y: 6, scale: 0.7 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0 }}
                              className="font-mono-tabular text-[11px] font-black text-emerald-300"
                            >
                              +{p.roundPoints}
                            </motion.span>
                          )}
                          {isWrong && (
                            <motion.span
                              initial={{ opacity: 0, y: -4, scale: 0.7 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0 }}
                              className="font-mono-tabular text-[11px] font-black text-rose-400"
                            >
                              {p.roundPoints < 0 ? p.roundPoints : '+0'}
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <span
                          className="font-mono-tabular text-xs font-bold"
                          style={{ color: theme.accentPrimary }}
                        >
                          {p.score}
                        </span>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </div>
        ),
        {
          showWhenPhase: isJeopardy
            ? !isLeaderboardPhase && (editorMode || podiumPlayers.length > 0)
            : true,
        }
      )}

      {/* 6. LEADERBOARD WIDGET */}
      {renderWidgetWrapper(
        'leaderboard',
        <div
          style={{
            backgroundColor: `${theme.surfaceBg}F5`,
            borderColor: theme.accentPrimary,
          }}
          className={`w-full border-2 backdrop-blur-md p-5 md:p-6 shadow-2xl ${radiusLg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5" style={{ color: theme.accentPrimary }} />
              <span className={`text-lg font-extrabold ${displayFont}`}>
                {state.phase === 'ended' ? 'Final Podium' : 'Scoreboard'}
              </span>
            </div>
            <span className="text-xs font-mono-tabular" style={{ color: theme.textMuted }}>
              Top {Math.min(8, sortedPlayers.length || 3)} Contestants
            </span>
          </div>

          {sortedPlayers.length === 0 && !editorMode ? (
            <div className="py-8 text-center text-sm font-semibold" style={{ color: theme.textMuted }}>
              No contestants joined yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {(sortedPlayers.length > 0
                ? sortedPlayers.slice(0, 8)
                : [
                    { id: 'demo-1', name: 'Player 1', avatar: '👑', color: '#F59E0B', score: 1200, streak: 3, connected: true, joinedAt: 0, hasAnswered: false, didAnswerRound: true, roundPoints: 200, buzzedAt: null },
                    { id: 'demo-2', name: 'Player 2', avatar: '⚡', color: '#38BDF8', score: 950, streak: 1, connected: true, joinedAt: 0, hasAnswered: false, didAnswerRound: true, roundPoints: 0, buzzedAt: null },
                  ]
              ).map((p, idx) => (
                <motion.div
                  layout
                  key={p.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  style={{
                    backgroundColor: idx === 0 ? `${theme.accentPrimary}22` : 'rgba(0,0,0,0.22)',
                    borderColor: idx === 0 ? theme.accentPrimary : theme.surfaceBorder,
                  }}
                  className={`border px-3.5 py-2.5 flex items-center justify-between gap-3 ${radiusMd}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="font-mono-tabular text-sm font-bold w-6 text-center shrink-0"
                      style={{ color: idx === 0 ? theme.accentPrimary : theme.textMuted }}
                    >
                      {idx === 0 ? <Crown className="w-4 h-4 mx-auto" /> : `#${idx + 1}`}
                    </span>
                    <span className="text-xl shrink-0">{p.avatar}</span>
                    <span className="font-bold text-sm md:text-base truncate">{p.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.roundPoints > 0 && (
                      <span className="text-xs font-mono-tabular text-emerald-400 font-semibold">
                        +{p.roundPoints}
                      </span>
                    )}
                    <span
                      className="font-mono-tabular text-base font-extrabold"
                      style={{ color: theme.accentPrimary }}
                    >
                      {p.score}
                    </span>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>,
        { showWhenPhase: isLeaderboardPhase }
      )}
    </div>
  );
};
