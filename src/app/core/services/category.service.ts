import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  addDoc,
  collection,
  doc,
  getCountFromServer,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { BatchOperation, commitInChunks, listenToCollection } from '../firebase/firestore-utils';
import { Category } from '../models';

/** What the category form edits. */
export type CategoryInput = Pick<Category, 'name' | 'color' | 'icon'>;

/** Documents that reference a category (shown before deleting it). */
export interface CategoryUsage {
  transactions: number;
  planned: number;
  budgets: number;
}

/** Collections whose documents hold a `categoryId`. */
const LINKED_COLLECTIONS = ['transactions', 'planned', 'budgets'] as const;

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /**
   * Categories of the signed-in user, in real time (onSnapshot).
   * undefined = first snapshot not received yet.
   * switchMap closes the previous listener when the user changes (logout / login).
   */
  private readonly snapshot = toSignal(
    toObservable(this.auth.uid).pipe(
      switchMap((uid) =>
        uid
          ? listenToCollection<Category>(this.categoriesRef(uid)).pipe(
              catchError((error) => {
                console.error('Categories listener failed', error);
                return of([]);
              }),
            )
          : of([]),
      ),
    ),
  );

  readonly loaded = computed(() => this.snapshot() !== undefined);

  /** Sorted in French alphabetical order (Firestore's orderBy would put "Éducation" after "Z"). */
  readonly categories = computed(() =>
    [...(this.snapshot() ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
    ),
  );

  /** Fast lookup by id, used to display a transaction's category. */
  readonly byId = computed(() => new Map(this.categories().map((c) => [c.id, c])));

  async create(input: CategoryInput): Promise<void> {
    await addDoc(this.categoriesRef(this.requireUid()), { ...input, isDefault: false });
  }

  async update(id: string, input: CategoryInput): Promise<void> {
    await updateDoc(doc(this.categoriesRef(this.requireUid()), id), { ...input });
  }

  /** Counts the documents linked to a category (aggregation query: no documents downloaded). */
  async usage(id: string): Promise<CategoryUsage> {
    const uid = this.requireUid();
    const [transactions, planned, budgets] = await Promise.all(
      LINKED_COLLECTIONS.map((name) =>
        getCountFromServer(this.linkedQuery(uid, name, id)).then((s) => s.data().count),
      ),
    );
    return { transactions, planned, budgets };
  }

  /**
   * Deletes a category (spec 3.8: a category used by transactions cannot just be deleted).
   * 1. its transactions and planned expenses are moved to `reassignTo`;
   * 2. its budgets are deleted (a budget id contains the category id, it cannot be moved);
   * 3. the category itself is deleted, in the LAST batch.
   */
  async remove(id: string, reassignTo: string | null): Promise<void> {
    const uid = this.requireUid();
    const [transactions, planned, budgets] = await Promise.all(
      LINKED_COLLECTIONS.map((name) => getDocs(this.linkedQuery(uid, name, id))),
    );

    const operations: BatchOperation[] = [];
    if (!transactions.empty || !planned.empty) {
      if (!reassignTo || reassignTo === id) {
        throw new Error('A target category is required to move the linked documents.');
      }
      for (const d of [...transactions.docs, ...planned.docs]) {
        operations.push((batch) => batch.update(d.ref, { categoryId: reassignTo }));
      }
    }
    for (const d of budgets.docs) {
      operations.push((batch) => batch.delete(d.ref));
    }
    operations.push((batch) => batch.delete(doc(this.categoriesRef(uid), id)));

    await commitInChunks(this.db, operations);
  }

  private categoriesRef(uid: string) {
    return collection(this.db, 'users', uid, 'categories');
  }

  private linkedQuery(uid: string, name: (typeof LINKED_COLLECTIONS)[number], categoryId: string) {
    return query(collection(this.db, 'users', uid, name), where('categoryId', '==', categoryId));
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
