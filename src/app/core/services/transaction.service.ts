import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  QueryConstraint,
  QueryDocumentSnapshot,
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Observable, catchError, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { BATCH_LIMIT, BatchOperation, commitInChunks, listenToCollection } from '../firebase/firestore-utils';
import { Transaction } from '../models';
import { DateRange } from '../utils/dates';

/** What the transaction form produces. `amount` is already in minor units. */
export interface TransactionInput {
  amount: number;
  date: Date;
  categoryId: string;
  description: string;
  tags: string[];
}

/** Filters applied by Firestore (server side). `to` is excluded. */
export interface TransactionFilters {
  categoryId: string | null;
  tag: string | null;
  from: Date | null;
  to: Date | null;
}

/** Pagination cursor: the last document of the previous page (used with startAfter). */
export type PageCursor = QueryDocumentSnapshot;

export interface TransactionPage {
  items: Transaction[];
  /** true when at least one more document exists after this page. */
  hasNext: boolean;
  /** Cursor to pass to the next page. */
  last: PageCursor | null;
}

export interface TagStat {
  tag: string;
  count: number;
}

/** Number of recent transactions read to build the tag suggestions. */
const RECENT_FOR_TAGS = 200;

@Injectable({ providedIn: 'root' })
export class TransactionService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /**
   * One page of transactions, in real time.
   * - Filters (category, tag, period) are Firestore `where` clauses.
   * - Pagination uses a cursor: `startAfter(last document of the previous page)` + `limit`.
   * - We ask for pageSize + 1 documents: the extra one only tells us whether a next page exists.
   * Combining where + orderBy needs the composite indexes of firestore.indexes.json.
   */
  listenPage(
    filters: TransactionFilters,
    cursor: PageCursor | null,
    pageSize: number,
  ): Observable<TransactionPage> {
    const constraints: QueryConstraint[] = [];
    if (filters.categoryId) constraints.push(where('categoryId', '==', filters.categoryId));
    if (filters.tag) constraints.push(where('tags', 'array-contains', filters.tag));
    if (filters.from) constraints.push(where('date', '>=', Timestamp.fromDate(filters.from)));
    if (filters.to) constraints.push(where('date', '<', Timestamp.fromDate(filters.to)));
    constraints.push(orderBy('date', 'desc'));
    if (cursor) constraints.push(startAfter(cursor));
    constraints.push(limit(pageSize + 1));

    const q = query(this.transactionsRef(this.requireUid()), ...constraints);
    return new Observable<TransactionPage>((subscriber) =>
      onSnapshot(
        q,
        (snapshot) => {
          const docs = snapshot.docs.slice(0, pageSize);
          subscriber.next({
            items: docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction),
            hasNext: snapshot.size > pageSize,
            last: docs.at(-1) ?? null,
          });
        },
        (error) => subscriber.error(error),
      ),
    );
  }

  /**
   * Every transaction of a period, in real time (dashboard, reports).
   * Only a range on `date` + orderBy(date): the automatic single-field index is enough.
   */
  listenRange(range: DateRange): Observable<Transaction[]> {
    return listenToCollection<Transaction>(this.rangeQuery(range));
  }

  private rangeQuery(range: DateRange) {
    const constraints: QueryConstraint[] = [];
    if (range.from) constraints.push(where('date', '>=', Timestamp.fromDate(range.from)));
    if (range.to) constraints.push(where('date', '<', Timestamp.fromDate(range.to)));
    return query(this.transactionsRef(this.requireUid()), ...constraints, orderBy('date', 'desc'));
  }

  /** The user's latest transactions, in real time: source of the tag suggestions (undefined while loading). */
  private readonly recent = toSignal(
    toObservable(this.auth.uid).pipe(
      switchMap((uid) =>
        uid
          ? listenToCollection<Transaction>(
              query(this.transactionsRef(uid), orderBy('date', 'desc'), limit(RECENT_FOR_TAGS)),
            ).pipe(
              startWith(undefined),
              catchError((error) => {
                console.error('Recent transactions listener failed', error);
                return of([]);
              }),
            )
          : of([]),
      ),
    ),
    { initialValue: undefined },
  );

  /** false until the latest transactions have arrived (the tags are not known yet). */
  readonly tagsLoaded = computed(() => this.recent() !== undefined);

  /** Tags already used, most frequent first (autocomplete, tag filter, categories page). */
  readonly knownTags = computed<TagStat[]>(() => {
    const counts = new Map<string, number>();
    for (const t of this.recent() ?? []) {
      for (const tag of t.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'fr'));
  });

  async create(input: TransactionInput): Promise<string> {
    const ref = await addDoc(this.transactionsRef(this.requireUid()), {
      ...this.toFirestore(input),
      source: 'manual',
      createdAt: serverTimestamp(),
    });
    return ref.id;
  }

  /**
   * CSV import (spec 3.7): writes the lines with writeBatch, 500 per batch
   * (Firestore's limit). Each batch is atomic; `onProgress` is called after each one.
   */
  async importMany(
    inputs: TransactionInput[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<void> {
    const ref = this.transactionsRef(this.requireUid());
    const operations: BatchOperation[] = inputs.map((input) => (batch) =>
      batch.set(doc(ref), {
        ...this.toFirestore(input),
        source: 'csv',
        createdAt: serverTimestamp(),
      }),
    );
    await commitInChunks(this.db, operations, BATCH_LIMIT, onProgress);
  }

  /** Transactions of a period, read once (used to detect duplicates before an import). */
  async listRange(range: DateRange): Promise<Transaction[]> {
    const snapshot = await getDocs(this.rangeQuery(range));
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
  }

  /** One transaction read once (a notification opens it); null when it was deleted. */
  async get(id: string): Promise<Transaction | null> {
    const snapshot = await getDoc(doc(this.transactionsRef(this.requireUid()), id));
    return snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as Transaction) : null;
  }

  /** `source` and `createdAt` are never changed by an edit (checked by the rules). */
  async update(id: string, input: TransactionInput): Promise<void> {
    await updateDoc(doc(this.transactionsRef(this.requireUid()), id), this.toFirestore(input));
  }

  async remove(id: string): Promise<void> {
    await deleteDoc(doc(this.transactionsRef(this.requireUid()), id));
  }

  private toFirestore(input: TransactionInput) {
    return {
      amount: input.amount,
      date: Timestamp.fromDate(input.date),
      categoryId: input.categoryId,
      description: input.description,
      tags: input.tags,
    };
  }

  private transactionsRef(uid: string) {
    return collection(this.db, 'users', uid, 'transactions');
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
