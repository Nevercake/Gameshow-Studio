import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { useRoomSocket } from '../hooks/useRoomSocket';
import { StageCanvas } from './StageCanvas';
import { soundFx } from '../lib/soundFx';

interface StageViewProps {
  roomCode?: string;
  stageKey?: string;
  onExit: () => void;
}

export const StageView: React.FC<StageViewProps> = ({
  roomCode = '',
  stageKey = '',
  onExit,
}) => {
  const { state, connected, waitingForHost, error } = useRoomSocket({
    roomCode,
    stageKey,
    role: 'stage',
    enabled: Boolean(roomCode || stageKey),
  });

  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevPlayersRef = useRef<number>(0);
  const prevBuzzRef = useRef<string | null>(null);

  useEffect(() => {
    soundFx.muted = muted;
  }, [muted]);

  useEffect(() => {
    if (!state) return;

    if (state.players.length > prevPlayersRef.current) {
      soundFx.playJoin();
    }
    prevPlayersRef.current = state.players.length;

    if (state.buzzWinnerId && state.buzzWinnerId !== prevBuzzRef.current) {
      soundFx.playBuzzer();
    }
    prevBuzzRef.current = state.buzzWinnerId;

    if (state.phase !== prevPhaseRef.current) {
      if (state.phase === 'question') soundFx.playQuestionStart();
      if (state.phase === 'reveal') soundFx.playRevealCorrect();
      prevPhaseRef.current = state.phase;
    }

    if (
      (state.phase === 'question' || state.phase === 'voting') &&
      !state.timerPaused &&
      state.timeRemaining > 0 &&
      state.timeRemaining <= 5
    ) {
      soundFx.playTick();
    }
  }, [state]);

  const toggleFullscreen = async () => {
    if (!wrapperRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await wrapperRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#131924] border border-slate-800 rounded-2xl p-6 text-center">
          <h1 className="font-display text-2xl font-bold text-white mb-2">
            Stage Not Found
          </h1>
          <p className="text-sm text-slate-400 mb-5">{error}</p>
          <button
            onClick={onExit}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
          >
            Back to Studio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className="min-h-screen w-full bg-black flex flex-col items-center justify-center relative overflow-hidden"
    >
      <AnimatePresence mode="wait">
        {!state ? (
          <motion.div
            key="stage-standby"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.3 }}
            className="min-h-screen w-full bg-[#0B0E14] flex items-center justify-center p-6"
          >
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 font-display text-white text-xl font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                <span>Gameshow Stage</span>
              </div>
              <div className="text-sm text-slate-400">
                {waitingForHost
                  ? 'Stage Standby — Waiting for Host to launch a game...'
                  : connected
                  ? 'Syncing Stage layout...'
                  : 'Connecting to Stage broadcast...'}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="stage-live"
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[177.78vh] mx-auto relative"
          >
            <StageCanvas state={state} editorMode={false} />

            {/* Standard unobtrusive Stage Audio & Fullscreen controls */}
            <div className="absolute bottom-3 right-3 z-40 flex items-center gap-1.5 bg-slate-950/75 border border-white/15 backdrop-blur-md p-1.5 rounded-xl">
              <button
                onClick={() => setMuted((m) => !m)}
                className="p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title={muted ? 'Unmute stage audio' : 'Mute stage audio'}
                aria-label={muted ? 'Unmute stage audio' : 'Mute stage audio'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                onClick={toggleFullscreen}
                className="p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
