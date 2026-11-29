import { Category, UserProfile, WithoutId } from '../models';

/** Categories created automatically at sign-up (spec 3.8). The key is used as the document id. */
export const DEFAULT_CATEGORIES: Record<string, WithoutId<Category>> = {
  food: { name: 'Alimentation', color: '#cf6a1e', icon: 'restaurant', isDefault: true },
  transport: { name: 'Transport', color: '#2f78b5', icon: 'directions_car', isDefault: true },
  housing: { name: 'Logement', color: '#93653f', icon: 'home', isDefault: true },
  bills: { name: 'Factures', color: '#8a5ab5', icon: 'receipt_long', isDefault: true },
  health: { name: 'Santé', color: '#1e8a87', icon: 'medical_services', isDefault: true },
  leisure: { name: 'Loisirs', color: '#3e8e5e', icon: 'sports_esports', isDefault: true },
  shopping: { name: 'Shopping', color: '#b83b6b', icon: 'shopping_bag', isDefault: true },
  education: { name: 'Éducation', color: '#5563c1', icon: 'school', isDefault: true },
  other: { name: 'Autres', color: '#64748b', icon: 'category', isDefault: true },
};

/** Profile defaults (spec 3.1: TND currency; 3.6: 80 % threshold). */
export const DEFAULT_PROFILE_SETTINGS: Pick<
  UserProfile,
  'currency' | 'alertThreshold' | 'unusualFactor' | 'alertsEnabled'
> = {
  currency: 'TND',
  alertThreshold: 80,
  unusualFactor: 3,
  alertsEnabled: {
    budget_threshold: true,
    budget_exceeded: true,
    unusual: true,
    planned_due: true,
  },
};

/** Color of a transaction whose category no longer exists (same as the CSS token --app-unknown-category). */
export const UNKNOWN_CATEGORY_COLOR = '#64748b';
