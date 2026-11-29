import { DocumentReference, Firestore, Query, WriteBatch, onSnapshot, writeBatch } from 'firebase/firestore';
import { Observable, catchError, defer, map, of, startWith } from 'rxjs';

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
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    const chunk = operations.slice(i, i + chunkSize);
    for (const operation of chunk) operation(batch);
    await batch.commit();
    onProgress?.(i + chunk.length, operations.length);
  }
}

/** Real-time listener on a single document. Emits null if the document does not exist. */
export function listenToDoc<T>(ref: DocumentReference): Observable<T | null> {
  return new Observable<T | null>((subscriber) =>
    onSnapshot(
      ref,
      (snapshot) => subscriber.next(snapshot.exists() ? (snapshot.data() as T) : null),
      (error) => subscriber.error(error),
    ),
  );
}

/** State of a listener as shown by a page: loading, data, or an error message. */
export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string };

/**
 * Wraps a listener in a LoadState: starts with 'loading', then 'ready' on every
 * snapshot, or 'error' with a French message. `defer` creates the listener on subscribe.
 */
export function withLoadState<T>(source: () => Observable<T>): Observable<LoadState<T>> {
  return defer(source).pipe(
    map((value): LoadState<T> => ({ status: 'ready', value })),
    catchError((error) => {
      console.error(error);
      return of<LoadState<T>>({ status: 'error', message: firestoreErrorMessage(error) });
    }),
    startWith<LoadState<T>>({ status: 'loading' }),
  );
}

/** Value of a LoadState, or `fallback` while loading / on error. */
export function valueOf<T>(state: LoadState<T> | undefined, fallback: T): T {
  return state?.status === 'ready' ? state.value : fallback;
}

/** French message for a Firestore error shown in the UI. */
export function firestoreErrorMessage(error: unknown): string {
  switch ((error as { code?: string })?.code) {
    case 'failed-precondition':
      return 'Cette combinaison de filtres nécessite un index Firestore (en cours de création). Réessayez dans quelques minutes.';
    case 'permission-denied':
      return 'Accès refusé.';
    case 'unavailable':
      return 'Service indisponible : vérifiez votre connexion internet.';
    default:
      return 'Une erreur est survenue lors du chargement des données.';
  }
}
