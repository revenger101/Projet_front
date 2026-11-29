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
