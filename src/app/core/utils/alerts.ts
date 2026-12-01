import { AlertType, Budget, Category, CurrencyCode, PlannedExpense } from '../models';
import { addDays, monthKey } from './dates';
import { formatMoney } from './money';
import { dueState } from './planned';
import { BudgetStatus, CategoryTotal, budgetStatus } from './stats';

/**
 * Notifications (spec 3.10): pure helpers, tested in alerts.spec.ts.
 *
 * Every notification has a DETERMINISTIC id built from what it is about
 * ("budget_exceeded_202611_food"). Creating it only if that id does not exist yet
 * means the same alert is never sent twice, even from two devices.
 */

/** A planned expense is reminded this many days before its due date (and when late). */
export const REMINDER_DAYS = 3;

/** Fewer previous expenses than this in the category: no average, no "unusual" alert. */
export const MIN_SAMPLE = 3;

/** The security rules accept messages up to 300 characters. */
const MAX_MESSAGE = 300;

/** A notification to create if it does not exist yet. */
export interface AlertCandidate {
  id: string;
  type: AlertType;
  message: string;
}

export const ALERT_LABELS: Record<AlertType, string> = {
  budget_threshold: "Seuil d'alerte de budget atteint",
  budget_exceeded: 'Budget dépassé',
  unusual: 'Dépense inhabituelle',
  planned_due: 'Échéance de dépense planifiée',
};

/** Icon of each type, shown in the notification centre and next to the settings. */
export const ALERT_ICONS: Record<AlertType, string> = {
  budget_threshold: 'warning',
  budget_exceeded: 'error',
  unusual: 'trending_up',
  planned_due: 'event',
};

/** Where a notification leads, and the words of that link. */
export interface AlertTarget {
  route: string;
  queryParams?: Record<string, string>;
  action: string;
}

/**
 * The page a notification is about, read back from its deterministic id:
 * budget alerts open their month, an unusual expense opens that expense.
 */
export function alertTarget(notification: { id: string; type: AlertType }): AlertTarget {
  const { id, type } = notification;
  const rest = id.startsWith(type + '_') ? id.slice(type.length + 1) : '';
  switch (type) {
    case 'budget_threshold':
    case 'budget_exceeded': {
      const match = /^(\d{4})(\d{2})_/.exec(rest);
      if (!match) return { route: '/budgets', action: 'Voir les budgets' };
      const [, year, month] = match;
      return {
        route: '/budgets',
        queryParams: { month: `${year}-${month}` },
        action: `Voir les budgets de ${monthYear.format(new Date(+year, +month - 1, 1))}`,
      };
    }
    case 'unusual':
      return rest
        ? { route: '/transactions', queryParams: { open: rest }, action: 'Voir la dépense' }
        : { route: '/transactions', action: 'Voir les dépenses' };
    case 'planned_due':
      return { route: '/planned', action: 'Voir les dépenses planifiées' };
    default:
      return { route: '/dashboard', action: 'Voir le tableau de bord' };
  }
}

const longDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const monthYear = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });

function clip(message: string): string {
  return message.length > MAX_MESSAGE ? message.slice(0, MAX_MESSAGE - 1) + '…' : message;
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)} %`;
}

function ymd(date: Date): string {
  return monthKey(date).replace('-', '') + String(date.getDate()).padStart(2, '0');
}

// ---------- Unusual expense ----------

export interface UnusualResult {
  /** Average expense of the category over the period (minor units). */
  average: number;
  /** amount / average */
  ratio: number;
  unusual: boolean;
}

/**
 * "Montant supérieur à N fois la moyenne de sa catégorie sur les 3 derniers mois".
 * The average is the mean amount of the category's previous expenses.
 * null when there are fewer than MIN_SAMPLE of them (an average of 1 or 2 means little).
 */
export function unusualCheck(amount: number, previous: number[], factor: number): UnusualResult | null {
  if (previous.length < MIN_SAMPLE) return null;
  const average = previous.reduce((sum, a) => sum + a, 0) / previous.length;
  if (average <= 0) return null;
  const ratio = amount / average;
  return { average: Math.round(average), ratio, unusual: ratio > factor };
}

/** Start of the "3 derniers mois" window before a date (same day, 3 months earlier). */
export function threeMonthsBefore(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() - 3, date.getDate());
}

export function unusualAlert(
  transaction: { id: string; amount: number; description: string },
  category: Category | undefined,
  result: UnusualResult,
  currency: CurrencyCode,
): AlertCandidate {
  const what = transaction.description ? `« ${transaction.description} » : ` : '';
  const ratio = result.ratio.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return {
    id: `unusual_${transaction.id}`,
    type: 'unusual',
    message: clip(
      `${what}${formatMoney(transaction.amount, currency)} en ${category?.name ?? 'catégorie inconnue'}, ` +
        `soit ${ratio} fois votre dépense moyenne dans cette catégorie sur 3 mois ` +
        `(${formatMoney(result.average, currency)}).`,
    ),
  };
}

// ---------- Budgets ----------

/**
 * One alert per budget of the month at or above the threshold:
 * "budget_exceeded" above 100 %, otherwise "budget_threshold".
 */
export function budgetAlerts(
  budgets: Budget[],
  totals: CategoryTotal[],
  categories: Map<string, Category>,
  threshold: number,
  currency: CurrencyCode,
): AlertCandidate[] {
  const spentBy = new Map(totals.map((t) => [t.categoryId, t.total]));
  const alerts: AlertCandidate[] = [];
  for (const budget of budgets) {
    const category = categories.get(budget.categoryId);
    if (!category || budget.limit <= 0) continue;
    const spent = spentBy.get(budget.categoryId) ?? 0;
    const ratio = spent / budget.limit;
    const status: BudgetStatus = budgetStatus(ratio, threshold);
    if (status === 'ok') continue;

    const [year, month] = budget.month.split('-').map(Number);
    const label = monthYear.format(new Date(year, month - 1, 1));
    const amounts = `${formatMoney(spent, currency)} dépensés sur ${formatMoney(budget.limit, currency)}`;
    const type: AlertType = status === 'exceeded' ? 'budget_exceeded' : 'budget_threshold';
    alerts.push({
      id: `${type}_${budget.month.replace('-', '')}_${budget.categoryId}`,
      type,
      message: clip(
        status === 'exceeded'
          ? `Budget « ${category.name} » de ${label} dépassé : ${amounts} (${percent(ratio)}).`
          : `Budget « ${category.name} » de ${label} : ${percent(ratio)} consommé (${amounts}).`,
      ),
    });
  }
  return alerts;
}

// ---------- Planned expenses ----------

/** One reminder per unpaid due date, from REMINDER_DAYS days before (late ones included). */
export function plannedReminders(
  planned: PlannedExpense[],
  today: Date,
  currency: CurrencyCode,
): AlertCandidate[] {
  const limit = addDays(today, REMINDER_DAYS + 1);
  const alerts: AlertCandidate[] = [];
  for (const item of planned) {
    if (item.status !== 'planned') continue;
    const dueDate = item.dueDate.toDate();
    if (dueDate >= limit) continue;

    const { state, days } = dueState(dueDate, today);
    const amount = formatMoney(item.amount, currency);
    const date = longDate.format(dueDate);
    let when: string;
    if (state === 'overdue') when = `était à payer le ${date}`;
    else if (state === 'today') when = "est à payer aujourd'hui";
    else if (days === 1) when = `est à payer demain (${date})`;
    else when = `est à payer dans ${days} jours (${date})`;
    alerts.push({
      id: `planned_due_${item.id}_${ymd(dueDate)}`,
      type: 'planned_due',
      message: clip(`« ${item.label} » (${amount}) ${when}.`),
    });
  }
  return alerts;
}
