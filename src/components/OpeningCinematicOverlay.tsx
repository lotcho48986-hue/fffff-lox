import { Captions, FastForward, Globe, Volume2, VolumeX } from 'lucide-react';
import type { CinematicLanguage, OpeningCinematicStateHud } from '../game/openingCinematicData';

interface OpeningCinematicOverlayProps {
  cinematic: OpeningCinematicStateHud;
  onSkip: () => void;
  onToggleSubtitles: () => void;
  onSelectLanguage: (lang: CinematicLanguage) => void;
  onToggleMute: () => void;
}

export function OpeningCinematicOverlay({
  cinematic,
  onSkip,
  onToggleSubtitles,
  onSelectLanguage,
  onToggleMute,
}: OpeningCinematicOverlayProps) {
  const isArabic = cinematic.language === 'ar';
  const progressPct = Math.min(
    100,
    Math.max(0, (cinematic.elapsed / Math.max(1, cinematic.totalDuration)) * 100),
  );

  // Smooth fade-in and fade-out for Scene 8 Title Reveal
  const titleOpacity = cinematic.showTitleReveal
    ? Math.min(
        1,
        cinematic.titleRevealProgress < 0.2
          ? cinematic.titleRevealProgress / 0.2
          : cinematic.titleRevealProgress > 0.84
            ? (1 - cinematic.titleRevealProgress) / 0.16
            : 1,
      )
    : 0;

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none select-none flex flex-col justify-between overflow-hidden"
      data-testid="opening-cinematic-overlay"
      data-scene-number={cinematic.sceneNumber}
    >
      {/* Smooth dark scene crossfade veil */}
      <div
        className="absolute inset-0 bg-[#05070c] transition-opacity duration-150 pointer-events-none"
        style={{ opacity: cinematic.fadeOpacity }}
      />

      {/* Top widescreen letterbox matte with discreet theatre controls */}
      <header className="relative z-20 h-[8.5vh] min-h-[52px] max-h-[78px] bg-[#05070c] border-b border-white/10 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[11px] font-display font-bold tracking-[0.22em] uppercase text-[#c79c52] whitespace-nowrap">
            {isArabic ? `المشهد ${cinematic.sceneNumber} / ٨` : `Scene ${cinematic.sceneNumber} of 8`}
          </span>
          <span className="hidden sm:inline text-xs font-medium tracking-[0.14em] uppercase text-[#b8b09f] truncate">
            {cinematic.sceneTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => onSelectLanguage(isArabic ? 'en' : 'ar')}
            aria-label={isArabic ? 'Switch to English subtitles and voice' : 'Switch to Arabic subtitles and voice'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#121723] border border-white/15 text-xs font-semibold text-[#e6dfd0] hover:bg-[#1b2334] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#d4a353]" />
            <span>{isArabic ? 'العربية' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSubtitles}
            aria-label={cinematic.subtitlesEnabled ? 'Disable subtitles' : 'Enable subtitles'}
            aria-pressed={cinematic.subtitlesEnabled}
            data-testid="toggle-subtitles-btn"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              cinematic.subtitlesEnabled
                ? 'bg-[#1f2738] border-[#d4a353]/60 text-[#f8f0dc]'
                : 'bg-[#121723] border-white/15 text-[#9c9586] hover:text-[#e6dfd0]'
            }`}
          >
            <Captions className="w-3.5 h-3.5" />
            <span>{cinematic.subtitlesEnabled ? (isArabic ? 'الترجمة' : 'CC On') : (isArabic ? 'بلا ترجمة' : 'CC Off')}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={cinematic.muted ? 'Unmute cinematic audio' : 'Mute cinematic audio'}
            className="p-1.5 rounded-md bg-[#121723] border border-white/15 text-[#e6dfd0] hover:bg-[#1b2334] shrink-0 cursor-pointer"
          >
            {cinematic.muted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4 text-[#d4a353]" />}
          </button>

          <button
            type="button"
            onClick={onSkip}
            data-testid="skip-intro-btn"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#d4a353] text-[#111520] font-display font-bold text-xs tracking-[0.14em] uppercase hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>{isArabic ? 'تخطي المقدمة' : 'Skip Intro'}</span>
          </button>
        </div>
      </header>

      {/* Center Stage: Scene 8 Title Reveal */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        {cinematic.showTitleReveal && (
          <div
            data-testid="cinematic-title-reveal"
            className="text-center max-w-4xl px-6 py-6 rounded-2xl transition-transform duration-500"
            style={{
              opacity: titleOpacity,
              transform: `scale(${0.96 + Math.min(0.04, cinematic.titleRevealProgress * 0.05)})`,
              background:
                'radial-gradient(ellipse at center, rgba(7,10,18,0.68) 0%, rgba(7,10,18,0.22) 60%, rgba(7,10,18,0) 100%)',
            }}
          >
            <h1
              className="font-display font-bold tracking-[0.18em] uppercase text-[#fbf4e4] text-balance"
              style={{
                fontSize: 'clamp(2.1rem, 5.2vw, 4.4rem)',
                textShadow: '0 6px 32px rgba(0,0,0,0.92), 0 0 28px rgba(212,163,83,0.38)',
              }}
            >
              The Forgotten Realms
            </h1>
            <div className="mx-auto my-4 h-px w-56 bg-gradient-to-r from-transparent via-[#e4ba67] to-transparent" />
            <p
              className="font-display font-bold tracking-[0.34em] uppercase text-[#f1cb78]"
              style={{
                fontSize: 'clamp(0.95rem, 1.9vw, 1.45rem)',
                textShadow: '0 3px 16px rgba(0,0,0,0.92)',
              }}
            >
              Rise of the Fallen King
            </p>
          </div>
        )}

        {/* Synchronized Dialogue / Narration Subtitles */}
        {cinematic.activeSubtitle && !cinematic.showTitleReveal && (
          <div
            data-testid="cinematic-subtitle"
            dir={isArabic ? 'rtl' : 'ltr'}
            className="mt-auto mb-5 max-w-3xl mx-auto px-5 py-3 rounded-xl bg-[#070a12]/80 border border-white/12 text-center shadow-[0_12px_36px_rgba(0,0,0,0.75)]"
          >
            <div
              className="text-[11px] font-display font-bold tracking-[0.2em] uppercase mb-1"
              style={{
                color: cinematic.activeSubtitle.isMalakor
                  ? '#d896ff'
                  : cinematic.activeSubtitle.isWhisper
                    ? '#8de5ff'
                    : '#e8c271',
              }}
            >
              {cinematic.activeSubtitle.speaker}
            </div>
            <p
              className={`text-sm sm:text-lg leading-relaxed text-[#fbf6eb] ${
                cinematic.activeSubtitle.isWhisper ? 'italic text-[#dff8ff]' : ''
              }`}
              style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}
            >
              {cinematic.activeSubtitle.text}
            </p>
          </div>
        )}
      </div>

      {/* Bottom widescreen letterbox matte + subtle timeline progress bar */}
      <footer className="relative z-20 h-[8.5vh] min-h-[44px] max-h-[70px] bg-[#05070c] border-t border-white/10 px-4 sm:px-8 flex flex-col justify-center gap-2">
        <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#b98a3f] via-[#edd18a] to-[#8fd8ff] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-[#9b9384] tracking-wider uppercase">
          <span>{isArabic ? 'المشهد الافتتاحي الكامل' : 'Opening Story Cinematic'}</span>
          <span>{isArabic ? 'اضغط Esc للتخطي' : 'Press Esc to Skip'}</span>
        </div>
      </footer>
    </div>
  );
}
