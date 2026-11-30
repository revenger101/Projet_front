import { Signal, computed, inject } from '@angular/core';
import { Chart } from 'chart.js';
import { ThemeService } from '../../core/theme/theme.service';

/**
 * Shared look of the charts. This file imports Chart.js, so it must only be
 * imported by the chart components: they are loaded with @defer, which keeps
 * Chart.js out of the main bundle.
 */
Chart.defaults.font.family = "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif";

/**
 * Resolves a Material CSS variable (e.g. --mat-sys-primary) to a real color.
 * Canvas cannot read CSS variables, and Material's values may be light-dark(...),
 * so we let the browser compute the color on a hidden element.
 */
export function cssColor(variable: string, fallback: string, scheme?: 'light'): string {
  if (typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.style.display = 'none';
  // light-dark() follows the element's color-scheme: forcing it reads the light value.
  if (scheme) probe.style.colorScheme = scheme;
  probe.style.color = `var(${variable}, ${fallback})`;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || fallback;
}

export interface ChartTheme {
  /** Axis labels. */
  text: string;
  /** Hairline gridlines and axis. */
  grid: string;
  /** Single-series color. */
  primary: string;
  /** Same series, de-emphasized (past months next to the current one). */
  muted: string;
  /** Tooltip: inverse surface, like Material's tooltips and snackbars. */
  tooltipBg: string;
  tooltipText: string;
}

/**
 * Chart colors, recomputed when the theme changes (light / dark): use it in the
 * chart's computed options so the canvas is redrawn with the new colors.
 */
export function injectChartTheme(): Signal<ChartTheme> {
  const theme = inject(ThemeService);
  return computed(() => {
    theme.dark(); // dependency: data-theme is already applied when this changes
    return readChartTheme();
  });
}

/** Chart colors of the current theme, or of the light one (`'light'`: printing on white paper). */
export function readChartTheme(scheme?: 'light'): ChartTheme {
  return {
    text: cssColor('--mat-sys-on-surface-variant', '#5a5e67', scheme),
    grid: cssColor('--app-line', '#e1e7ef', scheme),
    primary: cssColor('--mat-sys-primary', '#0f3d6e', scheme),
    muted: cssColor('--app-chart-muted', '#6f97c4', scheme),
    tooltipBg: cssColor('--mat-sys-inverse-surface', '#27313d', scheme),
    tooltipText: cssColor('--mat-sys-inverse-on-surface', '#e9f1ff', scheme),
  };
}

/** Shared tooltip look (merged with each chart's callbacks). */
export function tooltipStyle(theme: ChartTheme) {
  return {
    backgroundColor: theme.tooltipBg,
    titleColor: theme.tooltipText,
    bodyColor: theme.tooltipText,
    cornerRadius: 8,
    padding: 10,
    boxPadding: 4,
    titleFont: { weight: 600 as const },
  };
}

const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

/** Axis ticks: 1 500 -> "1,5 k". */
export function compactNumber(value: number): string {
  return compact.format(value);
}
