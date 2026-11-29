import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Timestamp, collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { LoadState, withLoadState } from '../firebase/firestore-utils';
import { Budget, Transaction } from '../models';
import {
  AlertCandidate,
  budgetAlerts,
  plannedReminders,
  threeMonthsBefore,
  unusualAlert,
  unusualCheck,
} from '../utils/alerts';
import { addDays, addMonths, monthKey, startOfDay, startOfMonth } from '../utils/dates';
import { totalsByCategory } from '../utils/stats';
import { BudgetService } from './budget.service';
import { CategoryService } from './category.service';
import { NotificationService } from './notification.service';
import { PlannedService } from './planned.service';
import { ProfileService } from './profile.service';
import { TransactionService } from './transaction.service';

/** How often "today" is refreshed (a tab left open overnight still sends tomorrow's reminders). */
const CLOCK_TICK_MS = 15 * 60 * 1000;

/**
 * Creates the notifications (spec 3.10). Started by the shell, so it runs while the user is signed in.
 *
 * - Budget alerts and planned expense reminders come from a WATCHER: real-time
 *   listeners on the current month (budgets, expenses) and on the unpaid planned
 *   expenses. Any change — an expense typed in, a CSV import, a planned expense
 *   paid, a budget lowered, even from another device — is checked the same way.
 * - Unusual expenses are checked when an expense is added (checkUnusual).
 *
 * There is no backend: the rules only let the user write their own notifications,
 * and the deterministic ids prevent duplicates.
 */
@Injectable({ providedIn: 'root' })
export class AlertService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);
  private readonly profile = inject(ProfileService);
  private readonly categories = inject(CategoryService);
  private readonly budgets = inject(BudgetService);
  private readonly transactions = inject(TransactionService);
  private readonly planned = inject(PlannedService);
  private readonly notifications = inject(NotificationService);

  private readonly today = signal(startOfDay(new Date()), {
    equal: (a, b) => a.getTime() === b.getTime(),
  });
  private readonly month = computed(() => monthKey(this.today()));

  /** "uid|2026-11", or null when signed out: restarts the month listeners. */
  private readonly listenKey = computed(() => {
    const uid = this.auth.uid();
    return uid ? `${uid}|${this.month()}` : null;
  });

  private readonly budgetState = toSignal(
    toObservable(this.listenKey).pipe(
      switchMap((key) =>
        key ? withLoadState(() => this.budgets.listenMonth(this.month())) : of(null),
      ),
    ),
    { initialValue: null as LoadState<Budget[]> | null },
  );

  private readonly spendingState = toSignal(
    toObservable(this.listenKey).pipe(
      switchMap((key) => {
        if (!key) return of(null);
        const from = startOfMonth(this.today());
        return withLoadState(() =>
          this.transactions.listenRange({ from, to: addMonths(from, 1) }),
        );
      }),
    ),
    { initialValue: null as LoadState<Transaction[]> | null },
  );

  /** Every alert that should exist right now, or null while the data is loading. */
  private readonly candidates = computed<AlertCandidate[] | null>(() => {
    const profile = this.profile.profile();
    const budgetState = this.budgetState();
    const spendingState = this.spendingState();
    const plannedState = this.planned.activeState();
    if (
      !profile ||
      this.profile.converting() ||
      !this.categories.loaded() ||
      budgetState?.status !== 'ready' ||
      spendingState?.status !== 'ready' ||
      plannedState.status !== 'ready'
    ) {
      return null;
    }

    const currency = this.profile.currency();
    const alerts: AlertCandidate[] = [];
    alerts.push(
      ...budgetAlerts(
        budgetState.value,
        totalsByCategory(spendingState.value),
        this.categories.byId(),
        this.profile.alertRatio(),
        currency,
      ).filter((a) => this.profile.alertEnabled(a.type)),
    );
    if (this.profile.alertEnabled('planned_due')) {
      alerts.push(...plannedReminders(plannedState.value, this.today(), currency));
    }
    return alerts;
  });

  /** Ids already handled in this session ("uid/id"): each one is written at most once. */
  private readonly handled = new Set<string>();

  constructor() {
    const timer = setInterval(() => this.today.set(startOfDay(new Date())), CLOCK_TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    effect(() => {
      const candidates = this.candidates();
      const uid = this.auth.uid();
      if (candidates && uid) untracked(() => this.createAll(uid, candidates));
    });
  }

  /**
   * "Transaction inhabituelle": amount > N x the mean of the category's expenses
   * over the 3 months before it (N = unusualFactor of the profile).
   * Reads that window once (where categoryId + date range: composite index categoryId/date).
   */
  async checkUnusual(transaction: {
    id: string;
    amount: number;
    date: Date;
    categoryId: string;
    description: string;
  }): Promise<void> {
    const uid = this.auth.uid();
    if (!uid || !this.profile.alertEnabled('unusual')) return;

    const snapshot = await getDocs(
      query(
        collection(this.db, 'users', uid, 'transactions'),
        where('categoryId', '==', transaction.categoryId),
        where('date', '>=', Timestamp.fromDate(threeMonthsBefore(transaction.date))),
        where('date', '<', Timestamp.fromDate(addDays(transaction.date, 1))),
        orderBy('date', 'desc'),
      ),
    );
    const previous = snapshot.docs
      .filter((d) => d.id !== transaction.id)
      .map((d) => (d.data() as Transaction).amount);
    const result = unusualCheck(transaction.amount, previous, this.profile.unusualFactor());
    if (!result?.unusual) return;

    const category = this.categories.byId().get(transaction.categoryId);
    await this.createAll(uid, [unusualAlert(transaction, category, result, this.profile.currency())]);
  }

  private async createAll(uid: string, alerts: AlertCandidate[]): Promise<void> {
    for (const alert of alerts) {
      const key = `${uid}/${alert.id}`;
      if (this.handled.has(key)) continue;
      this.handled.add(key);
      try {
        await this.notifications.createIfAbsent(alert);
      } catch (error) {
        // Offline or refused: try again on the next change.
        this.handled.delete(key);
        console.error('Notification not created', alert.id, error);
      }
    }
  }
}
