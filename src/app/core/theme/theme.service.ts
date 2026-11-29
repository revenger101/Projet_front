import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: 'Automatique (système)',
  light: 'Clair',
  dark: 'Sombre',
};

/** Key also read by the inline script of index.html (applies the theme before the first paint). */
const STORAGE_KEY = 'theme';

/**
 * Light / dark theme. The choice is stored in this browser only (a display
 * preference, not account data). 'system' follows the OS setting.
 *
 * The CSS does the work: data-theme on <html> sets `color-scheme`, and every
 * color token is a light-dark() value. `dark` is exposed for the charts, whose
 * canvas cannot read CSS variables and must be redrawn.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly media =
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

  private readonly _mode = signal<ThemeMode>(readStoredMode());
  private readonly systemDark = signal(this.media?.matches ?? false);

  readonly mode = this._mode.asReadonly();
  readonly dark = computed(() => {
    const mode = this._mode();
    return mode === 'system' ? this.systemDark() : mode === 'dark';
  });

  constructor() {
    this.media?.addEventListener('change', (event) => this.systemDark.set(event.matches));
  }

  setMode(mode: ThemeMode): void {
    // Applied right away (not in an effect): the charts read the computed
    // colors as soon as `dark` changes.
    if (mode === 'system') this.root.removeAttribute('data-theme');
    else this.root.setAttribute('data-theme', mode);
    try {
      if (mode === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Storage blocked (private browsing…): the theme still applies to this visit.
    }
    this._mode.set(mode);
  }
}

function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}
