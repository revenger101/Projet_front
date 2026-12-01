export interface CategoryColor {
  value: string;
  /** Read by screen readers instead of the hex code. */
  name: string;
}

/**
 * Preset colors offered in the category form (a custom color can also be picked).
 * Mid tones: a white icon stays readable on them (>= 3:1) and they stand out on
 * both the light and the dark cards (>= 3:1). No yellow-orange or olive green:
 * those are the budget status colors.
 */
export const CATEGORY_COLORS: CategoryColor[] = [
  { value: '#c2412d', name: 'Brique' },
  { value: '#cf6a1e', name: 'Orange' },
  { value: '#93653f', name: 'Brun' },
  { value: '#b83b6b', name: 'Framboise' },
  { value: '#8a5ab5', name: 'Violet' },
  { value: '#5563c1', name: 'Indigo' },
  { value: '#2f78b5', name: 'Bleu' },
  { value: '#1e8a87', name: 'Turquoise' },
  { value: '#3e8e5e', name: 'Vert' },
  { value: '#64748b', name: 'Ardoise' },
];

export interface IconGroup {
  label: string;
  /** Material Symbols names, with the French word read by screen readers. */
  icons: { name: string; label: string }[];
}

/** Icons offered in the category form, grouped by theme to be found quickly. */
export const CATEGORY_ICON_GROUPS: IconGroup[] = [
  {
    label: 'Alimentation',
    icons: [
      { name: 'restaurant', label: 'Restaurant' },
      { name: 'local_grocery_store', label: 'Courses' },
      { name: 'bakery_dining', label: 'Boulangerie' },
      { name: 'local_cafe', label: 'Café' },
      { name: 'fastfood', label: 'Restauration rapide' },
      { name: 'local_bar', label: 'Sorties' },
    ],
  },
  {
    label: 'Transport',
    icons: [
      { name: 'directions_car', label: 'Voiture' },
      { name: 'local_gas_station', label: 'Carburant' },
      { name: 'directions_bus', label: 'Bus' },
      { name: 'local_taxi', label: 'Taxi' },
      { name: 'two_wheeler', label: 'Deux-roues' },
      { name: 'flight', label: 'Avion' },
    ],
  },
  {
    label: 'Logement et factures',
    icons: [
      { name: 'home', label: 'Maison' },
      { name: 'receipt_long', label: 'Facture' },
      { name: 'bolt', label: 'Électricité' },
      { name: 'water_drop', label: 'Eau' },
      { name: 'wifi', label: 'Internet' },
      { name: 'phone_iphone', label: 'Téléphone' },
      { name: 'build', label: 'Travaux' },
    ],
  },
  {
    label: 'Santé et sport',
    icons: [
      { name: 'medical_services', label: 'Santé' },
      { name: 'medication', label: 'Pharmacie' },
      { name: 'fitness_center', label: 'Sport' },
      { name: 'spa', label: 'Bien-être' },
    ],
  },
  {
    label: 'Loisirs et achats',
    icons: [
      { name: 'sports_esports', label: 'Jeux' },
      { name: 'movie', label: 'Cinéma' },
      { name: 'music_note', label: 'Musique' },
      { name: 'beach_access', label: 'Vacances' },
      { name: 'shopping_bag', label: 'Shopping' },
      { name: 'checkroom', label: 'Vêtements' },
      { name: 'devices', label: 'Électronique' },
      { name: 'card_giftcard', label: 'Cadeau' },
    ],
  },
  {
    label: 'Famille et études',
    icons: [
      { name: 'school', label: 'École' },
      { name: 'menu_book', label: 'Livres' },
      { name: 'child_care', label: 'Enfants' },
      { name: 'family_restroom', label: 'Famille' },
      { name: 'pets', label: 'Animaux' },
    ],
  },
  {
    label: 'Divers',
    icons: [
      { name: 'category', label: 'Général' },
      { name: 'savings', label: 'Épargne' },
      { name: 'account_balance', label: 'Banque' },
      { name: 'work', label: 'Travail' },
      { name: 'volunteer_activism', label: 'Dons' },
    ],
  },
];
