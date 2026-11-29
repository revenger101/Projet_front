import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { doc } from 'firebase/firestore';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { listenToDoc } from '../firebase/firestore-utils';
import { CurrencyCode, UserProfile } from '../models';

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
  readonly alertRatio = computed(() => (this.profile()?.alertThreshold ?? 80) / 100);
}
