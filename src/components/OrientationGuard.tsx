import { useEffect, useState } from 'react';
import { RotateCw, Maximize2 } from 'lucide-react';
import {
  isMobileViewport,
  isPortraitOrientation,
  requestLandscapeAndFullscreen,
} from '../game/mobile/mobileConfig';

interface OrientationGuardProps {
  enforceLandscape: boolean;
  onEnterFullscreenLandscape?: () => void;
}

/**
 * Enforces Mobile Landscape orientation during touch gameplay.
 * Whenever a mobile/touch device is held vertically (portrait), displays the
 * mandatory fullscreen fallback blocker: "VIRE O SEU CELULAR PARA JOGAR".
 */
export function OrientationGuard({ enforceLandscape }: OrientationGuardProps) {
  const [portraitBlock, setPortraitBlock] = useState(false);

  useEffect(() => {
    const evaluate = () => {
      const mobile = isMobileViewport();
      const portrait = isPortraitOrientation();
      setPortraitBlock(enforceLandscape && mobile && portrait);
    };
    evaluate();
    window.addEventListener('resize', evaluate);
    window.addEventListener('orientationchange', evaluate);
    return () => {
      window.removeEventListener('resize', evaluate);
      window.removeEventListener('orientationchange', evaluate);
    };
  }, [enforceLandscape]);

  if (!portraitBlock) return null;

  return (
    <div
      data-testid="mobile-portrait-blocker"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 px-6 text-center text-white select-none touch-none"
    >
      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-red-600 bg-neutral-900 shadow-[0_0_32px_rgba(220,38,38,0.45)]">
        <RotateCw className="h-10 w-10 text-red-500 animate-spin" style={{ animationDuration: '3.5s' }} />
      </div>
      <h1 className="text-xl font-black uppercase tracking-wider text-white">
        VIRE O SEU CELULAR PARA JOGAR
      </h1>
      <p className="mt-2 max-w-xs text-xs text-neutral-400">
        Vida no Guetto requer tela na horizontal (Landscape) para controles touchscreen e HUD completos.
      </p>
      <button
        type="button"
        onClick={() => void requestLandscapeAndFullscreen()}
        className="mt-6 inline-flex items-center gap-2 rounded-xl border border-red-500/80 bg-red-600 px-5 py-2.5 text-xs font-extrabold uppercase tracking-wide text-white shadow-lg active:scale-95"
      >
        <Maximize2 className="h-4 w-4" />
        Forçar Horizontal / Tela Cheia
      </button>
    </div>
  );
}
