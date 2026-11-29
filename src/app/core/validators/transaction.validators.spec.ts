import { FormControl } from '@angular/forms';
import { Category } from '../models';
import { normalizeTag } from '../utils/tags';
import { categoryExists, maxDecimals, maxItems } from './transaction.validators';

const food: Category = { id: 'food', name: 'Alimentation', color: '#ef6c00', icon: 'restaurant', isDefault: true };

describe('transaction validators', () => {
  it('categoryExists accepts a known category and rejects an unknown one', () => {
    const validator = categoryExists(() => new Map([['food', food]]));
    expect(validator(new FormControl('food'))).toBeNull();
    expect(validator(new FormControl('deleted'))).toEqual({ unknownCategory: true });
    expect(validator(new FormControl(''))).toBeNull();
  });

  it('maxDecimals allows 3 decimals for TND, 2 for EUR', () => {
    const tnd = maxDecimals(() => 3);
    expect(tnd(new FormControl(12.505))).toBeNull();
    expect(tnd(new FormControl(0.001))).toBeNull();
    expect(tnd(new FormControl(12.5055))).toEqual({ decimals: { max: 3 } });
    const eur = maxDecimals(() => 2);
    expect(eur(new FormControl(19.99))).toBeNull();
    expect(eur(new FormControl(19.999))).toEqual({ decimals: { max: 2 } });
  });

  it('maxItems limits the number of tags', () => {
    expect(maxItems(2)(new FormControl(['a', 'b']))).toBeNull();
    expect(maxItems(2)(new FormControl(['a', 'b', 'c']))).toEqual({ maxItems: { max: 2 } });
  });

  it('normalizeTag trims, lowercases and removes the leading #', () => {
    expect(normalizeTag('  #Vacances   Été ')).toBe('vacances été');
    expect(normalizeTag('   ')).toBe('');
  });
});
