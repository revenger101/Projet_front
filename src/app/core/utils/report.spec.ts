import { Timestamp } from 'firebase/firestore';
import { Transaction } from '../models';
import {
  compareByCategory,
  coveringRange,
  cumulativeByDay,
  dayCount,
  reportPeriods,
  shiftBack,
} from './report';

const tx = (amount: number, categoryId: string): Transaction => ({
  id: `${categoryId}-${amount}`,
  amount,
  date: Timestamp.fromDate(new Date(2026, 10, 10)),
  categoryId,
  description: '',
  tags: [],
  source: 'manual',
  createdAt: Timestamp.now(),
});

describe('report', () => {
  const now = new Date(2026, 10, 29, 15, 30); // 29 Nov 2026

  it('this month stops at today and is compared with the same days of last month', () => {
    expect(reportPeriods('this_month', now)).toEqual({
      current: { from: new Date(2026, 10, 1), to: new Date(2026, 10, 30) },
      previous: { from: new Date(2026, 9, 1), to: new Date(2026, 9, 30) },
    });
  });

  it('last month is compared with the whole month before', () => {
    expect(reportPeriods('last_month', now)).toEqual({
      current: { from: new Date(2026, 9, 1), to: new Date(2026, 10, 1) },
      previous: { from: new Date(2026, 8, 1), to: new Date(2026, 9, 1) },
    });
  });

  it('this year is compared with last year up to the same day (29 Feb -> 28 Feb)', () => {
    expect(reportPeriods('this_year', now).previous).toEqual({
      from: new Date(2025, 0, 1),
      to: new Date(2025, 10, 30),
    });
    expect(reportPeriods('this_year', new Date(2028, 1, 29)).previous?.to).toEqual(
      new Date(2027, 2, 1),
    );
  });

  it('custom and 30-day periods are compared with the same number of days just before', () => {
    const { current, previous } = reportPeriods(
      'custom',
      now,
      new Date(2026, 10, 10),
      new Date(2026, 10, 19),
    );
    expect(dayCount(current)).toBe(10);
    expect(previous).toEqual({ from: new Date(2026, 9, 31), to: new Date(2026, 10, 10) });
    expect(dayCount(reportPeriods('last_30_days', now).previous!)).toBe(30);
  });

  it('unbounded periods have no comparison', () => {
    expect(reportPeriods('all', now).previous).toBeNull();
    expect(shiftBack({ from: new Date(2026, 0, 1), to: null })).toBeNull();
    expect(dayCount({ from: null, to: new Date() })).toBe(0);
  });

  it('dayCount ignores daylight saving changes', () => {
    // 29 March 2026: clocks go forward in Europe (a 23-hour day)
    expect(dayCount({ from: new Date(2026, 2, 1), to: new Date(2026, 3, 1) })).toBe(31);
  });

  it('coveringRange holds both periods', () => {
    expect(coveringRange(reportPeriods('this_month', now))).toEqual({
      from: new Date(2026, 9, 1),
      to: new Date(2026, 10, 30),
    });
  });

  it('compareByCategory adds the previous totals and the categories that disappeared', () => {
    const rows = compareByCategory(
      [tx(3000, 'food'), tx(1000, 'transport')],
      [tx(2000, 'food'), tx(500, 'leisure')],
    );
    expect(rows).toEqual([
      { categoryId: 'food', total: 3000, count: 1, share: 0.75, previousTotal: 2000, change: 50 },
      { categoryId: 'transport', total: 1000, count: 1, share: 0.25, previousTotal: 0, change: null },
      { categoryId: 'leisure', total: 0, count: 0, share: 0, previousTotal: 500, change: -100 },
    ]);
  });

  it('builds the running total day by day', () => {
    const on = (day: number, amount: number): Transaction => ({
      ...tx(amount, 'food'),
      date: Timestamp.fromDate(new Date(2026, 9, day, 20, 15)),
    });
    // 25 Oct 2026: the clock goes back one hour (a 25-hour day).
    const list = [on(24, 100), on(26, 50), on(26, 25), on(30, 999), on(20, 999)];
    expect(cumulativeByDay(list, new Date(2026, 9, 24), 4)).toEqual([100, 100, 175, 175]);
    expect(cumulativeByDay([], new Date(2026, 9, 24), 0)).toEqual([]);
  });
});
