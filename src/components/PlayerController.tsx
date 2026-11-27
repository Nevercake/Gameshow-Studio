import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flame,
  Hand,
  LogOut,
  Sparkles,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useRoomSocket } from '../hooks/useRoomSocket';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../shared/types';
import { soundFx } from '../lib/soundFx';

interface PlayerControllerProps {
  initialRoomCode?: string;
  onExit: () => void;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

export const PlayerController: React.FC<PlayerControllerProps> = ({
  initialRoomCode = '',
  onExit,
}) => {
  const [roomInput, setRoomInput] = useState(initialRoomCode.toUpperCase());
  const [nameInput, setNameInput] = useState('');
  const [avatar, setAvatar] = useState(PLAYER_AVATARS[0]);
  const [color, setColor] = useState(PLAYER_COLORS[0]);

  const [activeRoom, setActiveRoom] = useState(initialRoomCode.toUpperCase());
  const [savedToken, setSavedToken] = useState<string | undefined>(() => {
    if (!initialRoomCode) return undefined;
    try {
      return (
        sessionStorage.getItem(`showfloor_player_${initialRoomCode.toUpperCase()}`) ||
        undefined
      );
    } catch {
      return undefined;
    }
  });
  const [hasJoinedAttempt, setHasJoinedAttempt] = useState(false);

  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);

  const {
    state,
    connected,
    error,
    kickedMessage,
    joinedPlayerId,
    send,
  } = useRoomSocket({
    roomCode: activeRoom,
    role: 'player',
    playerName: nameInput.trim(),
    playerAvatar: avatar,
    playerColor: color,
    playerToken: savedToken,
    enabled: hasJoinedAttempt && Boolean(activeRoom),
  });

  const currentQId = state?.currentQuestion?.id || '';

  useEffect(() => {
    setSelectedChoice(null);
  }, [currentQId]);

  const me = useMemo(() => {
    if (!state || !joinedPlayerId) return null;
    return state.players.find((p) => p.id === joinedPlayerId) || null;
  }, [state, joinedPlayerId]);

  const myRank = useMemo(() => {
    if (!state || !joinedPlayerId) return null;
    const sorted = [...state.players].sort((a, b) => b.score - a.score);
    const idx = sorted.findIndex((p) => p.id === joinedPlayerId);
    return idx >= 0 ? idx + 1 : null;
  }, [state, joinedPlayerId]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoom = roomInput.trim().toUpperCase();
    if (!cleanRoom || !nameInput.trim()) return;
    try {
      const existing = sessionStorage.getItem(`showfloor_player_${cleanRoom}`);
      if (existing) setSavedToken(existing);
    } catch {
      // ignore
    }
    setActiveRoom(cleanRoom);
    setHasJoinedAttempt(true);
  };

  const handleSelectChoice = (idx: number) => {
    if (!state || state.phase !== 'question') return;
    setSelectedChoice(idx);
    soundFx.playLockIn();
    send({ type: 'player:answer_choice', choiceIndex: idx });
  };

  useEffect(() => {
    const q = state?.currentQuestion;
    if (!q || state?.phase !== 'question' || q.mode !== 'trivia') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && idx < q.choices.length) {
        handleSelectChoice(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleBuzz = () => {
    soundFx.playBuzzer();
    send({ type: 'player:buzz' });
  };

  const handleLeave = () => {
    send({ type: 'player:leave' });
    try {
      sessionStorage.removeItem(`showfloor_player_${activeRoom}`);
    } catch {
      // ignore
    }
    setHasJoinedAttempt(false);
    onExit();
  };

  useEffect(() => {
    if (!hasJoinedAttempt || !activeRoom) return;

    const onLeaveTab = () => {
      send({ type: 'player:leave' });
      try {
        sessionStorage.removeItem(`showfloor_player_${activeRoom}`);
      } catch {
        // ignore
      }
    };

    window.addEventListener('beforeunload', onLeaveTab);
    window.addEventListener('pagehide', onLeaveTab);
    return () => {
      window.removeEventListener('beforeunload', onLeaveTab);
      window.removeEventListener('pagehide', onLeaveTab);
    };
  }, [hasJoinedAttempt, activeRoom, send]);

  if (kickedMessage) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-5">
        <div className="max-w-sm w-full bg-[#141A26] border border-slate-800 rounded-2xl p-6 text-center">
          <h1 className="font-display text-2xl font-bold text-white mb-2">Removed from Game</h1>
          <p className="text-sm text-slate-400 mb-5">{kickedMessage}</p>
          <button
            onClick={onExit}
            className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Return to Studio
          </button>
        </div>
      </div>
    );
  }

  // JOIN SCREEN
  if (!hasJoinedAttempt || !state || !joinedPlayerId) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex flex-col justify-center p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto bg-[#131924] border border-slate-800 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-white">
                Gameshow Studio
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Join from phone or computer · Up to 12 players
              </p>
            </div>
            <button
              onClick={onExit}
              className="text-xs font-medium text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg border border-slate-800 cursor-pointer"
            >
              Back
            </button>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Room Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="ABCD"
                className="w-full h-12 px-4 rounded-xl bg-[#0B0E14] border border-slate-700 text-white font-mono-tabular text-xl font-bold tracking-[0.25em] uppercase focus:outline-none focus:border-amber-400"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Your Name
              </label>
              <input
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Enter display name"
                className="w-full h-12 px-4 rounded-xl bg-[#0B0E14] border border-slate-700 text-white text-base font-medium focus:outline-none focus:border-amber-400"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                Pick Avatar
              </label>
              <div className="grid grid-cols-6 gap-2">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    type="button"
                    key={av}
                    onClick={() => setAvatar(av)}
                    className={`h-11 rounded-xl text-xl flex items-center justify-center border transition-transform active:scale-95 cursor-pointer ${
                      avatar === av
                        ? 'bg-amber-500/20 border-amber-400 scale-105'
                        : 'bg-[#0B0E14] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                Player Color
              </label>
              <div className="flex flex-wrap gap-2">
                {PLAYER_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-8 h-8 rounded-lg transition-transform cursor-pointer ${
                      color === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base transition-colors cursor-pointer"
            >
              Join Game
            </button>
          </form>
        </div>
      </div>
    );
  }

  const { theme } = state;
  const q = state.currentQuestion;
  const hasBuzzed = state.buzzQueueIds.includes(joinedPlayerId);
  const isBuzzWinner = state.buzzWinnerId === joinedPlayerId;
  const missedVote =
    state.phase === 'reveal' &&
    q?.mode !== 'buzzer' &&
    me?.didAnswerRound === false;

  return (
    <div
      style={{
        background: `linear-gradient(170deg, ${theme.stageBg} 0%, ${theme.stageBgSecondary} 100%)`,
        color: theme.textPrimary,
      }}
      className="min-h-screen flex flex-col p-4 pb-8 max-w-lg mx-auto"
    >
      {/* Top Player Status Header */}
      <header
        style={{
          backgroundColor: `${theme.surfaceBg}EB`,
          borderColor: theme.surfaceBorder,
        }}
        className="border rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-lg"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            style={{ backgroundColor: `${me?.color || color}26`, borderColor: me?.color || color }}
            className="w-10 h-10 rounded-xl border flex items-center justify-center text-xl shrink-0"
          >
            {me?.avatar || avatar}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm truncate">{me?.name || nameInput}</div>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: theme.textMuted }}>
              <span>{state.showTitle}</span>
              <span aria-hidden="true">·</span>
              {connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Wifi className="w-3 h-3" /> Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <WifiOff className="w-3 h-3" /> Reconnecting
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="text-[11px]" style={{ color: theme.textMuted }}>
              {myRank ? `Rank #${myRank}` : 'Score'}
            </div>
            <div
              className="font-mono-tabular text-lg font-extrabold"
              style={{ color: theme.accentPrimary }}
            >
              {me?.score ?? 0}
            </div>
          </div>
          <button
            onClick={handleLeave}
            className="px-2.5 py-1.5 rounded-xl border border-white/10 hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
            title="Leave Game"
            aria-label="Leave Game"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-semibold">Leave Game</span>
          </button>
        </div>
      </header>

      {/* Main Interactive Controller Area */}
      <main className="flex-1 flex flex-col justify-center my-4">
        <AnimatePresence mode="wait">
          {state.phase === 'lobby' && (
            <motion.div
              key="player-lobby"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: theme.surfaceBorder,
              }}
              className="border rounded-2xl p-6 text-center shadow-xl"
            >
              <Sparkles className="w-10 h-10 mx-auto mb-3" style={{ color: theme.accentPrimary }} />
              <h2 className="font-display text-2xl font-extrabold mb-1">You are on the Stage!</h2>
              <p className="text-sm mb-4" style={{ color: theme.textMuted }}>
                Controls will unlock here as soon as the Host starts Round 1.
              </p>
              <div className="text-xs font-mono-tabular" style={{ color: theme.accentSecondary }}>
                {state.players.length} of {state.maxPlayers} players connected
              </div>
            </motion.div>
          )}

          {state.phase === 'board' && (
            <motion.div
              key="player-board"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: theme.surfaceBorder,
              }}
              className="border-2 rounded-2xl p-6 text-center shadow-xl"
            >
              <Hand className="w-10 h-10 mx-auto mb-3" style={{ color: theme.accentPrimary }} />
              <h2 className="font-display text-2xl font-extrabold mb-1">Picking Next Clue</h2>
              <p className="text-sm mb-4" style={{ color: theme.textMuted }}>
                Watch the Stage board — your buzzer will arm as soon as a clue is selected.
              </p>
              <div className="font-mono-tabular text-sm font-bold" style={{ color: theme.accentPrimary }}>
                {state.jeopardyBoard.filter((t) => !t.completed).length} clues remaining
              </div>
            </motion.div>
          )}

          {(state.phase === 'leaderboard' || state.phase === 'ended') && (
            <motion.div
              key="player-lb"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: theme.accentPrimary,
              }}
              className="border-2 rounded-2xl p-6 text-center shadow-xl"
            >
              <Trophy className="w-12 h-12 mx-auto mb-3" style={{ color: theme.accentPrimary }} />
              <h2 className="font-display text-2xl font-extrabold">
                {state.phase === 'ended' ? 'Show Complete!' : 'Check the Stage!'}
              </h2>
              <div className="mt-4 font-mono-tabular text-3xl font-extrabold" style={{ color: theme.accentPrimary }}>
                {me?.score ?? 0} pts
              </div>
              {myRank && (
                <div className="mt-1 text-sm" style={{ color: theme.textMuted }}>
                  Currently #{myRank} of {state.players.length}
                </div>
              )}
            </motion.div>
          )}

          {q && q.mode === 'trivia' && state.phase === 'question' && (
            <motion.div
              key={`p-trivia-${q.id}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-3"
            >
              <div
                style={{
                  backgroundColor: `${theme.surfaceBg}EB`,
                  borderColor: theme.surfaceBorder,
                }}
                className="border rounded-2xl p-4"
              >
                <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: theme.textMuted }}>
                  <span>{q.category}</span>
                  <span className="font-mono-tabular font-bold flex items-center gap-1" style={{ color: theme.accentPrimary }}>
                    <Clock className="w-3.5 h-3.5" /> {state.timeRemaining}s
                  </span>
                </div>
                <div className="font-display text-lg font-bold leading-snug">{q.prompt}</div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {q.choices.map((choice, idx) => {
                  const tileColor = theme.choiceColors[idx % 4];
                  const isPicked = selectedChoice === idx;
                  return (
                    <motion.button
                      key={idx}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => handleSelectChoice(idx)}
                      style={{
                        backgroundColor: isPicked ? `${tileColor}33` : `${theme.surfaceBg}F2`,
                        borderColor: isPicked ? tileColor : theme.surfaceBorder,
                      }}
                      className="w-full min-h-[56px] border-2 rounded-2xl px-4 py-3 flex items-center gap-3 text-left transition-all cursor-pointer"
                    >
                      <span
                        style={{ backgroundColor: tileColor }}
                        className="w-9 h-9 rounded-xl flex items-center justify-center font-mono-tabular font-bold text-white shrink-0"
                      >
                        {CHOICE_LABELS[idx]}
                      </span>
                      <span className="flex-1 font-bold text-base leading-snug">{choice}</span>
                      {isPicked && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {q && q.mode === 'buzzer' && state.phase === 'question' && (
            <motion.div
              key={`p-buzz-${q.id}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center text-center gap-4"
            >
              <div
                style={{
                  backgroundColor: `${theme.surfaceBg}EB`,
                  borderColor: theme.surfaceBorder,
                }}
                className="w-full border rounded-2xl p-4"
              >
                <div className="text-xs mb-1" style={{ color: theme.textMuted }}>
                  {q.category} · {q.points} pts
                </div>
                <div className="font-display text-lg font-bold">{q.prompt}</div>
              </div>

              <motion.button
                whileTap={{ scale: 0.91 }}
                onClick={handleBuzz}
                disabled={hasBuzzed}
                className={`w-52 h-52 rounded-full border-8 font-display text-2xl font-extrabold uppercase tracking-wider shadow-2xl flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
                  isBuzzWinner
                    ? 'bg-emerald-500 border-emerald-300 text-slate-950 scale-105'
                    : hasBuzzed
                    ? 'bg-slate-700 border-slate-600 text-slate-300 cursor-not-allowed'
                    : 'bg-rose-600 hover:bg-rose-500 border-rose-300 text-white active:scale-95'
                }`}
              >
                <Hand className="w-10 h-10" />
                <span>{isBuzzWinner ? 'You Buzzed!' : hasBuzzed ? 'In Queue' : 'BUZZ IN'}</span>
              </motion.button>
            </motion.div>
          )}

          {state.phase === 'reveal' && (
            <motion.div
              key="p-reveal"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              style={{
                backgroundColor: `${theme.surfaceBg}EB`,
                borderColor: missedVote
                  ? '#F43F5E'
                  : (me?.roundPoints || 0) > 0
                  ? '#10B981'
                  : theme.surfaceBorder,
              }}
              className="border-2 rounded-2xl p-7 text-center shadow-xl"
            >
              {missedVote ? (
                <>
                  <AlertCircle className="w-11 h-11 text-rose-400 mx-auto mb-2.5" />
                  <div className="font-display text-2xl font-extrabold text-rose-400">
                    Oops! Too slow!
                  </div>
                  <div className="text-sm mt-1.5" style={{ color: theme.textMuted }}>
                    You didn’t lock in an answer before time ran out · Score: {me?.score ?? 0}
                  </div>
                </>
              ) : (me?.roundPoints || 0) > 0 ? (
                <>
                  <Flame className="w-10 h-10 text-amber-400 mx-auto mb-2" />
                  <div className="font-display text-2xl font-extrabold text-emerald-400">
                    +{me?.roundPoints} Points!
                  </div>
                  <div className="text-xs mt-1" style={{ color: theme.textMuted }}>
                    Streak: {me?.streak ?? 0} · Total: {me?.score ?? 0}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-display text-2xl font-extrabold">Answer Locked!</div>
                  <div className="text-sm mt-1" style={{ color: theme.textMuted }}>
                    Watch the Stage for the results · Score: {me?.score ?? 0}
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};
