import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { doc, updateDoc } from 'firebase/firestore';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FIRESTORE } from '../firebase/firebase.providers';
import { listenToDoc } from '../firebase/firestore-utils';
import { DEFAULT_PROFILE_SETTINGS } from '../data/default-categories';
import { AlertType, CurrencyCode, UserProfile } from '../models';

/** What the alert settings form edits (spec 3.10). */
export type AlertSettings = Pick<UserProfile, 'alertThreshold' | 'unusualFactor' | 'alertsEnabled'>;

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
    const uid = this.auth.uid();
    if (!uid) throw new Error('Not signed in.');
    await updateDoc(doc(this.db, 'users', uid), { ...settings });
  }
}
