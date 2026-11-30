import { CurrencyCode } from '../models';

/** Number of decimals of each currency's minor unit (1 TND = 1000 millimes). */
export const CURRENCY_DECIMALS: Record<CurrencyCode, number> = {
  TND: 3,
  EUR: 2,
  USD: 2,
};

/** Largest amount a user can enter, in major units (keeps minor units far below 2^53). */
export const MAX_AMOUNT = 1_000_000_000;

export const SUPPORTED_CURRENCIES = Object.keys(CURRENCY_DECIMALS) as CurrencyCode[];

/** 12.5 TND -> 12500 millimes. Use this when saving a user-entered amount. */
export function toMinorUnits(value: number, currency: CurrencyCode): number {
  return Math.round(value * 10 ** CURRENCY_DECIMALS[currency]);
}

/** 12500 millimes -> 12.5 TND. Use this to pre-fill an edit form. */
export function fromMinorUnits(minor: number, currency: CurrencyCode): number {
  return minor / 10 ** CURRENCY_DECIMALS[currency];
}

/** 12500 -> "12,500 TND" (French formatting). */
export function formatMoney(minor: number, currency: CurrencyCode, locale = 'fr-FR'): string {
  const decimals = CURRENCY_DECIMALS[currency];
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(fromMinorUnits(minor, currency));
}

/**
 * The number and the currency apart, to set them in two sizes (dashboard hero):
 * 1245300 TND -> { amount: "1 245,300", currency: "TND" }.
 */
export function splitMoney(
  minor: number,
  currency: CurrencyCode,
  locale = 'fr-FR',
): { amount: string; currency: string } {
  const decimals = CURRENCY_DECIMALS[currency];
  const parts = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).formatToParts(fromMinorUnits(minor, currency));
  const symbol = parts.find((p) => p.type === 'currency')?.value ?? currency;
  const amount = parts
    .filter((p) => p.type !== 'currency' && p.type !== 'literal')
    .map((p) => p.value)
    .join('');
  return { amount, currency: symbol };
}

/** Name shown next to each code in the currency picker. */
export const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  TND: 'Dinar tunisien',
  EUR: 'Euro',
  USD: 'Dollar américain',
};

/** Accepted exchange rates when changing currency (1 old unit = rate new units). */
export const MIN_RATE = 0.0001;
export const MAX_RATE = 1000;

/**
 * Converts a stored amount to another currency at a fixed rate
 * (1 `from` = `rate` `to`), handling the change of minor unit:
 * 12500 millimes (12,500 TND) at 0.3 -> 375 cents (3,75 EUR).
 * The result stays a positive integer (minimum 1 minor unit), as the rules require.
 */
export function convertMinorUnits(
  minor: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rate: number,
): number {
  const shift = CURRENCY_DECIMALS[to] - CURRENCY_DECIMALS[from];
  // Divide rather than multiply by 0.1: 12345 / 10 is exact, 12345 * 0.1 is not.
  const value = shift >= 0 ? minor * rate * 10 ** shift : (minor * rate) / 10 ** -shift;
  return Math.max(1, Math.round(value));
}
