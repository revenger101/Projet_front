import { addMonths, periodRange } from './dates';

describe('dates', () => {
  const now = new Date(2026, 10, 29, 15, 30); // 29 Nov 2026, 15:30

  it('addMonths handles the year change', () => {
    expect(addMonths(new Date(2026, 11, 15), 1)).toEqual(new Date(2027, 0, 1));
    expect(addMonths(new Date(2026, 0, 31), -1)).toEqual(new Date(2025, 11, 1));
  });

  it('this_month = [1st of the month, 1st of next month)', () => {
    expect(periodRange('this_month', now)).toEqual({
      from: new Date(2026, 10, 1),
      to: new Date(2026, 11, 1),
    });
  });

  it('last_month = [1st of previous month, 1st of this month)', () => {
    expect(periodRange('last_month', now)).toEqual({
      from: new Date(2026, 9, 1),
      to: new Date(2026, 10, 1),
    });
  });

  it('last_30_days includes today', () => {
    expect(periodRange('last_30_days', now)).toEqual({
      from: new Date(2026, 9, 31),
      to: new Date(2026, 10, 30),
    });
  });

  it('custom includes the end day', () => {
    expect(periodRange('custom', now, new Date(2026, 2, 1), new Date(2026, 2, 15))).toEqual({
      from: new Date(2026, 2, 1),
      to: new Date(2026, 2, 16),
    });
  });

  it('all has no bounds', () => {
    expect(periodRange('all', now)).toEqual({ from: null, to: null });
  });
});
