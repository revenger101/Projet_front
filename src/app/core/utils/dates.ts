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

/** Same bounds (null-safe). Used as `equal` of computed ranges to avoid useless re-queries. */
export function sameRange(a: DateRange, b: DateRange): boolean {
  return a.from?.getTime() === b.from?.getTime() && a.to?.getTime() === b.to?.getTime();
}

/** true when `inner` lies entirely inside `outer` (an unbounded side never fits in a bounded one). */
export function rangeContains(outer: DateRange, inner: DateRange): boolean {
  const startsInside = !outer.from || (!!inner.from && inner.from >= outer.from);
  const endsInside = !outer.to || (!!inner.to && inner.to <= outer.to);
  return startsInside && endsInside;
}

/**
 * Previous month up to the same day as `now` (1–29 Oct when now = 29 Nov),
 * to compare "this month so far" with a period of the same length.
 * Clamped to the end of the previous month (31 Mar -> the whole of February).
 */
export function previousMonthToDate(now = new Date()): DateRange {
  const from = addMonths(now, -1);
  const daysInPrevious = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const day = Math.min(now.getDate(), daysInPrevious);
  return { from, to: new Date(from.getFullYear(), from.getMonth(), day + 1) };
}

/** "2026-11": month key used by budgets (spec: month AAAA-MM). */
export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = new Intl.DateTimeFormat('fr-FR', { month: 'long' });

/** Day of the month in French: "1er" for the first, "15" otherwise. */
export function frenchDay(date: Date): string {
  return date.getDate() === 1 ? '1er' : String(date.getDate());
}

/**
 * A range of days in words, both bounds included:
 * "du 1er au 30 novembre 2026", "du 15 octobre au 14 novembre 2026",
 * "du 1er décembre 2025 au 30 novembre 2026", "le 3 mai 2026".
 */
export function rangeLabel(from: Date, to: Date): string {
  const day = (d: Date) => frenchDay(d);
  const month = (d: Date) => MONTH_NAMES.format(d);
  const year = (d: Date) => d.getFullYear();
  if (startOfDay(from).getTime() === startOfDay(to).getTime()) {
    return `le ${day(from)} ${month(from)} ${year(from)}`;
  }
  if (year(from) !== year(to)) {
    return `du ${day(from)} ${month(from)} ${year(from)} au ${day(to)} ${month(to)} ${year(to)}`;
  }
  if (from.getMonth() !== to.getMonth()) {
    return `du ${day(from)} ${month(from)} au ${day(to)} ${month(to)} ${year(to)}`;
  }
  return `du ${day(from)} au ${day(to)} ${month(to)} ${year(to)}`;
}

const WEEKDAY_NAMES = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });

/**
 * Heading of a day in a list: "Aujourd'hui", "Hier", "samedi 28 novembre",
 * "lundi 1er décembre 2025" (the year only when it is not the current one).
 */
export function dayLabel(date: Date, today = new Date()): string {
  const days = Math.round((startOfDay(today).getTime() - startOfDay(date).getTime()) / 86_400_000);
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return 'Hier';
  const label = `${WEEKDAY_NAMES.format(date)} ${frenchDay(date)} ${MONTH_NAMES.format(date)}`;
  return date.getFullYear() === today.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}
