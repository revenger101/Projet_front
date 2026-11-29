import { Injectable, inject } from '@angular/core';
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { BatchOperation, commitInChunks, listenToCollection } from '../firebase/firestore-utils';
import { Budget, WithoutId } from '../models';

/** Document id of a budget: "202611_food" (one budget per category and per month). */
export function budgetId(month: string, categoryId: string): string {
  return `${month.replace('-', '')}_${categoryId}`;
}

/** Result of copying the budgets of one month to another. */
export interface CopyResult {
  /** Budgets created in the target month. */
  copied: number;
  /** Already defined in the target month: left unchanged. */
  skipped: number;
}

/**
 * Budgets (spec 3.6): users/{uid}/budgets/{YYYYMM_categoryId}.
 * The id is derived from the month and the category, so "one budget per category
 * and per month" holds by construction (and is checked again by the security rules).
 */
@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /** Budgets of one month ("2026-11"), in real time. */
  listenMonth(month: string): Observable<Budget[]> {
    return listenToCollection<Budget>(this.monthQuery(this.requireUid(), month));
  }

  /** Creates or replaces the budget of a category for a month. `limit` in minor units. */
  async set(month: string, categoryId: string, limit: number): Promise<void> {
    const data: WithoutId<Budget> = { month, categoryId, limit };
    await setDoc(doc(this.budgetsRef(this.requireUid()), budgetId(month, categoryId)), data);
  }

  async remove(month: string, categoryId: string): Promise<void> {
    await deleteDoc(doc(this.budgetsRef(this.requireUid()), budgetId(month, categoryId)));
  }

  /**
   * Copies the budgets of `fromMonth` into `toMonth` in one writeBatch.
   * Budgets already defined in `toMonth` are kept, and only the categories in
   * `categoryIds` (those that still exist) are copied.
   */
  async copyMonth(fromMonth: string, toMonth: string, categoryIds: Set<string>): Promise<CopyResult> {
    const uid = this.requireUid();
    const [source, target] = await Promise.all([
      getDocs(this.monthQuery(uid, fromMonth)),
      getDocs(this.monthQuery(uid, toMonth)),
    ]);
    const existing = new Set(target.docs.map((d) => (d.data() as Budget).categoryId));

    const operations: BatchOperation[] = [];
    let skipped = 0;
    for (const d of source.docs) {
      const { categoryId, limit } = d.data() as Budget;
      if (!categoryIds.has(categoryId)) continue;
      if (existing.has(categoryId)) {
        skipped++;
        continue;
      }
      const ref = doc(this.budgetsRef(uid), budgetId(toMonth, categoryId));
      operations.push((batch) => batch.set(ref, { month: toMonth, categoryId, limit }));
    }
    await commitInChunks(this.db, operations);
    return { copied: operations.length, skipped };
  }

  private budgetsRef(uid: string) {
    return collection(this.db, 'users', uid, 'budgets');
  }

  private monthQuery(uid: string, month: string) {
    return query(this.budgetsRef(uid), where('month', '==', month));
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
