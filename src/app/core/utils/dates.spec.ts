import {
  addMonths,
  dayLabel,
  frenchDay,
  monthKey,
  periodRange,
  previousMonthToDate,
  rangeContains,
  rangeLabel,
} from './dates';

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

  it('previousMonthToDate stops at the same day of the previous month', () => {
    expect(previousMonthToDate(now)).toEqual({
      from: new Date(2026, 9, 1),
      to: new Date(2026, 9, 30),
    });
    // 31 March -> February has 28 days: the whole of February
    expect(previousMonthToDate(new Date(2026, 2, 31))).toEqual({
      from: new Date(2026, 1, 1),
      to: new Date(2026, 2, 1),
    });
  });

  it('rangeContains', () => {
    const year = { from: new Date(2026, 0, 1), to: new Date(2027, 0, 1) };
    expect(rangeContains(year, periodRange('this_month', now))).toBe(true);
    expect(rangeContains(year, periodRange('all', now))).toBe(false);
    expect(rangeContains(year, { from: new Date(2025, 11, 1), to: new Date(2026, 1, 1) })).toBe(false);
  });

  it('monthKey pads the month', () => {
    expect(monthKey(new Date(2026, 2, 5))).toBe('2026-03');
    expect(monthKey(now)).toBe('2026-11');
  });

  it('writes the first day of the month as "1er"', () => {
    expect(frenchDay(new Date(2026, 11, 1))).toBe('1er');
    expect(frenchDay(new Date(2026, 11, 21))).toBe('21');
  });

  it('describes a range of days in words', () => {
    expect(rangeLabel(new Date(2026, 10, 1), new Date(2026, 10, 30))).toBe('du 1er au 30 novembre 2026');
    expect(rangeLabel(new Date(2026, 9, 15), new Date(2026, 10, 14))).toBe('du 15 octobre au 14 novembre 2026');
    expect(rangeLabel(new Date(2025, 11, 1), new Date(2026, 10, 30))).toBe(
      'du 1er décembre 2025 au 30 novembre 2026',
    );
    expect(rangeLabel(new Date(2026, 4, 3), new Date(2026, 4, 3, 18))).toBe('le 3 mai 2026');
  });
});

describe('dayLabel', () => {
  const today = new Date(2026, 11, 1, 9, 30);

  it('names today and yesterday', () => {
    expect(dayLabel(new Date(2026, 11, 1, 23, 59), today)).toBe("Aujourd'hui");
    expect(dayLabel(new Date(2026, 10, 30, 0, 5), today)).toBe('Hier');
  });

  it('writes other days in full, with « 1er » and the year only when needed', () => {
    expect(dayLabel(new Date(2026, 10, 28), today)).toBe('samedi 28 novembre');
    expect(dayLabel(new Date(2025, 11, 1), today)).toBe('lundi 1er décembre 2025');
  });
});
