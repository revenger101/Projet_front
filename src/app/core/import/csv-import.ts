import { Category, CurrencyCode } from '../models';
import { CURRENCY_DECIMALS, MAX_AMOUNT } from '../utils/money';
import { MAX_TAGS, normalizeTag } from '../utils/tags';
import { normalizeText } from '../utils/text';

/**
 * CSV import (spec 3.7): column mapping, then line-by-line validation.
 * Pure functions (no Angular, no Firestore) so they can be unit-tested.
 */

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
export const MAX_DESCRIPTION_LENGTH = 200;

export const IMPORT_FIELDS = ['date', 'amount', 'category', 'description', 'tags'] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  date: 'Date',
  amount: 'Montant',
  category: 'Catégorie',
  description: 'Description',
  tags: 'Tags',
};

/** Column index used for each field; null = not imported. */
export type ColumnMapping = Record<ImportField, number | null>;

export type DateFormat = 'auto' | 'dmy' | 'ymd' | 'mdy';

export const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  auto: 'Automatique (jj/mm/aaaa ou aaaa-mm-jj)',
  dmy: 'jj/mm/aaaa',
  ymd: 'aaaa-mm-jj',
  mdy: 'mm/jj/aaaa (format américain)',
};

export interface ImportOptions {
  currency: CurrencyCode;
  categories: Category[];
  /** Used when the category is empty or unknown; null = such lines are rejected. */
  defaultCategoryId: string | null;
  dateFormat: DateFormat;
}

/** A valid line, ready to be written (`amount` in minor units). */
export interface ImportedRow {
  /** Line number in the file (header included), for the reports. */
  line: number;
  amount: number;
  date: Date;
  categoryId: string;
  description: string;
  tags: string[];
  /** The category was empty or unknown: the default category was used. */
  usedDefaultCategory: boolean;
}

export interface RowError {
  line: number;
  messages: string[];
  raw: string[];
}

export interface ValidationResult {
  valid: ImportedRow[];
  errors: RowError[];
}

// ---------- Column mapping ----------

/** Words recognized in the headers (compared without accents or case). */
const HEADER_HINTS: Record<ImportField, string[]> = {
  date: ['date', 'jour', 'day'],
  amount: ['montant', 'amount', 'somme', 'debit', 'prix', 'price', 'valeur', 'total'],
  category: ['categorie', 'category', 'rubrique', 'type'],
  description: ['description', 'libelle', 'label', 'intitule', 'note', 'commentaire', 'memo', 'objet'],
  tags: ['tag', 'etiquette', 'mots-cles', 'mots cles'],
};

/** Guesses the mapping from the header row; each column is used at most once. */
export function guessMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = { date: null, amount: null, category: null, description: null, tags: null };
  const used = new Set<number>();
  const normalized = headers.map((h) => normalizeText(h ?? ''));
  for (const field of IMPORT_FIELDS) {
    const index = normalized.findIndex(
      (header, i) => !used.has(i) && HEADER_HINTS[field].some((hint) => header.includes(hint)),
    );
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** Problems of the mapping itself (shown before validating the lines). */
export function mappingErrors(mapping: ColumnMapping, defaultCategoryId: string | null): string[] {
  const errors: string[] = [];
  if (mapping.date === null) errors.push('Choisissez la colonne de la date.');
  if (mapping.amount === null) errors.push('Choisissez la colonne du montant.');
  if (mapping.category === null && !defaultCategoryId) {
    errors.push('Choisissez la colonne de la catégorie, ou une catégorie par défaut.');
  }
  const columns = Object.values(mapping).filter((c): c is number => c !== null);
  if (new Set(columns).size !== columns.length) errors.push('Une même colonne est utilisée deux fois.');
  return errors;
}

// ---------- Cell parsers ----------

/**
 * Removes the "'" added by a CSV export in front of =, +, - or @ (formula
 * neutralization, see core/utils/csv.ts), so an exported file imports back.
 */
export function unneutralize(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

/**
 * "12,500" / "12.5" / "1 234,56 TND" / "1,234.56" -> minor units.
 * With both "," and ".", the last one is the decimal separator.
 * Returns an error message instead of a number when the amount is invalid.
 */
export function parseAmount(raw: string, currency: CurrencyCode): number | string {
  let text = unneutralize(raw.trim())
    .replace(/[\s  ]/g, '')
    .replace(/[^\d.,+-]/g, ''); // currency symbols, letters
  if (!text || !/\d/.test(text)) return 'Montant manquant.';

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    text = text.split(thousands).join('').replace(decimal, '.');
  } else {
    text = text.replace(',', '.');
  }
  if (!/^[+-]?\d+(\.\d+)?$/.test(text)) return `Montant illisible : « ${raw.trim()} ».`;

  const value = Number(text);
  if (value <= 0) return 'Le montant doit être strictement positif.';
  if (value > MAX_AMOUNT) return 'Montant trop élevé.';
  const decimals = CURRENCY_DECIMALS[currency];
  const fraction = text.split('.')[1] ?? '';
  if (fraction.replace(/0+$/, '').length > decimals) {
    return `${decimals} décimales maximum en ${currency}.`;
  }
  return Math.round(value * 10 ** decimals);
}

function makeDate(year: number, month: number, day: number): Date | null {
  if (year < 100) year += 2000;
  const date = new Date(year, month - 1, day);
  // Rejects 31/02, 13/13...
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

/**
 * "29/11/2026", "29-11-26", "2026-11-29", "2026-11-29T10:00:00" -> local date (time ignored).
 * Returns an error message when the date is invalid.
 */
export function parseDate(raw: string, format: DateFormat): Date | string {
  const text = raw.trim().split(/[ T]/)[0];
  if (!text) return 'Date manquante.';
  const parts = text.split(/[/.-]/).map((p) => p.trim());
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) {
    return `Date illisible : « ${raw.trim()} ».`;
  }
  const [a, b, c] = parts.map(Number);
  const resolved = format === 'auto' ? (parts[0].length === 4 ? 'ymd' : 'dmy') : format;
  const date =
    resolved === 'ymd' ? makeDate(a, b, c) : resolved === 'mdy' ? makeDate(c, a, b) : makeDate(c, b, a);
  if (!date) return `Date invalide : « ${raw.trim()} ».`;
  if (date.getFullYear() < 1900 || date.getFullYear() > 2100) return 'Année hors limites.';
  return date;
}

/** "vacances, Été | #voyage" -> ["vacances", "été", "voyage"] */
export function parseTags(raw: string): string[] {
  return [...new Set(raw.split(/[,;|]/).map(normalizeTag).filter(Boolean))];
}

// ---------- Line-by-line validation ----------

/**
 * Validates every line. `firstLine` is the file line number of rows[0]
 * (2 when the file has a header row).
 */
export function validateRows(
  rows: string[][],
  mapping: ColumnMapping,
  options: ImportOptions,
  firstLine = 1,
): ValidationResult {
  const byName = new Map(options.categories.map((c) => [normalizeText(c.name), c.id]));
  const ids = new Set(options.categories.map((c) => c.id));
  const cell = (row: string[], field: ImportField) => {
    const index = mapping[field];
    return index === null ? '' : unneutralize((row[index] ?? '').trim());
  };

  const valid: ImportedRow[] = [];
  const errors: RowError[] = [];
  rows.forEach((row, i) => {
    const line = firstLine + i;
    const messages: string[] = [];

    const amount = parseAmount(cell(row, 'amount'), options.currency);
    if (typeof amount === 'string') messages.push(amount);

    const date = parseDate(cell(row, 'date'), options.dateFormat);
    if (typeof date === 'string') messages.push(date);

    const categoryText = cell(row, 'category');
    let categoryId = byName.get(normalizeText(categoryText)) ?? (ids.has(categoryText) ? categoryText : null);
    const usedDefaultCategory = !categoryId;
    if (!categoryId) {
      if (options.defaultCategoryId) categoryId = options.defaultCategoryId;
      else messages.push(categoryText ? `Catégorie inconnue : « ${categoryText} ».` : 'Catégorie manquante.');
    }

    const description = cell(row, 'description').replace(/\s+/g, ' ');
    if (description.length > MAX_DESCRIPTION_LENGTH) {
      messages.push(`Description trop longue (${MAX_DESCRIPTION_LENGTH} caractères maximum).`);
    }

    const tags = parseTags(cell(row, 'tags'));
    if (tags.length > MAX_TAGS) messages.push(`${MAX_TAGS} tags maximum.`);

    if (messages.length) {
      errors.push({ line, messages, raw: row });
    } else {
      valid.push({
        line,
        amount: amount as number,
        date: date as Date,
        categoryId: categoryId!,
        description,
        tags,
        usedDefaultCategory,
      });
    }
  });
  return { valid, errors };
}

/** Same day, same amount, same description: probably already imported. */
export function duplicateKey(date: Date, amount: number, description: string): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}|${amount}|${normalizeText(description)}`;
}
