import { ValidatorFn } from '@angular/forms';
import { Category } from '../models';

/**
 * Custom validator (spec 3.8): the selected category must exist in the user's categories.
 * `categoriesById` is a function (a signal) so the check always uses the current list.
 */
export function categoryExists(categoriesById: () => Map<string, Category>): ValidatorFn {
  return (control) => {
    const id = control.value as string | null;
    if (!id) return null; // "required" reports the empty case
    return categoriesById().has(id) ? null : { unknownCategory: true };
  };
}

/**
 * The amount cannot have more decimals than the currency's minor unit
 * (3 for TND: 12.505 is valid, 12.5055 is not).
 */
export function maxDecimals(decimals: () => number): ValidatorFn {
  return (control) => {
    const value = control.value;
    if (value === null || value === undefined || value === '') return null;
    const scaled = Number(value) * 10 ** decimals();
    return Math.abs(scaled - Math.round(scaled)) < 1e-6 ? null : { decimals: { max: decimals() } };
  };
}

/** A list control (tags) cannot hold more than `max` items. */
export function maxItems(max: number): ValidatorFn {
  return (control) =>
    Array.isArray(control.value) && control.value.length > max ? { maxItems: { max } } : null;
}
