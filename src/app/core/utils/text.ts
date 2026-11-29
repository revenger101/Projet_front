/** Lowercase, trimmed, without accents: "  Éducation " and "education" compare equal. */
export function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}
