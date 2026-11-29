import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Observable, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { LoadState, listenToCollection, valueOf, withLoadState } from '../firebase/firestore-utils';
import { PlannedExpense, PlannedStatus, WithoutId } from '../models';
import { nextMonthlyDate } from '../utils/planned';

/** What the planned expense form produces. `amount` is already in minor units. */
export type PlannedInput = Pick<PlannedExpense, 'label' | 'amount' | 'categoryId' | 'recurrence'> & {
  dueDate: Date;
};

/** The real payment: it may differ from the planned amount (a bill, a variable subscription). */
export interface PaymentInput {
  amount: number;
  date: Date;
}

/** What a payment changed, so that it can be undone. */
export interface PaymentReceipt {
  plannedId: string;
  transactionId: string;
  previous: { status: PlannedStatus; dueDate: Timestamp };
}

/** Thrown by markPaid when the occurrence is no longer the one shown (paid in another tab, deleted). */
export class PlannedConflictError extends Error {
  constructor(readonly reason: 'deleted' | 'already-paid') {
    super(`Planned expense ${reason}`);
  }
}

/**
 * Planned expenses (spec 3.9): users/{uid}/planned/{id}.
 * The unpaid ones are listened to here, once, because the dashboard forecast,
 * the planned page and the notifications (spec 3.10) all need them.
 */
@Injectable({ providedIn: 'root' })
export class PlannedService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /**
   * Unpaid planned expenses, next due first, in real time.
   * where(status) + orderBy(dueDate) uses the composite index of firestore.indexes.json.
   */
  readonly activeState = toSignal(
    toObservable(this.auth.uid).pipe(
      switchMap((uid) =>
        uid
          ? withLoadState(() =>
              listenToCollection<PlannedExpense>(
                query(this.plannedRef(uid), where('status', '==', 'planned'), orderBy('dueDate')),
              ),
            )
          : of<LoadState<PlannedExpense[]>>({ status: 'ready', value: [] }),
      ),
    ),
    { initialValue: { status: 'loading' } as LoadState<PlannedExpense[]> },
  );

  readonly active = computed(() => valueOf(this.activeState(), []));

  /** The last one-off expenses marked as paid, most recent due date first. */
  listenPaid(max: number): Observable<PlannedExpense[]> {
    return listenToCollection<PlannedExpense>(
      query(
        this.plannedRef(this.requireUid()),
        where('status', '==', 'paid'),
        orderBy('dueDate', 'desc'),
        limit(max),
      ),
    );
  }

  async create(input: PlannedInput): Promise<void> {
    const data: WithoutId<PlannedExpense> = { ...this.toFirestore(input), status: 'planned' };
    await addDoc(this.plannedRef(this.requireUid()), data);
  }

  /** The status is never changed by an edit. */
  async update(id: string, input: PlannedInput): Promise<void> {
    await updateDoc(doc(this.plannedRef(this.requireUid()), id), this.toFirestore(input));
  }

  async remove(id: string): Promise<void> {
    await deleteDoc(doc(this.plannedRef(this.requireUid()), id));
  }

  /**
   * "Payée": creates the transaction (source 'planned') and, in the same atomic write,
   * - a one-off expense switches to status 'paid';
   * - a monthly expense moves to its next due date.
   *
   * A Firestore transaction (not a plain writeBatch) because the planned document is
   * read first: if this occurrence was already paid (double click, another tab or
   * device), nothing is written, so the same expense can never be recorded twice.
   */
  async markPaid(item: PlannedExpense, payment: PaymentInput): Promise<PaymentReceipt> {
    const uid = this.requireUid();
    const plannedRef = doc(this.plannedRef(uid), item.id);
    const transactionRef = doc(collection(this.db, 'users', uid, 'transactions'));

    return runTransaction(this.db, async (tx) => {
      const snapshot = await tx.get(plannedRef);
      if (!snapshot.exists()) throw new PlannedConflictError('deleted');
      const current = snapshot.data() as WithoutId<PlannedExpense>;
      if (current.status !== 'planned' || !current.dueDate.isEqual(item.dueDate)) {
        throw new PlannedConflictError('already-paid');
      }

      tx.set(transactionRef, {
        amount: payment.amount,
        date: Timestamp.fromDate(payment.date),
        categoryId: current.categoryId,
        description: current.label,
        tags: [],
        source: 'planned',
        createdAt: serverTimestamp(),
      });
      if (current.recurrence === 'monthly') {
        tx.update(plannedRef, {
          dueDate: Timestamp.fromDate(nextMonthlyDate(current.dueDate.toDate())),
        });
      } else {
        tx.update(plannedRef, { status: 'paid' });
      }
      return {
        plannedId: item.id,
        transactionId: transactionRef.id,
        previous: { status: current.status, dueDate: current.dueDate },
      };
    });
  }

  /** Undoes markPaid in one writeBatch: deletes the transaction and restores the planned expense. */
  async undoPayment(receipt: PaymentReceipt): Promise<void> {
    const uid = this.requireUid();
    const batch = writeBatch(this.db);
    batch.delete(doc(this.db, 'users', uid, 'transactions', receipt.transactionId));
    batch.update(doc(this.plannedRef(uid), receipt.plannedId), receipt.previous);
    await batch.commit();
  }

  /** Monthly expense: skips this occurrence without recording a payment. */
  async skip(item: PlannedExpense): Promise<void> {
    await this.setDueDate(item.id, Timestamp.fromDate(nextMonthlyDate(item.dueDate.toDate())));
  }

  async setDueDate(id: string, dueDate: Timestamp): Promise<void> {
    await updateDoc(doc(this.plannedRef(this.requireUid()), id), { dueDate });
  }

  private toFirestore(input: PlannedInput) {
    return {
      label: input.label,
      amount: input.amount,
      dueDate: Timestamp.fromDate(input.dueDate),
      categoryId: input.categoryId,
      recurrence: input.recurrence,
    };
  }

  private plannedRef(uid: string) {
    return collection(this.db, 'users', uid, 'planned');
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
