import { Timestamp } from 'firebase/firestore';

/**
 * Firestore data model (spec section 5). Everything lives under users/{uid}.
 *
 * - Amounts are INTEGERS in the currency's minor unit (millimes for TND),
 *   so 12.500 TND is stored as 12500. This avoids floating-point rounding errors.
 * - Dates are Firestore Timestamps, never strings.
 *
 * `id` is the Firestore document id. It is not stored inside the document.
 */

export type CurrencyCode = 'TND' | 'EUR' | 'USD';

export type AlertType = 'budget_threshold' | 'budget_exceeded' | 'unusual' | 'planned_due';

/** users/{uid} */
export interface UserProfile {
  displayName: string;
  email: string;
  currency: CurrencyCode;
  /** Budget alert threshold, in percent (80 by default). */
  alertThreshold: number;
  /** A transaction is "unusual" when amount > unusualFactor x its category's 3-month average. */
  unusualFactor: number;
  /** Turns each alert type on or off. */
  alertsEnabled: Record<AlertType, boolean>;
  createdAt: Timestamp;
}

/** users/{uid}/categories/{id} */
export interface Category {
  id: string;
  name: string;
  /** Hex color, e.g. "#4caf50". */
  color: string;
  /** Material Symbols icon name, e.g. "restaurant". */
  icon: string;
  isDefault: boolean;
}

export type TransactionSource = 'manual' | 'csv' | 'planned';

/** users/{uid}/transactions/{id} */
export interface Transaction {
  id: string;
  /** Integer in minor units (millimes), strictly positive. */
  amount: number;
  date: Timestamp;
  categoryId: string;
  description: string;
  tags: string[];
  source: TransactionSource;
  createdAt: Timestamp;
}

/** users/{uid}/budgets/{YYYYMM_categoryId}: one budget per category per month. */
export interface Budget {
  id: string;
  /** "YYYY-MM" */
  month: string;
  categoryId: string;
  /** Integer in minor units. */
  limit: number;
}

export type Recurrence = 'none' | 'monthly';
export type PlannedStatus = 'planned' | 'paid';

/** users/{uid}/planned/{id} */
export interface PlannedExpense {
  id: string;
  label: string;
  /** Integer in minor units. */
  amount: number;
  dueDate: Timestamp;
  categoryId: string;
  recurrence: Recurrence;
  status: PlannedStatus;
}

/** users/{uid}/notifications/{id} */
export interface AppNotification {
  id: string;
  type: AlertType;
  message: string;
  read: boolean;
  createdAt: Timestamp;
}

/** Document type without its id: what is actually written to Firestore. */
export type WithoutId<T> = Omit<T, 'id'>;
