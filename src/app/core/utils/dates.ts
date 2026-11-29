/** Date helpers. All computations use the browser's local time zone. */

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** First day of the month `months` months after (or before) `date`'s month. */
export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

export type PeriodPreset = 'all' | 'this_month' | 'last_month' | 'last_30_days' | 'this_year' | 'custom';

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  all: 'Toutes les dates',
  this_month: 'Ce mois-ci',
  last_month: 'Le mois dernier',
  last_30_days: '30 derniers jours',
  this_year: 'Cette année',
  custom: 'Période personnalisée',
};

/** A date range: `from` included, `to` EXCLUDED. null = no bound. */
export interface DateRange {
  from: Date | null;
  to: Date | null;
}

/**
 * Turns a period choice into a date range.
 * For 'custom', `customStart` and `customEnd` are the days picked by the user (both included).
 */
export function periodRange(
  preset: PeriodPreset,
  now = new Date(),
  customStart: Date | null = null,
  customEnd: Date | null = null,
): DateRange {
  const today = startOfDay(now);
  switch (preset) {
    case 'this_month':
      return { from: startOfMonth(today), to: addMonths(today, 1) };
    case 'last_month':
      return { from: addMonths(today, -1), to: startOfMonth(today) };
    case 'last_30_days':
      return { from: addDays(today, -29), to: addDays(today, 1) };
    case 'this_year':
      return { from: new Date(today.getFullYear(), 0, 1), to: new Date(today.getFullYear() + 1, 0, 1) };
    case 'custom':
      return {
        from: customStart ? startOfDay(customStart) : null,
        to: customEnd ? addDays(customEnd, 1) : null,
      };
    default:
      return { from: null, to: null };
  }
}
