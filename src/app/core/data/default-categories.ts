import { Category, UserProfile, WithoutId } from '../models';

/** Categories created automatically at sign-up (spec 3.8). The key is used as the document id. */
export const DEFAULT_CATEGORIES: Record<string, WithoutId<Category>> = {
  food: { name: 'Alimentation', color: '#ef6c00', icon: 'restaurant', isDefault: true },
  transport: { name: 'Transport', color: '#1e88e5', icon: 'directions_car', isDefault: true },
  housing: { name: 'Logement', color: '#6d4c41', icon: 'home', isDefault: true },
  bills: { name: 'Factures', color: '#8e24aa', icon: 'receipt_long', isDefault: true },
  health: { name: 'Santé', color: '#e53935', icon: 'medical_services', isDefault: true },
  leisure: { name: 'Loisirs', color: '#43a047', icon: 'sports_esports', isDefault: true },
  shopping: { name: 'Shopping', color: '#d81b60', icon: 'shopping_bag', isDefault: true },
  education: { name: 'Éducation', color: '#3949ab', icon: 'school', isDefault: true },
  other: { name: 'Autres', color: '#757575', icon: 'category', isDefault: true },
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
