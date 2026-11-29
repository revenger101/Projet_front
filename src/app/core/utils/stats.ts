import { Budget, Transaction } from '../models';
import { DateRange } from './dates';

/** Pure aggregation functions used by the dashboard and the reports (unit-tested). */

export interface CategoryTotal {
  categoryId: string;
  /** Sum in minor units. */
  total: number;
  count: number;
  /** Part of the grand total, between 0 and 1. */
  share: number;
}

export interface MonthTotal {
  /** First day of the month. */
  month: Date;
  total: number;
}

export interface BudgetSummary {
  /** Sum of the month's budget limits. */
  limit: number;
  /** Spent in the categories that have a budget (the others are not counted). */
  spent: number;
  /** limit - spent; negative when the budgets are exceeded. */
  remaining: number;
  /** spent / limit (1 = 100 %). */
  ratio: number;
}

export function isInRange(transaction: Transaction, range: DateRange): boolean {
  const time = transaction.date.toMillis();
  return (!range.from || time >= range.from.getTime()) && (!range.to || time < range.to.getTime());
}

export function filterByRange(transactions: Transaction[], range: DateRange): Transaction[] {
  return transactions.filter((t) => isInRange(t, range));
}

export function sumAmounts(transactions: Transaction[]): number {
  return transactions.reduce((sum, t) => sum + t.amount, 0);
}

/** Totals per category, biggest first. */
export function totalsByCategory(transactions: Transaction[]): CategoryTotal[] {
  const byCategory = new Map<string, { total: number; count: number }>();
  for (const t of transactions) {
    const entry = byCategory.get(t.categoryId) ?? { total: 0, count: 0 };
    entry.total += t.amount;
    entry.count += 1;
    byCategory.set(t.categoryId, entry);
  }
  const grandTotal = sumAmounts(transactions);
  return [...byCategory]
    .map(([categoryId, { total, count }]) => ({
      categoryId,
      total,
      count,
      share: grandTotal ? total / grandTotal : 0,
    }))
    .sort((a, b) => b.total - a.total || a.categoryId.localeCompare(b.categoryId));
}

/** One total per month, `count` months from `firstMonth` (months without spending = 0). */
export function monthlyTotals(
  transactions: Transaction[],
  firstMonth: Date,
  count: number,
): MonthTotal[] {
  const months = Array.from({ length: count }, (_, i) => ({
    month: new Date(firstMonth.getFullYear(), firstMonth.getMonth() + i, 1),
    total: 0,
  }));
  for (const t of transactions) {
    const date = t.date.toDate();
    const index =
      (date.getFullYear() - firstMonth.getFullYear()) * 12 +
      date.getMonth() -
      firstMonth.getMonth();
    if (index >= 0 && index < count) months[index].total += t.amount;
  }
  return months;
}

/** Overall budget of the month. null when no budget is defined. */
export function budgetSummary(budgets: Budget[], totals: CategoryTotal[]): BudgetSummary | null {
  if (budgets.length === 0) return null;
  const spentBy = new Map(totals.map((t) => [t.categoryId, t.total]));
  const limit = budgets.reduce((sum, b) => sum + b.limit, 0);
  const spent = budgets.reduce((sum, b) => sum + (spentBy.get(b.categoryId) ?? 0), 0);
  return { limit, spent, remaining: limit - spent, ratio: limit ? spent / limit : 0 };
}

/** State of a budget: under the alert threshold, at / above it, or over 100 %. */
export type BudgetStatus = 'ok' | 'warning' | 'exceeded';

/**
 * Budget status (spec 3.6): 'exceeded' above 100 %, 'warning' from the alert
 * threshold (0.8 = 80 % by default), 'ok' below it.
 */
export function budgetStatus(ratio: number, threshold = 0.8): BudgetStatus {
  if (ratio > 1) return 'exceeded';
  return ratio >= threshold ? 'warning' : 'ok';
}

/** Change in percent (+12.5 = 12.5 % more). null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}
