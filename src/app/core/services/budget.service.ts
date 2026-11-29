import { Injectable, inject } from '@angular/core';
import { collection, query, where } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { listenToCollection } from '../firebase/firestore-utils';
import { Budget } from '../models';

/** Document id of a budget: "202611_food" (one budget per category and per month). */
export function budgetId(month: string, categoryId: string): string {
  return `${month.replace('-', '')}_${categoryId}`;
}

@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /** Budgets of one month ("2026-11"), in real time. */
  listenMonth(month: string): Observable<Budget[]> {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return listenToCollection<Budget>(
      query(collection(this.db, 'users', uid, 'budgets'), where('month', '==', month)),
    );
  }
}
