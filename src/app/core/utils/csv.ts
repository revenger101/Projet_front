/**
 * CSV export (spec 3.5 and 7).
 * - ";" separator and decimal comma: opens directly in a French Excel / LibreOffice.
 * - UTF-8 with BOM so that Excel shows the accents correctly.
 * - Formula injection: a TEXT cell starting with =, +, - or @ (or tab / carriage
 *   return) would be run as a formula by the spreadsheet. It is prefixed with "'".
 *   Number cells are produced by the application, never typed by the user, and
 *   are written as plain numbers (a negative number stays a number).
 */

export type CsvCell = string | number | null | undefined;

export const CSV_SEPARATOR = ';';

const FORMULA_START = /^[=+\-@\t\r]/;

/** "=HYPERLINK(...)" -> "'=HYPERLINK(...)" */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** One cell: neutralized, then quoted if it holds a separator, a quote or a line break. */
export function csvCell(value: CsvCell, separator = CSV_SEPARATOR): string {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'number'
      ? String(value).replace('.', ',')
      : neutralizeFormula(value);
  return text.includes(separator) || /["\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Rows (header first) -> CSV text, lines separated by CRLF (RFC 4180). */
export function toCsv(rows: CsvCell[][], separator = CSV_SEPARATOR): string {
  return rows.map((row) => row.map((cell) => csvCell(cell, separator)).join(separator)).join('\r\n');
}

/** Makes the browser download `content` as a .csv file. */
export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(['﻿', content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url));
}
