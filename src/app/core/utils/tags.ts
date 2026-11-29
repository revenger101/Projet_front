/** Maximum number of tags per transaction (also enforced by the Firestore rules). */
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** "  #Vacances   Été " -> "vacances été". Tags are stored normalized so filtering is exact. */
export function normalizeTag(value: string): string {
  return value
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('fr')
    .slice(0, MAX_TAG_LENGTH)
    .trim();
}
