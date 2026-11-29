import { csvCell, neutralizeFormula, toCsv } from './csv';

describe('csv', () => {
  it('neutralizes cells that a spreadsheet would run as a formula', () => {
    for (const value of ['=1+1', '+33 6', '-2', '@SUM(A1)', '\tx', '\rx']) {
      expect(neutralizeFormula(value)).toBe(`'${value}`);
    }
    expect(neutralizeFormula('Courses')).toBe('Courses');
    expect(neutralizeFormula('a=b')).toBe('a=b');
  });

  it('quotes cells with a separator, a quote or a line break', () => {
    expect(csvCell('Café; thé')).toBe('"Café; thé"');
    expect(csvCell('Le "bon" resto')).toBe('"Le ""bon"" resto"');
    expect(csvCell('ligne 1\nligne 2')).toBe('"ligne 1\nligne 2"');
    expect(csvCell('=HYPERLINK("x";"y")')).toBe(`"'=HYPERLINK(""x"";""y"")"`);
  });

  it('writes numbers with a decimal comma, without neutralizing them', () => {
    expect(csvCell(12.5)).toBe('12,5');
    expect(csvCell(-12.5)).toBe('-12,5');
    expect(csvCell(null)).toBe('');
  });

  it('joins rows with CRLF', () => {
    expect(
      toCsv([
        ['Date', 'Montant'],
        ['2026-11-29', 12.345],
      ]),
    ).toBe('Date;Montant\r\n2026-11-29;12,345');
  });
});
