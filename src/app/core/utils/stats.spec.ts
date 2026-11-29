import { Timestamp } from 'firebase/firestore';
import { Budget, Transaction } from '../models';
import {
  budgetStatus,
  budgetSummary,
  filterByRange,
  monthlyTotals,
  percentChange,
  sumAmounts,
  totalsByCategory,
} from './stats';

const tx = (amount: number, date: Date, categoryId: string): Transaction => ({
  id: `${categoryId}-${amount}`,
  amount,
  date: Timestamp.fromDate(date),
  categoryId,
  description: '',
  tags: [],
  source: 'manual',
  createdAt: Timestamp.now(),
});

const budget = (categoryId: string, limit: number): Budget => ({
  id: `202611_${categoryId}`,
  month: '2026-11',
  categoryId,
  limit,
});

describe('stats', () => {
  const data = [
    tx(1000, new Date(2026, 9, 31, 23, 59), 'food'),
    tx(2000, new Date(2026, 10, 1), 'food'),
    tx(5000, new Date(2026, 10, 15), 'transport'),
    tx(3000, new Date(2026, 10, 30, 12), 'food'),
  ];

  it('filterByRange includes `from` and excludes `to`', () => {
    const november = { from: new Date(2026, 10, 1), to: new Date(2026, 11, 1) };
    expect(filterByRange(data, november).map((t) => t.amount)).toEqual([2000, 5000, 3000]);
    expect(filterByRange(data, { from: null, to: new Date(2026, 10, 1) }).length).toBe(1);
  });

  it('totalsByCategory sorts by total and computes the share', () => {
    expect(totalsByCategory(data)).toEqual([
      { categoryId: 'food', total: 6000, count: 3, share: 6000 / 11000 },
      { categoryId: 'transport', total: 5000, count: 1, share: 5000 / 11000 },
    ]);
    expect(totalsByCategory([])).toEqual([]);
  });

  it('monthlyTotals fills empty months with 0 and ignores months outside the window', () => {
    expect(monthlyTotals(data, new Date(2026, 10, 1), 2)).toEqual([
      { month: new Date(2026, 10, 1), total: 10000 },
      { month: new Date(2026, 11, 1), total: 0 },
    ]);
  });

  it('monthlyTotals works across a year change', () => {
    const totals = monthlyTotals([tx(700, new Date(2027, 0, 3), 'food')], new Date(2026, 10, 1), 3);
    expect(totals.map((m) => m.total)).toEqual([0, 0, 700]);
  });

  it('budgetSummary only counts the budgeted categories', () => {
    const totals = totalsByCategory(data);
    expect(budgetSummary([budget('food', 10000)], totals)).toEqual({
      limit: 10000,
      spent: 6000,
      remaining: 4000,
      ratio: 0.6,
    });
    expect(budgetSummary([budget('transport', 4000)], totals)?.remaining).toBe(-1000);
    expect(budgetSummary([], totals)).toBeNull();
  });

  it('budgetStatus: threshold included, exceeded strictly above 100 %', () => {
    expect(budgetStatus(0.79)).toBe('ok');
    expect(budgetStatus(0.8)).toBe('warning');
    expect(budgetStatus(1)).toBe('warning');
    expect(budgetStatus(1.001)).toBe('exceeded');
    expect(budgetStatus(0.5, 0.5)).toBe('warning');
  });

  it('sumAmounts and percentChange', () => {
    expect(sumAmounts(data)).toBe(11000);
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(50, 0)).toBeNull();
  });
});
