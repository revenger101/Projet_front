import { Transaction } from '../models';
import {
  DateRange,
  PeriodPreset,
  addDays,
  addMonths,
  periodRange,
  previousMonthToDate,
  startOfDay,
  startOfMonth,
} from './dates';
import { percentChange, totalsByCategory } from './stats';

/** Pure functions of the reports page (spec 3.5), unit-tested. */

/** The period of the report and the one it is compared with (null = no comparison). */
export interface ReportPeriods {
  current: DateRange;
  previous: DateRange | null;
}

/** One category of the report, compared with the previous period. */
export interface CategoryComparison {
  categoryId: string;
  total: number;
  count: number;
  /** Part of the period's total, between 0 and 1. */
  share: number;
  previousTotal: number;
  /** Change in percent; null when the category had no spending before. */
  change: number | null;
}

/** Number of calendar days in a bounded range (DST-safe). 0 if a bound is missing. */
export function dayCount(range: DateRange): number {
  if (!range.from || !range.to) return 0;
  return Math.max(0, Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000));
}

/** The same number of days, just before `range`. null for an unbounded range. */
export function shiftBack(range: DateRange): DateRange | null {
  if (!range.from || !range.to) return null;
  return { from: addDays(range.from, -dayCount(range)), to: range.from };
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Report period and comparison period.
 * Periods in progress ("this month", "this year") stop at today and are compared
 * with the same part of the previous month / year: 1–29 Nov vs 1–29 Oct.
 */
export function reportPeriods(
  preset: PeriodPreset,
  now = new Date(),
  customStart: Date | null = null,
  customEnd: Date | null = null,
): ReportPeriods {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  switch (preset) {
    case 'this_month':
      return { current: { from: startOfMonth(today), to: tomorrow }, previous: previousMonthToDate(today) };
    case 'last_month': {
      const from = addMonths(today, -1);
      return { current: { from, to: startOfMonth(today) }, previous: { from: addMonths(today, -2), to: from } };
    }
    case 'this_year': {
      const year = today.getFullYear();
      const month = today.getMonth();
      // 29 Feb -> 28 Feb of the previous year
      const day = Math.min(today.getDate(), daysInMonth(year - 1, month));
      return {
        current: { from: new Date(year, 0, 1), to: tomorrow },
        previous: { from: new Date(year - 1, 0, 1), to: new Date(year - 1, month, day + 1) },
      };
    }
    case 'all':
      return { current: { from: null, to: null }, previous: null };
    default: {
      // last_30_days, custom: the same number of days just before
      const current = periodRange(preset, now, customStart, customEnd);
      return { current, previous: shiftBack(current) };
    }
  }
}

/** Smallest range holding both periods: one Firestore query for the whole report. */
export function coveringRange({ current, previous }: ReportPeriods): DateRange {
  if (!previous) return current;
  const min = (a: Date | null, b: Date | null) => (a && b ? (a < b ? a : b) : null);
  const max = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : null);
  return { from: min(current.from, previous.from), to: max(current.to, previous.to) };
}

/**
 * Totals per category over the period, with the previous period's total.
 * Categories that only had spending in the previous period are listed too (total 0).
 */
export function compareByCategory(
  current: Transaction[],
  previous: Transaction[],
): CategoryComparison[] {
  const before = new Map(totalsByCategory(previous).map((t) => [t.categoryId, t.total]));
  const rows: CategoryComparison[] = totalsByCategory(current).map((row) => {
    const previousTotal = before.get(row.categoryId) ?? 0;
    before.delete(row.categoryId);
    return { ...row, previousTotal, change: percentChange(row.total, previousTotal) };
  });
  for (const [categoryId, previousTotal] of [...before].sort((a, b) => b[1] - a[1])) {
    rows.push({ categoryId, total: 0, count: 0, share: 0, previousTotal, change: -100 });
  }
  return rows;
}

/**
 * Running total, one value per day from `from` (`days` values): how the
 * spending built up over the period. Expenses outside the days are ignored.
 */
export function cumulativeByDay(transactions: Transaction[], from: Date, days: number): number[] {
  const start = startOfDay(from).getTime();
  const daily = new Array<number>(Math.max(0, days)).fill(0);
  for (const t of transactions) {
    // Rounded: a day is 23 or 25 hours long when the clock changes.
    const index = Math.round((startOfDay(t.date.toDate()).getTime() - start) / 86_400_000);
    if (index >= 0 && index < daily.length) daily[index] += t.amount;
  }
  let sum = 0;
  return daily.map((amount) => (sum += amount));
}
