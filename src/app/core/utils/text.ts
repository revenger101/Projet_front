/** Lowercase, trimmed, without accents: "  Éducation " and "education" compare equal. */
export function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Avatar initials: first letters of the first two words of the name, else of the email. */
export function initialsOf(displayName: string | null | undefined, email: string | null | undefined): string {
  const words = (displayName ?? '').trim().split(/\s+/).filter(Boolean);
  const letters = words.length ? words.slice(0, 2).map((w) => [...w][0]) : [[...(email ?? '').trim()][0] ?? '?'];
  return letters.join('').toLocaleUpperCase('fr');
}
