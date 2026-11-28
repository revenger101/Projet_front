import { ValidatorFn } from '@angular/forms';
import { Category } from '../models';

/** Lowercase, trimmed, without accents: "  Éducation " and "education" are the same name. */
export function normalizeName(value: string): string {
  return value.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Required, and not only spaces (Validators.required accepts "   "). */
export const notBlank: ValidatorFn = (control) =>
  typeof control.value === 'string' && control.value.trim().length > 0 ? null : { required: true };

/**
 * Custom validator: the name must not already be used by another category.
 * `categories` is a function (e.g. a signal) so the check always uses the current list.
 */
export function uniqueCategoryName(categories: () => Category[], ignoreId?: string): ValidatorFn {
  return (control) => {
    const name = normalizeName(String(control.value ?? ''));
    if (!name) return null;
    const taken = categories().some((c) => c.id !== ignoreId && normalizeName(c.name) === name);
    return taken ? { duplicate: true } : null;
  };
}
