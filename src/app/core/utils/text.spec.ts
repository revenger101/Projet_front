import { initialsOf, normalizeText } from './text';

describe('normalizeText', () => {
  it('ignores case, accents and surrounding spaces', () => {
    expect(normalizeText('  Éducation ')).toBe(normalizeText('education'));
  });
});

describe('initialsOf', () => {
  it('takes the first letters of the first two words of the name', () => {
    expect(initialsOf('Compte démo', 'demo@example.com')).toBe('CD');
    expect(initialsOf('  amine ben salah ', null)).toBe('AB');
    expect(initialsOf('Élodie', null)).toBe('É');
  });

  it('falls back to the email, then to a question mark', () => {
    expect(initialsOf('', 'sami@example.com')).toBe('S');
    expect(initialsOf(null, undefined)).toBe('?');
  });
});
