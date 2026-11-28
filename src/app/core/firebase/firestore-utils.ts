import { Firestore, Query, WriteBatch, onSnapshot, writeBatch } from 'firebase/firestore';
import { Observable } from 'rxjs';

/**
 * Real-time listener (onSnapshot) wrapped in an Observable.
 * Each document is returned with its Firestore id in `id`.
 * Unsubscribing from the Observable stops the Firestore listener.
 */
export function listenToCollection<T extends { id: string }>(q: Query): Observable<T[]> {
  return new Observable<T[]>((subscriber) =>
    onSnapshot(
      q,
      (snapshot) => subscriber.next(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T)),
      (error) => subscriber.error(error),
    ),
  );
}

/** A write to add to a batch (set, update or delete). */
export type BatchOperation = (batch: WriteBatch) => void;

/** Firestore refuses a writeBatch with more than 500 operations. */
export const BATCH_LIMIT = 500;

/**
 * Commits any number of writes, split into batches of at most 500 operations.
 * Each batch is atomic, but the batches are committed one after another:
 * put the "final" write (e.g. deleting the category) last, so that a failure
 * halfway leaves a state that can simply be retried.
 */
export async function commitInChunks(
  db: Firestore,
  operations: BatchOperation[],
  chunkSize = BATCH_LIMIT,
): Promise<void> {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const operation of operations.slice(i, i + chunkSize)) operation(batch);
    await batch.commit();
  }
}
