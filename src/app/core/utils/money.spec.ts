import { convertMinorUnits, formatMoney, fromMinorUnits, splitMoney, toMinorUnits } from './money';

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

  it('splits the number from the currency', () => {
    const { amount, currency } = splitMoney(1245300, 'TND');
    expect(amount.replace(/\s/g, ' ')).toBe('1 245,300');
    expect(currency).toBe('TND');
    expect(splitMoney(-1999, 'EUR').amount).toBe('-19,99');
  });

  it('converts between currencies with a fixed rate and the right minor unit', () => {
    // 12,500 TND at 1 TND = 0.3 EUR -> 3,75 EUR
    expect(convertMinorUnits(12500, 'TND', 'EUR', 0.3)).toBe(375);
    // 3,75 EUR at 1 EUR = 3.3 TND -> 12,375 TND
    expect(convertMinorUnits(375, 'EUR', 'TND', 3.3)).toBe(12375);
    // Same number of decimals: 10,00 EUR at 1.08 -> 10,80 USD
    expect(convertMinorUnits(1000, 'EUR', 'USD', 1.08)).toBe(1080);
  });

  it('rounds to the nearest minor unit and never returns 0', () => {
    expect(convertMinorUnits(12345, 'TND', 'EUR', 1)).toBe(1235);
    expect(convertMinorUnits(1, 'TND', 'EUR', 0.3)).toBe(1);
  });
});
