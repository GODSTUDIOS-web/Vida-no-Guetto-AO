export type MobileControlsLayout = 'standard' | 'left_handed' | 'compact';
export type MobileControlEnableMode = 'auto' | 'always' | 'off';

export interface MobileControlSettings {
  enabledMode: MobileControlEnableMode;
  buttonScale: number; // 0.75..1.4
  opacity: number; // 0.35..0.95
  cameraSensitivity: number; // 0.4..2.2
  layout: MobileControlsLayout;
  vibration: boolean;
  autoLandscapeFullscreen: boolean;
}

const STORAGE_KEY = 'vng_mobile_settings_v1';

export const DEFAULT_MOBILE_SETTINGS: MobileControlSettings = {
  enabledMode: 'auto',
  buttonScale: 1.0,
  opacity: 0.78,
  cameraSensitivity: 1.0,
  layout: 'standard',
  vibration: true,
  autoLandscapeFullscreen: true,
};

export function loadMobileSettings(): MobileControlSettings {
  if (typeof window === 'undefined') return DEFAULT_MOBILE_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_MOBILE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<MobileControlSettings>;
    return {
      enabledMode: parsed.enabledMode === 'always' || parsed.enabledMode === 'off' ? parsed.enabledMode : 'auto',
      buttonScale: clampNumber(parsed.buttonScale, 0.75, 1.4, 1.0),
      opacity: clampNumber(parsed.opacity, 0.35, 0.95, 0.78),
      cameraSensitivity: clampNumber(parsed.cameraSensitivity, 0.4, 2.2, 1.0),
      layout: parsed.layout === 'left_handed' || parsed.layout === 'compact' ? parsed.layout : 'standard',
      vibration: typeof parsed.vibration === 'boolean' ? parsed.vibration : true,
      autoLandscapeFullscreen: typeof parsed.autoLandscapeFullscreen === 'boolean' ? parsed.autoLandscapeFullscreen : true,
    };
  } catch {
    return DEFAULT_MOBILE_SETTINGS;
  }
}

export function saveMobileSettings(settings: MobileControlSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues
  }
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return navigator.maxTouchPoints > 0 || 'ontouchstart' in window || coarsePointer;
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const minDim = Math.min(window.innerWidth, window.innerHeight);
  const maxDim = Math.max(window.innerWidth, window.innerHeight);
  return isTouchCapableDevice() && (minDim <= 600 || maxDim <= 1024);
}

export function isPortraitOrientation(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

export function triggerHaptic(enabled: boolean, ms = 14): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Browser blocked vibration before gesture or unsupported
  }
}

export async function requestLandscapeAndFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen().catch(() => {});
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen().catch(() => {});
      }
    }
  } catch {
    // Ignore fullscreen denial
  }

  try {
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (orient?.lock) {
      await orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Screen Orientation API may require fullscreen or Android Chrome
  }
}
