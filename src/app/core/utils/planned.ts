import { PlannedExpense } from '../models';
import { startOfDay } from './dates';

/**
 * Planned expenses (spec 3.9): pure helpers, tested in planned.spec.ts.
 *
 * A monthly planned expense is ONE document whose `dueDate` is the next
 * unpaid occurrence. Paying it creates the transaction and moves `dueDate`
 * to the same day of the next month. A one-off expense switches to "paid".
 */

/**
 * Last day allowed for a monthly expense. Every month has at least 28 days,
 * so the day of the month never has to be changed (31 Jan -> 28 Feb -> 28 Mar…).
 */
export const MAX_MONTHLY_DAY = 28;

/** An expense is "due soon" up to this many days before its due date. */
export const SOON_DAYS = 7;

/** Monthly occurrences counted at most for one expense (an old, never-paid one). */
export const MAX_OCCURRENCES = 24;

/** Same day of the next month. The day is <= 28 for monthly expenses (see MAX_MONTHLY_DAY). */
export function nextMonthlyDate(date: Date): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(date.getDate(), lastDay));
  return next;
}

type Schedule = Pick<PlannedExpense, 'dueDate' | 'recurrence' | 'status'>;

/**
 * Unpaid due dates before `end` (excluded): at most one for a one-off expense,
 * one per month for a monthly expense (late occurrences included).
 */
export function occurrencesBefore(item: Schedule, end: Date): Date[] {
  if (item.status !== 'planned') return [];
  const dates: Date[] = [];
  let date = startOfDay(item.dueDate.toDate());
  while (date < end && dates.length < MAX_OCCURRENCES) {
    dates.push(date);
    if (item.recurrence !== 'monthly') break;
    date = nextMonthlyDate(date);
  }
  return dates;
}

export type DueState = 'overdue' | 'today' | 'soon' | 'later';

export interface Due {
  state: DueState;
  /** Days until the due date (negative when late). */
  days: number;
}

/** Where a due date stands compared with today. */
export function dueState(dueDate: Date, today: Date): Due {
  const days = Math.round((startOfDay(dueDate).getTime() - startOfDay(today).getTime()) / 86_400_000);
  const state: DueState =
    days < 0 ? 'overdue' : days === 0 ? 'today' : days <= SOON_DAYS ? 'soon' : 'later';
  return { state, days };
}

/** What is left to pay before a date: feeds the month forecast. */
export interface PlannedForecast {
  /** Minor units. */
  total: number;
  /** Number of occurrences. */
  count: number;
  /** Part of `total` already late on `today`. */
  overdueTotal: number;
  overdueCount: number;
}

/** Unpaid occurrences of every planned expense before `end` (late ones included). */
export function plannedForecast(
  items: (Schedule & Pick<PlannedExpense, 'amount'>)[],
  today: Date,
  end: Date,
): PlannedForecast {
  const todayStart = startOfDay(today);
  const forecast: PlannedForecast = { total: 0, count: 0, overdueTotal: 0, overdueCount: 0 };
  for (const item of items) {
    for (const date of occurrencesBefore(item, end)) {
      forecast.total += item.amount;
      forecast.count++;
      if (date < todayStart) {
        forecast.overdueTotal += item.amount;
        forecast.overdueCount++;
      }
    }
  }
  return forecast;
}

/** Sum of the monthly expenses still active: the fixed charges of a month. */
export function monthlyCommitment(items: Pick<PlannedExpense, 'amount' | 'recurrence' | 'status'>[]): number {
  return items
    .filter((i) => i.recurrence === 'monthly' && i.status === 'planned')
    .reduce((sum, i) => sum + i.amount, 0);
}
