import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  Play,
  RefreshCw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  BUILTIN_THEMES,
  type SavedGame,
  type ShowTheme,
  type StageLayoutPreset,
} from '../shared/types';

interface GameGalleryProps {
  games: SavedGame[];
  themes: ShowTheme[];
  layouts: StageLayoutPreset[];
  launchingGameId: string | null;
  error: string | null;
  onPlayGame: (game: SavedGame) => void;
  onEditGame: (game: SavedGame) => void;
  onCreateNewGame: () => void;
  onOpenPlayerJoin: () => void;
  onUpdateGameImage: (game: SavedGame, newThumbnailUrl: string) => Promise<void> | void;
}

export const GameGallery: React.FC<GameGalleryProps> = ({
  games,
  themes,
  launchingGameId,
  error,
  onPlayGame,
  onOpenPlayerJoin,
  onUpdateGameImage,
}) => {
  const [uploadingGameId, setUploadingGameId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const findTheme = (id: string) =>
    themes.find((t) => t.id === id) || BUILTIN_THEMES[0];

  const handleFileSelected = async (
    game: SavedGame,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so re-uploading the same file still triggers onChange
    e.target.value = '';

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WEBP).');
      window.setTimeout(() => setUploadError(null), 3000);
      return;
    }

    setUploadingGameId(game.id);
    setUploadError(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      let finalUrl = dataUrl;
      try {
        const res = await fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: dataUrl,
            filename: game.title || 'game_cover',
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.url) {
            finalUrl = json.url;
          }
        }
      } catch {
        // Fallback to dataUrl if upload endpoint is unavailable
      }

      await onUpdateGameImage(game, finalUrl);
      setToastMessage(`Cover updated for ${game.title}`);
      window.setTimeout(() => setToastMessage(null), 2500);
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to update cover image');
      window.setTimeout(() => setUploadError(null), 3500);
    } finally {
      setUploadingGameId(null);
    }
  };

  const activeError = uploadError || error;

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Studio Header */}
      <header className="border-b border-slate-800/90 bg-[#0F141E] px-6 py-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <div className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            Gameshow Studio
          </div>
          {toastMessage && (
            <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg animate-fade-in">
              {toastMessage}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onOpenPlayerJoin}
            className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5" /> Join as Player
          </button>
        </div>
      </header>

      {/* Main Thumbnail Grid */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8">
        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            Your Games
          </h1>
        </div>

        {activeError && (
          <div className="mb-6 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm">
            {activeError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {games.map((game) => {
            const theme = findTheme(game.themeId);
            const isLaunching = launchingGameId === game.id;
            const isUploading = uploadingGameId === game.id;

            return (
              <motion.div
                key={game.id}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.16 }}
                className="group relative aspect-video rounded-2xl overflow-hidden border border-slate-800 hover:border-amber-400/80 bg-[#131924] shadow-xl hover:shadow-[0_16px_40px_rgba(245,158,11,0.18)] transition-all duration-300"
              >
                {/* Clickable Image Thumbnail (Acts as Play Button) */}
                <button
                  type="button"
                  onClick={() => onPlayGame(game)}
                  disabled={Boolean(launchingGameId) || isUploading}
                  aria-label={`Play ${game.title}`}
                  title={`Play ${game.title}`}
                  className="w-full h-full block text-left relative overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {game.thumbnailUrl ? (
                    <img
                      src={game.thumbnailUrl}
                      alt={game.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                  ) : (
                    <div
                      style={{
                        background: `radial-gradient(circle at 30% 20%, ${theme.accentPrimary}35 0%, transparent 60%), linear-gradient(145deg, ${theme.stageBg}, ${theme.stageBgSecondary})`,
                      }}
                      className="w-full h-full flex items-center justify-center p-6 bg-slate-900"
                    >
                      <div
                        style={{
                          backgroundColor: `${theme.surfaceBg}E6`,
                          borderColor: theme.surfaceBorder,
                        }}
                        className="w-16 h-16 rounded-2xl border-2 flex items-center justify-center shadow-xl"
                      >
                        <Sparkles
                          className="w-8 h-8"
                          style={{ color: theme.accentPrimary }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Elegant dark hover scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                  {/* Centered subtle play icon on hover */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-14 h-14 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/20 flex items-center justify-center text-amber-400 shadow-2xl opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100 transition-all duration-300">
                      <Play className="w-6 h-6 fill-current translate-x-0.5" />
                    </div>
                  </div>

                  {/* Starting / Launching overlay */}
                  {isLaunching && (
                    <div className="absolute inset-0 z-30 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
                      <span className="text-xs font-extrabold tracking-wider text-amber-400 uppercase">
                        Starting...
                      </span>
                    </div>
                  )}

                  {/* Uploading overlay */}
                  {isUploading && (
                    <div className="absolute inset-0 z-30 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-6 h-6 text-sky-400 animate-spin" />
                      <span className="text-xs font-extrabold tracking-wider text-sky-300 uppercase">
                        Uploading Cover...
                      </span>
                    </div>
                  )}
                </button>

                {/* Elegant Top-Right Controls on Mouseover: Upload Image Button */}
                <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all duration-200 pointer-events-auto">
                  <label
                    onClick={(e) => e.stopPropagation()}
                    title="Change game cover image"
                    aria-label={`Change cover image for ${game.title}`}
                    className="p-2 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/20 hover:border-amber-400/80 text-slate-200 hover:text-white backdrop-blur-md shadow-lg transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center"
                  >
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFileSelected(game, e)}
                    />
                    {isUploading ? (
                      <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4 text-amber-400" />
                    )}
                  </label>
                </div>
              </motion.div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
