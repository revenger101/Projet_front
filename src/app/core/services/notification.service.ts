import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  Query,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Observable, catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { BatchOperation, commitInChunks } from '../firebase/firestore-utils';
import { AppNotification, WithoutId } from '../models';
import { AlertCandidate } from '../utils/alerts';

/** Unread notifications counted by the badge (shown as "99+" above). */
export const UNREAD_LIMIT = 100;

export type NotificationFilter = 'all' | 'unread';

/**
 * Notification centre (spec 3.10): users/{uid}/notifications/{id}.
 * Notifications are created by AlertService; this service reads them and
 * changes their "read" flag (the only field the security rules allow to change).
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly db = inject(FIRESTORE);
  private readonly auth = inject(AuthService);

  /** Unread notifications, in real time: feeds the badge of the toolbar. */
  private readonly unread = toSignal(
    toObservable(this.auth.uid).pipe(
      switchMap((uid) =>
        uid
          ? this.listen(this.filteredQuery(uid, 'unread', UNREAD_LIMIT)).pipe(
              catchError((error) => {
                console.error('Unread notifications listener failed', error);
                return of([]);
              }),
            )
          : of([]),
      ),
    ),
    { initialValue: [] },
  );

  readonly unreadCount = computed(() => this.unread().length);

  /** Latest notifications (all, or unread only), newest first, in real time. */
  listenLatest(filter: NotificationFilter, max: number): Observable<AppNotification[]> {
    return this.listen(this.filteredQuery(this.requireUid(), filter, max));
  }

  async setRead(id: string, read: boolean): Promise<void> {
    await updateDoc(doc(this.notificationsRef(this.requireUid()), id), { read });
  }

  /** Marks every unread notification as read (writeBatch, 500 per batch). */
  async markAllRead(): Promise<number> {
    const snapshot = await getDocs(
      query(this.notificationsRef(this.requireUid()), where('read', '==', false)),
    );
    const operations: BatchOperation[] = snapshot.docs.map((d) => (batch) =>
      batch.update(d.ref, { read: true }),
    );
    await commitInChunks(this.db, operations);
    return operations.length;
  }

  /**
   * Creates the notification only if its id does not exist yet (a Firestore
   * transaction: read, then write). Returns false when it already existed.
   * The deterministic ids (see alerts.ts) make every alert unique, across devices too.
   */
  async createIfAbsent(alert: AlertCandidate): Promise<boolean> {
    const ref = doc(this.notificationsRef(this.requireUid()), alert.id);
    return runTransaction(this.db, async (tx) => {
      if ((await tx.get(ref)).exists()) return false;
      tx.set(ref, {
        type: alert.type,
        message: alert.message,
        read: false,
        createdAt: serverTimestamp(),
      });
      return true;
    });
  }

  /**
   * Like listenToCollection, but a just-created notification (createdAt still
   * pending on the server) gets the local estimate instead of null.
   */
  private listen(q: Query): Observable<AppNotification[]> {
    return new Observable<AppNotification[]>((subscriber) =>
      onSnapshot(
        q,
        (snapshot) =>
          subscriber.next(
            snapshot.docs.map(
              (d) =>
                ({
                  id: d.id,
                  ...(d.data({ serverTimestamps: 'estimate' }) as WithoutId<AppNotification>),
                }) as AppNotification,
            ),
          ),
        (error) => subscriber.error(error),
      ),
    );
  }

  /** where(read == false) + orderBy(createdAt desc) uses the composite index (read, createdAt). */
  private filteredQuery(uid: string, filter: NotificationFilter, max: number) {
    const ref = this.notificationsRef(uid);
    return filter === 'unread'
      ? query(ref, where('read', '==', false), orderBy('createdAt', 'desc'), limit(max))
      : query(ref, orderBy('createdAt', 'desc'), limit(max));
  }

  private notificationsRef(uid: string) {
    return collection(this.db, 'users', uid, 'notifications');
  }

  private requireUid(): string {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    return uid;
  }
}
