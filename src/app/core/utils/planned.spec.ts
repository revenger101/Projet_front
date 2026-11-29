import { Timestamp } from 'firebase/firestore';
import { PlannedExpense } from '../models';
import {
  dueState,
  monthlyCommitment,
  nextMonthlyDate,
  occurrencesBefore,
  plannedForecast,
} from './planned';

const planned = (
  amount: number,
  dueDate: Date,
  recurrence: PlannedExpense['recurrence'],
  status: PlannedExpense['status'] = 'planned',
): PlannedExpense => ({
  id: `${amount}`,
  label: 'Loyer',
  amount,
  dueDate: Timestamp.fromDate(dueDate),
  categoryId: 'home',
  recurrence,
  status,
});

describe('planned', () => {
  it('nextMonthlyDate keeps the day and crosses the year', () => {
    expect(nextMonthlyDate(new Date(2026, 10, 5))).toEqual(new Date(2026, 11, 5));
    expect(nextMonthlyDate(new Date(2026, 11, 28))).toEqual(new Date(2027, 0, 28));
    // Clamped if ever given a day the next month does not have
    expect(nextMonthlyDate(new Date(2027, 0, 31))).toEqual(new Date(2027, 1, 28));
  });

  it('occurrencesBefore lists the unpaid due dates before the end', () => {
    const end = new Date(2026, 11, 1);
    expect(occurrencesBefore(planned(1, new Date(2026, 10, 20), 'none'), end)).toEqual([
      new Date(2026, 10, 20),
    ]);
    expect(occurrencesBefore(planned(1, new Date(2026, 11, 3), 'none'), end)).toEqual([]);
    expect(occurrencesBefore(planned(1, new Date(2026, 10, 20), 'none', 'paid'), end)).toEqual([]);
    // Monthly, two months late: September, October and November are all due
    expect(occurrencesBefore(planned(1, new Date(2026, 8, 5), 'monthly'), end)).toEqual([
      new Date(2026, 8, 5),
      new Date(2026, 9, 5),
      new Date(2026, 10, 5),
    ]);
  });

  it('dueState compares calendar days, not hours', () => {
    const today = new Date(2026, 10, 29, 18, 30);
    expect(dueState(new Date(2026, 10, 28), today)).toEqual({ state: 'overdue', days: -1 });
    expect(dueState(new Date(2026, 10, 29), today)).toEqual({ state: 'today', days: 0 });
    expect(dueState(new Date(2026, 11, 6), today)).toEqual({ state: 'soon', days: 7 });
    expect(dueState(new Date(2026, 11, 7), today)).toEqual({ state: 'later', days: 8 });
  });

  it('plannedForecast sums what is left to pay this month, late occurrences included', () => {
    const today = new Date(2026, 10, 15);
    const end = new Date(2026, 11, 1);
    const forecast = plannedForecast(
      [
        planned(450_000, new Date(2026, 9, 1), 'monthly'), // Oct (late) + Nov (late)
        planned(30_000, new Date(2026, 10, 20), 'monthly'), // Nov 20
        planned(99_000, new Date(2026, 10, 25), 'none'), // Nov 25
        planned(10_000, new Date(2026, 11, 2), 'none'), // December: not this month
        planned(5_000, new Date(2026, 10, 2), 'none', 'paid'), // already paid
      ],
      today,
      end,
    );
    expect(forecast).toEqual({
      total: 2 * 450_000 + 30_000 + 99_000,
      count: 4,
      overdueTotal: 2 * 450_000,
      overdueCount: 2,
    });
  });

  it('monthlyCommitment only counts the monthly expenses', () => {
    expect(
      monthlyCommitment([
        planned(450_000, new Date(), 'monthly'),
        planned(30_000, new Date(), 'monthly'),
        planned(99_000, new Date(), 'none'),
      ]),
    ).toBe(480_000);
  });
});
