import { Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  DocumentReference,
  QueryDocumentSnapshot,
  collection,
  doc,
  getCountFromServer,
  getDocs,
  updateDoc,
} from 'firebase/firestore';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { BATCH_LIMIT, BatchOperation, commitInChunks, listenToDoc } from '../firebase/firestore-utils';
import { DEFAULT_PROFILE_SETTINGS } from '../data/default-categories';
import { AlertType, CurrencyCode, UserProfile } from '../models';
import { CURRENCY_DECIMALS, MAX_AMOUNT, convertMinorUnits, toMinorUnits } from '../utils/money';

/** What the alert settings form edits (spec 3.10). */
export type AlertSettings = Pick<UserProfile, 'alertThreshold' | 'unusualFactor' | 'alertsEnabled'>;

/** How many stored amounts a currency change rewrites. */
export interface AmountCounts {
  transactions: number;
  budgets: number;
  planned: number;
}

/**
 * - 'too-large': a converted amount would exceed MAX_AMOUNT; nothing was written.
 * - 'partial': more than 500 writes, and a batch failed after `done` of `total`
 *   amounts were converted (each batch is atomic, the whole is not).
 */
export class CurrencyChangeError extends Error {
  constructor(
    readonly reason: 'too-large' | 'partial',
    readonly done = 0,
    readonly total = 0,
  ) {
    super('Currency change failed: ' + reason);
  }
}

const AMOUNT_COLLECTIONS = ['transactions', 'budgets', 'planned'] as const;

/** Profile of the signed-in user (users/{uid}), in real time. */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  private readonly snapshot = toSignal(
    toObservable(this.auth.uid).pipe(
      switchMap((uid) =>
        uid
          ? listenToDoc<UserProfile>(doc(this.db, 'users', uid)).pipe(
              catchError((error) => {
                console.error('Profile listener failed', error);
                return of(null);
              }),
            )
          : of(null),
      ),
    ),
  );

  readonly profile = computed(() => this.snapshot() ?? null);

  /** Currency used to enter and display amounts (TND by default). */
  readonly currency = computed<CurrencyCode>(() => this.profile()?.currency ?? 'TND');

  /** Budget alert threshold as a ratio (0.8 = 80 %, the default). */
  readonly alertRatio = computed(
    () => (this.profile()?.alertThreshold ?? DEFAULT_PROFILE_SETTINGS.alertThreshold) / 100,
  );

  /** "Unusual" = more than this many times the category's 3-month average. */
  readonly unusualFactor = computed(
    () => this.profile()?.unusualFactor ?? DEFAULT_PROFILE_SETTINGS.unusualFactor,
  );

  /** Whether an alert type is on (on by default, also for a missing key). */
  alertEnabled(type: AlertType): boolean {
    return this.profile()?.alertsEnabled?.[type] ?? true;
  }

  /** Saves the alert settings. The other profile fields are kept (checked by the rules). */
  async updateAlertSettings(settings: AlertSettings): Promise<void> {
    await updateDoc(doc(this.db, 'users', this.requireUid()), { ...settings });
  }

  /** Renames the user everywhere: profile document, then the Firebase Auth user (toolbar). */
  async updateDisplayName(displayName: string): Promise<void> {
    await updateDoc(doc(this.db, 'users', this.requireUid()), { displayName });
    await this.auth.updateDisplayName(displayName);
  }

  /** True while changeCurrency() rewrites the amounts: the alert watcher waits. */
  private readonly _converting = signal(false);
  readonly converting = this._converting.asReadonly();

  /** Counts the amounts a currency change will convert (aggregate queries: no document is read). */
  async countAmounts(): Promise<AmountCounts> {
    const user = doc(this.db, 'users', this.requireUid());
    const [transactions, budgets, planned] = await Promise.all(
      AMOUNT_COLLECTIONS.map(
        async (name) => (await getCountFromServer(collection(user, name))).data().count,
      ),
    );
    return { transactions, budgets, planned };
  }

  /**
   * Switches the currency and converts every stored amount at a fixed rate
   * (1 current unit = `rate` units of `to`): transaction and planned amounts, budget limits.
   *
   * Up to 499 amounts, everything (amounts + the profile's currency) is ONE writeBatch:
   * all or nothing. Beyond that, batches are committed one after another, the currency
   * last. Their order avoids false "Budget dépassé" alerts on other devices in between:
   * when amounts grow, budgets grow first; when they shrink, spending shrinks first.
   * Returns the number of amounts converted.
   */
  async changeCurrency(
    to: CurrencyCode,
    rate: number,
    onProgress?: (done: number, total: number) => void,
  ): Promise<number> {
    const uid = this.requireUid();
    const from = this.currency();
    if (to === from) return 0;

    const user = doc(this.db, 'users', uid);
    const [transactions, budgets, planned] = await Promise.all(
      AMOUNT_COLLECTIONS.map((name) => getDocs(collection(user, name))),
    );

    type Rewrite = { ref: DocumentReference; field: 'amount' | 'limit'; value: number };
    const rewrite = (docs: QueryDocumentSnapshot[], field: Rewrite['field']): Rewrite[] =>
      docs.map((d) => ({
        ref: d.ref,
        field,
        value: convertMinorUnits(d.get(field) as number, from, to, rate),
      }));
    const budgetRewrites = rewrite(budgets.docs, 'limit');
    const spendingRewrites = [...rewrite(planned.docs, 'amount'), ...rewrite(transactions.docs, 'amount')];

    const max = toMinorUnits(MAX_AMOUNT, to);
    if ([...budgetRewrites, ...spendingRewrites].some((r) => r.value > max)) {
      throw new CurrencyChangeError('too-large');
    }

    const grows = rate * 10 ** (CURRENCY_DECIMALS[to] - CURRENCY_DECIMALS[from]) >= 1;
    const ordered = grows
      ? [...budgetRewrites, ...spendingRewrites]
      : [...spendingRewrites, ...budgetRewrites];
    const operations: BatchOperation[] = [
      ...ordered.map((r): BatchOperation => (batch) => batch.update(r.ref, { [r.field]: r.value })),
      (batch) => batch.update(user, { currency: to }),
    ];

    let done = 0;
    this._converting.set(true);
    try {
      await commitInChunks(this.db, operations, BATCH_LIMIT, (committed) => {
        done = Math.min(committed, ordered.length);
        onProgress?.(done, ordered.length);
      });
    } catch (error) {
      if (done > 0) throw new CurrencyChangeError('partial', done, ordered.length);
      throw error;
    } finally {
      this._converting.set(false);
    }
    return ordered.length;
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
