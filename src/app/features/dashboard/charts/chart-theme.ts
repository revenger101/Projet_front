import { Chart } from 'chart.js';

/**
 * Shared look of the charts. This file imports Chart.js, so it must only be
 * imported by the chart components: they are loaded with @defer, which keeps
 * Chart.js out of the main bundle.
 */
Chart.defaults.font.family = "Roboto, 'Helvetica Neue', sans-serif";

/**
 * Resolves a Material CSS variable (e.g. --mat-sys-primary) to a real color.
 * Canvas cannot read CSS variables, and Material's values may be light-dark(...),
 * so we let the browser compute the color on a hidden element.
 */
export function cssColor(variable: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.style.display = 'none';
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
}

export function chartTheme(): ChartTheme {
  return {
    text: cssColor('--mat-sys-on-surface-variant', '#44474e'),
    grid: cssColor('--mat-sys-outline-variant', '#c4c6d0'),
    primary: cssColor('--mat-sys-primary', '#005cbb'),
  };
}

const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

/** Axis ticks: 1 500 -> "1,5 k". */
export function compactNumber(value: number): string {
  return compact.format(value);
}
