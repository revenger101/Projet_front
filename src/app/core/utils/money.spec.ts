import { formatMoney, fromMinorUnits, toMinorUnits } from './money';

describe('money utils', () => {
  it('converts TND to millimes without floating-point errors', () => {
    expect(toMinorUnits(12.5, 'TND')).toBe(12500);
    expect(toMinorUnits(0.1 + 0.2, 'TND')).toBe(300);
    expect(toMinorUnits(19.99, 'EUR')).toBe(1999);
  });

  it('converts millimes back to TND', () => {
    expect(fromMinorUnits(12500, 'TND')).toBe(12.5);
  });

  it('formats with the currency decimals', () => {
    const text = formatMoney(12500, 'TND').replace(/\s/g, ' ');
    expect(text).toContain('12,500');
    expect(text).toContain('TND');
  });
});
