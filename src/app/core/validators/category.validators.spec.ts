import { FormControl } from '@angular/forms';
import { Category } from '../models';
import { normalizeName, notBlank, uniqueCategoryName } from './category.validators';

const categories: Category[] = [
  { id: 'education', name: 'Éducation', color: '#3949ab', icon: 'school', isDefault: true },
  { id: 'food', name: 'Alimentation', color: '#ef6c00', icon: 'restaurant', isDefault: true },
];

describe('category validators', () => {
  it('normalizes case, spaces and accents', () => {
    expect(normalizeName('  Éducation ')).toBe('education');
  });

  it('notBlank rejects empty and whitespace-only values', () => {
    expect(notBlank(new FormControl(''))).toEqual({ required: true });
    expect(notBlank(new FormControl('   '))).toEqual({ required: true });
    expect(notBlank(new FormControl('Sport'))).toBeNull();
  });

  it('uniqueCategoryName rejects an existing name, whatever the case or accents', () => {
    const validator = uniqueCategoryName(() => categories);
    expect(validator(new FormControl('education'))).toEqual({ duplicate: true });
    expect(validator(new FormControl(' ALIMENTATION'))).toEqual({ duplicate: true });
    expect(validator(new FormControl('Sport'))).toBeNull();
  });

  it('uniqueCategoryName ignores the category being edited', () => {
    const validator = uniqueCategoryName(() => categories, 'education');
    expect(validator(new FormControl('Education'))).toBeNull();
  });
});
