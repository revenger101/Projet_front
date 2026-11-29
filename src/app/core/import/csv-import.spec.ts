import { parse } from 'papaparse';
import { Category } from '../models';
import { toCsv } from '../utils/csv';
import {
  ImportOptions,
  duplicateKey,
  guessMapping,
  mappingErrors,
  parseAmount,
  parseDate,
  parseTags,
  validateRows,
} from './csv-import';

const categories: Category[] = [
  { id: 'food', name: 'Alimentation', color: '#4caf50', icon: 'restaurant', isDefault: true },
  { id: 'edu', name: 'Éducation', color: '#2196f3', icon: 'school', isDefault: true },
];
const options: ImportOptions = { currency: 'TND', categories, defaultCategoryId: null, dateFormat: 'auto' };

describe('csv-import', () => {
  it('guesses the columns from the headers (accents and case ignored)', () => {
    expect(guessMapping(['Date', 'Libellé', 'Catégorie', 'Montant (TND)', 'Étiquettes'])).toEqual({
      date: 0,
      description: 1,
      category: 2,
      amount: 3,
      tags: 4,
    });
    // The file exported by the reports page
    expect(guessMapping(['Date', 'Description', 'Catégorie', 'Tags', 'Montant', 'Devise', 'Source'])).toEqual({
      date: 0,
      description: 1,
      category: 2,
      tags: 3,
      amount: 4,
    });
    expect(guessMapping(['a', 'b']).date).toBeNull();
  });

  it('reports mapping problems', () => {
    const none = { date: null, amount: null, category: null, description: null, tags: null };
    expect(mappingErrors(none, null)).toHaveLength(3);
    expect(mappingErrors({ ...none, date: 0, amount: 0 }, 'food')).toEqual([
      'Une même colonne est utilisée deux fois.',
    ]);
  });

  it('parses French and English amounts into minor units', () => {
    expect(parseAmount('12,5', 'TND')).toBe(12500);
    expect(parseAmount('12.500', 'TND')).toBe(12500);
    expect(parseAmount('1 234,567 TND', 'TND')).toBe(1234567);
    expect(parseAmount('1.234,56 €', 'EUR')).toBe(123456);
    expect(parseAmount('1,234.56', 'USD')).toBe(123456);
    expect(parseAmount('12,50', 'EUR')).toBe(1250);
  });

  it('rejects invalid amounts with an explicit message', () => {
    expect(parseAmount('', 'TND')).toBe('Montant manquant.');
    expect(parseAmount('-12', 'TND')).toBe('Le montant doit être strictement positif.');
    expect(parseAmount("'-12", 'TND')).toBe('Le montant doit être strictement positif.');
    expect(parseAmount('0', 'TND')).toBe('Le montant doit être strictement positif.');
    expect(parseAmount('12,345', 'EUR')).toBe('2 décimales maximum en EUR.');
    expect(parseAmount('1-2', 'TND')).toMatch(/illisible/);
  });

  it('parses dates and rejects impossible ones', () => {
    expect(parseDate('29/11/2026', 'auto')).toEqual(new Date(2026, 10, 29));
    expect(parseDate('2026-11-29', 'auto')).toEqual(new Date(2026, 10, 29));
    expect(parseDate('2026-11-29T23:30:00', 'auto')).toEqual(new Date(2026, 10, 29));
    expect(parseDate('29.11.26', 'auto')).toEqual(new Date(2026, 10, 29));
    expect(parseDate('11/29/2026', 'mdy')).toEqual(new Date(2026, 10, 29));
    expect(parseDate('31/02/2026', 'auto')).toMatch(/invalide/);
    expect(parseDate('11/29/2026', 'dmy')).toMatch(/invalide/);
    expect(parseDate('hier', 'auto')).toMatch(/illisible/);
    expect(parseDate('', 'auto')).toBe('Date manquante.');
  });

  it('splits and normalizes tags', () => {
    expect(parseTags('Vacances, #été | vacances')).toEqual(['vacances', 'été']);
    expect(parseTags('')).toEqual([]);
  });

  it('validates each line and reports every error with its line number', () => {
    const mapping = { date: 0, amount: 1, category: 2, description: 3, tags: null };
    const result = validateRows(
      [
        ['29/11/2026', '12,5', 'alimentation', '  Courses   du soir '],
        ['31/02/2026', '-3', 'Inconnue', ''],
        ['2026-11-01', '7', 'education', "'=HYPERLINK()"],
      ],
      mapping,
      options,
      2,
    );
    expect(result.valid.map((r) => [r.line, r.amount, r.categoryId, r.description])).toEqual([
      [2, 12500, 'food', 'Courses du soir'],
      [4, 7000, 'edu', '=HYPERLINK()'],
    ]);
    expect(result.errors).toEqual([
      {
        line: 3,
        messages: [
          'Le montant doit être strictement positif.',
          'Date invalide : « 31/02/2026 ».',
          'Catégorie inconnue : « Inconnue ».',
        ],
        raw: ['31/02/2026', '-3', 'Inconnue', ''],
      },
    ]);
  });

  it('uses the default category for empty or unknown categories', () => {
    const mapping = { date: 0, amount: 1, category: 2, description: null, tags: null };
    const { valid, errors } = validateRows(
      [['2026-11-01', '5', 'Inconnue'], ['2026-11-01', '5', 'Alimentation']],
      mapping,
      { ...options, defaultCategoryId: 'edu' },
    );
    expect(errors).toEqual([]);
    expect(valid.map((r) => [r.categoryId, r.usedDefaultCategory])).toEqual([
      ['edu', true],
      ['food', false],
    ]);
  });

  it('duplicateKey ignores the time, case and accents', () => {
    expect(duplicateKey(new Date(2026, 10, 29, 10), 500, 'Café')).toBe(
      duplicateKey(new Date(2026, 10, 29), 500, ' cafe '),
    );
  });

  it('reads back a file exported by the reports page (round trip through PapaParse)', () => {
    const text = toCsv([
      ['Date', 'Description', 'Catégorie', 'Tags', 'Montant', 'Devise', 'Source'],
      ['2026-11-29', 'Resto "Le Port"; dîner', 'Alimentation', 'sortie, amis', 42.5, 'TND', 'manual'],
      ['2026-11-28', '=1+1', 'Éducation', '', 12.345, 'TND', 'csv'],
    ]);
    const rows = parse<string[]>(text, { skipEmptyLines: 'greedy', delimitersToGuess: [';', ','] }).data;
    const { valid, errors } = validateRows(rows.slice(1), guessMapping(rows[0]), options, 2);
    expect(errors).toEqual([]);
    expect(valid.map((r) => [r.date, r.description, r.categoryId, r.tags, r.amount])).toEqual([
      [new Date(2026, 10, 29), 'Resto "Le Port"; dîner', 'food', ['sortie', 'amis'], 42500],
      [new Date(2026, 10, 28), '=1+1', 'edu', [], 12345],
    ]);
  });
});
