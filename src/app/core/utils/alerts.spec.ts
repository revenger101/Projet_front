import { Timestamp } from 'firebase/firestore';
import { Budget, Category, PlannedExpense } from '../models';
import {
  alertTarget,
  budgetAlerts,
  plannedReminders,
  threeMonthsBefore,
  unusualAlert,
  unusualCheck,
} from './alerts';

const food: Category = { id: 'food', name: 'Alimentation', color: '#000000', icon: 'restaurant', isDefault: true };
const categories = new Map([[food.id, food]]);
const budget = (limit: number, categoryId = 'food'): Budget => ({
  id: `202611_${categoryId}`,
  month: '2026-11',
  categoryId,
  limit,
});
const planned = (id: string, dueDate: Date, status: PlannedExpense['status'] = 'planned'): PlannedExpense => ({
  id,
  label: 'Loyer',
  amount: 450_000,
  dueDate: Timestamp.fromDate(dueDate),
  categoryId: 'housing',
  recurrence: 'monthly',
  status,
});

describe('alerts', () => {
  it('unusualCheck compares with the mean of the previous expenses', () => {
    expect(unusualCheck(100_000, [20_000, 30_000, 25_000], 3)).toEqual({
      average: 25_000,
      ratio: 4,
      unusual: true,
    });
    // Exactly 3 times the average is not "more than" 3 times
    expect(unusualCheck(75_000, [20_000, 30_000, 25_000], 3)?.unusual).toBe(false);
    // Not enough history: no alert
    expect(unusualCheck(1_000_000, [10_000, 10_000], 3)).toBeNull();
  });

  it('threeMonthsBefore goes back 3 calendar months', () => {
    expect(threeMonthsBefore(new Date(2026, 10, 29))).toEqual(new Date(2026, 7, 29));
    expect(threeMonthsBefore(new Date(2026, 1, 10))).toEqual(new Date(2025, 10, 10));
  });

  it('unusualAlert builds a deterministic id and a readable message', () => {
    const alert = unusualAlert(
      { id: 'tx1', amount: 100_000, description: 'Restaurant' },
      food,
      { average: 25_000, ratio: 4, unusual: true },
      'TND',
    );
    expect(alert.id).toBe('unusual_tx1');
    expect(alert.type).toBe('unusual');
    expect(alert.message).toContain('« Restaurant »');
    expect(alert.message).toContain('4 fois');
    expect(alert.message).toContain('Alimentation');
  });

  it('budgetAlerts: threshold reached, exceeded, ok, unknown category', () => {
    const alerts = budgetAlerts(
      [budget(100_000), budget(100_000, 'gone')],
      [{ categoryId: 'food', total: 85_000, count: 3, share: 1 }],
      categories,
      0.8,
      'TND',
    );
    expect(alerts.map((a) => [a.id, a.type])).toEqual([['budget_threshold_202611_food', 'budget_threshold']]);
    expect(alerts[0].message).toContain('85 %');
    expect(alerts[0].message).toContain('novembre 2026');

    const exceeded = budgetAlerts(
      [budget(100_000)],
      [{ categoryId: 'food', total: 120_000, count: 3, share: 1 }],
      categories,
      0.8,
      'TND',
    );
    expect(exceeded.map((a) => a.id)).toEqual(['budget_exceeded_202611_food']);

    expect(
      budgetAlerts([budget(100_000)], [{ categoryId: 'food', total: 10_000, count: 1, share: 1 }], categories, 0.8, 'TND'),
    ).toEqual([]);
  });

  it('plannedReminders: from 3 days before, late ones included, one id per due date', () => {
    const today = new Date(2026, 10, 29, 15);
    const alerts = plannedReminders(
      [
        planned('late', new Date(2026, 10, 5)),
        planned('today', new Date(2026, 10, 29)),
        planned('soon', new Date(2026, 11, 2)),
        planned('later', new Date(2026, 11, 3)),
        planned('paid', new Date(2026, 10, 29), 'paid'),
      ],
      today,
      'TND',
    );
    expect(alerts.map((a) => a.id)).toEqual([
      'planned_due_late_20261105',
      'planned_due_today_20261129',
      'planned_due_soon_20261202',
    ]);
    expect(alerts[0].message).toContain('était à payer le 5 novembre');
    expect(alerts[1].message).toContain("aujourd'hui");
    expect(alerts[2].message).toContain('dans 3 jours');
  });
});

describe('alertTarget', () => {
  it('opens the month of a budget alert', () => {
    expect(alertTarget({ id: 'budget_exceeded_202611_food', type: 'budget_exceeded' })).toEqual({
      route: '/budgets',
      queryParams: { month: '2026-11' },
      action: 'Voir les budgets de novembre 2026',
    });
    expect(alertTarget({ id: 'budget_threshold_202601_my_cat', type: 'budget_threshold' }).queryParams).toEqual({
      month: '2026-01',
    });
  });

  it('opens the expense of an unusual alert', () => {
    expect(alertTarget({ id: 'unusual_abc123', type: 'unusual' })).toEqual({
      route: '/transactions',
      queryParams: { open: 'abc123' },
      action: 'Voir la dépense',
    });
  });

  it('falls back to the page of the type when the id is not recognised', () => {
    expect(alertTarget({ id: 'legacy', type: 'budget_exceeded' })).toEqual({
      route: '/budgets',
      action: 'Voir les budgets',
    });
    expect(alertTarget({ id: 'planned_due_p1_20261203', type: 'planned_due' }).route).toBe('/planned');
  });
});
