import { useCallback, useEffect, useState } from 'react';
import { GameGallery } from './components/GameGallery';
import { HostStudio } from './components/HostStudio';
import { PlayerController } from './components/PlayerController';
import { StageView } from './components/StageView';
import { useRoomSocket } from './hooks/useRoomSocket';
import {
  BUILTIN_GAMES,
  BUILTIN_LAYOUTS,
  BUILTIN_PACKS,
  BUILTIN_THEMES,
} from './shared/types';
import type {
  GamePack,
  HostRoomState,
  SavedGame,
  ShowTheme,
  StageLayoutPreset,
} from './shared/types';

type AppView = 'gallery' | 'edit' | 'host' | 'stage' | 'player';

interface ActiveSession {
  roomCode: string;
  hostKey: string;
}

const ACTIVE_SESSION_KEY = 'showfloor_active_session';
const STAGE_KEY_STORAGE = 'showfloor_obs_stage_key';

function getOrCreateStageKey(): string {
  try {
    const existing = localStorage.getItem(STAGE_KEY_STORAGE);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    const created = `st_${rand}`;
    localStorage.setItem(STAGE_KEY_STORAGE, created);
    return created;
  } catch {
    return `st_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function readUrlState(): { view: AppView; room: string; stageKey: string } {
  const params = new URLSearchParams(window.location.search);
  const rawView = (params.get('view') || '').toLowerCase();
  const room = (params.get('room') || '').toUpperCase().trim();
  const stageKey = (params.get('key') || '').trim();
  if (rawView === 'stage' && (stageKey || room)) {
    return { view: 'stage', room, stageKey };
  }
  if (rawView === 'player') return { view: 'player', room, stageKey: '' };
  if (rawView === 'host' && room) return { view: 'host', room, stageKey: '' };
  return { view: 'gallery', room: '', stageKey: '' };
}

function readStoredActiveSession(): ActiveSession | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.roomCode && parsed?.hostKey) {
        return { roomCode: parsed.roomCode, hostKey: parsed.hostKey };
      }
    }
    const initial = readUrlState();
    if (initial.view === 'host' && initial.room) {
      const key = sessionStorage.getItem(`showfloor_host_${initial.room}`);
      if (key) return { roomCode: initial.room, hostKey: key };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function persistSession(session: ActiveSession) {
  try {
    sessionStorage.setItem(`showfloor_host_${session.roomCode}`, session.hostKey);
    sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const [route, setRoute] = useState<{ view: AppView; room: string; stageKey: string }>(readUrlState);
  const [hostStageKey] = useState<string>(getOrCreateStageKey);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(readStoredActiveSession);
  const [hostKey, setHostKey] = useState<string>(() => {
    const initial = readUrlState();
    if (initial.view === 'host' && initial.room) {
      try {
        return sessionStorage.getItem(`showfloor_host_${initial.room}`) || '';
      } catch {
        return '';
      }
    }
    return readStoredActiveSession()?.hostKey || '';
  });

  const [games, setGames] = useState<SavedGame[]>(BUILTIN_GAMES);
  const [themes, setThemes] = useState<ShowTheme[]>(BUILTIN_THEMES);
  const [layouts, setLayouts] = useState<StageLayoutPreset[]>(BUILTIN_LAYOUTS);
  const [packs, setPacks] = useState<GamePack[]>(BUILTIN_PACKS);

  const [activeGame, setActiveGame] = useState<SavedGame>(BUILTIN_GAMES[0]);
  const [launchingGameId, setLaunchingGameId] = useState<string | null>(null);
  const [rotatingCode, setRotatingCode] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/presets')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.games)) setGames(data.games);
        if (Array.isArray(data.themes)) setThemes(data.themes);
        if (Array.isArray(data.layouts)) setLayouts(data.layouts);
        if (Array.isArray(data.packs)) setPacks(data.packs);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = readUrlState();
      setRoute(next);
      if (next.view === 'host' && next.room) {
        try {
          setHostKey(sessionStorage.getItem(`showfloor_host_${next.room}`) || '');
        } catch {
          setHostKey('');
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((view: AppView, room = '') => {
    const url = new URL(window.location.href);
    if (view === 'gallery' || view === 'edit') {
      url.search = '';
    } else {
      url.searchParams.set('view', view);
      if (room) url.searchParams.set('room', room);
      else url.searchParams.delete('room');
    }
    window.history.pushState({}, '', url.toString());
    setRoute({ view, room, stageKey: '' });
  }, []);

  const handlePlayGame = async (game: SavedGame) => {
    setLaunchingGameId(game.id || 'launch');
    setLaunchError(null);
    try {
      const theme = themes.find((t) => t.id === game.themeId) || BUILTIN_THEMES[0];
      const layout = layouts.find((l) => l.id === game.layoutId) || BUILTIN_LAYOUTS[0];
      const payload = {
        showTitle: game.title,
        packTitle: game.title,
        gameFormat: game.gameFormat || 'standard',
        questions: game.questions,
        theme,
        layout,
        answerArrangement: game.answerArrangement,
        autoAdvance: game.autoAdvance,
        autoAdvanceDelaySec: game.autoAdvanceDelaySec,
        autoReveal: Boolean(game.autoReveal),
        stageKey: hostStageKey,
      };

      // Reuse the same room code if an active Host room already exists
      if (activeSession?.roomCode && activeSession?.hostKey) {
        const reuseRes = await fetch(
          `/api/rooms/${encodeURIComponent(activeSession.roomCode)}/load-game`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hostKey: activeSession.hostKey,
              ...payload,
            }),
          }
        );
        if (reuseRes.ok) {
          const data = await reuseRes.json();
          const nextSession = { roomCode: data.roomCode, hostKey: data.hostKey };
          persistSession(nextSession);
          setActiveSession(nextSession);
          setActiveGame(game);
          setHostKey(data.hostKey);
          navigate('host', data.roomCode);
          return;
        }
      }

      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error('Could not start game room.');
      }
      const data = await res.json();
      const nextSession = { roomCode: data.roomCode, hostKey: data.hostKey };
      persistSession(nextSession);
      setActiveSession(nextSession);
      setActiveGame(game);
      setHostKey(data.hostKey);
      navigate('host', data.roomCode);
    } catch (err: any) {
      setLaunchError(err?.message || 'Failed to start game.');
    } finally {
      setLaunchingGameId(null);
    }
  };

  const handleRotateRoomCode = async () => {
    if (!route.room || !hostKey || rotatingCode) return;
    setRotatingCode(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(route.room)}/new-code`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostKey, stageKey: hostStageKey }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const nextSession = { roomCode: data.roomCode, hostKey: data.hostKey };
        persistSession(nextSession);
        setActiveSession(nextSession);
        setHostKey(data.hostKey);
        navigate('host', data.roomCode);
      }
    } finally {
      setRotatingCode(false);
    }
  };

  const handleEditGame = (game: SavedGame) => {
    setActiveGame(structuredClone(game));
    navigate('edit');
  };

  const handleCreateNewGame = () => {
    const blank: SavedGame = {
      id: '',
      title: 'Untitled Gameshow',
      subtitle: 'Custom gameshow',
      isBuiltIn: false,
      gameFormat: 'standard',
      questions: [],
      themeId: themes[0]?.id || BUILTIN_THEMES[0].id,
      layoutId: layouts[0]?.id || BUILTIN_LAYOUTS[0].id,
      answerArrangement: 'grid',
      autoAdvance: false,
      autoAdvanceDelaySec: 6,
      autoReveal: false,
    };
    setActiveGame(blank);
    navigate('edit');
  };

  const handleSaveGame = async (game: SavedGame): Promise<SavedGame | null> => {
    const res = await fetch('/api/presets/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(game),
    });
    if (!res.ok) return null;
    const { game: saved } = await res.json();
    setGames((prev) => {
      const idx = prev.findIndex((g) => g.id === saved.id);
      if (idx >= 0) return prev.map((g, i) => (i === idx ? saved : g));
      return [...prev, saved];
    });
    setActiveGame(saved);
    return saved;
  };

  const handleUpdatePresets = (next: {
    themes?: ShowTheme[];
    layouts?: StageLayoutPreset[];
    packs?: GamePack[];
  }) => {
    if (next.themes) setThemes(next.themes);
    if (next.layouts) setLayouts(next.layouts);
    if (next.packs) setPacks(next.packs);
  };

  const hostSocket = useRoomSocket<HostRoomState>({
    roomCode: route.room,
    role: 'host',
    hostKey,
    enabled: route.view === 'host' && Boolean(route.room) && Boolean(hostKey),
  });

  if (route.view === 'stage' && (route.stageKey || route.room)) {
    return (
      <StageView
        roomCode={route.room}
        stageKey={route.stageKey}
        onExit={() => navigate('gallery')}
      />
    );
  }

  if (route.view === 'player') {
    return (
      <PlayerController
        initialRoomCode={route.room}
        onExit={() => navigate('gallery')}
      />
    );
  }

  if (route.view === 'host' && route.room) {
    return (
      <HostStudio
        mode="live"
        roomCode={route.room}
        stageKey={hostStageKey}
        socket={hostSocket}
        activeGame={activeGame}
        themes={themes}
        layouts={layouts}
        packs={packs}
        onUpdatePresets={handleUpdatePresets}
        onSaveGame={handleSaveGame}
        onLaunchGame={handlePlayGame}
        onRotateRoomCode={handleRotateRoomCode}
        rotatingCode={rotatingCode}
        onExit={() => navigate('gallery')}
      />
    );
  }

  if (route.view === 'edit') {
    return (
      <HostStudio
        mode="edit"
        activeGame={activeGame}
        themes={themes}
        layouts={layouts}
        packs={packs}
        onUpdatePresets={handleUpdatePresets}
        onSaveGame={handleSaveGame}
        onLaunchGame={handlePlayGame}
        onExit={() => navigate('gallery')}
      />
    );
  }

  const handleUpdateGameImage = async (game: SavedGame, newThumbnailUrl: string) => {
    const updated: SavedGame = {
      ...game,
      thumbnailUrl: newThumbnailUrl,
    };
    setGames((prev) => prev.map((g) => (g.id === game.id ? updated : g)));
    if (activeGame.id === game.id) {
      setActiveGame((prev) => ({ ...prev, thumbnailUrl: newThumbnailUrl }));
    }
    await handleSaveGame(updated);
  };

  return (
    <GameGallery
      games={games}
      themes={themes}
      layouts={layouts}
      launchingGameId={launchingGameId}
      error={launchError}
      onPlayGame={handlePlayGame}
      onEditGame={handleEditGame}
      onCreateNewGame={handleCreateNewGame}
      onOpenPlayerJoin={() => navigate('player')}
      onUpdateGameImage={handleUpdateGameImage}
    />
  );
}
