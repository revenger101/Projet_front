import { Injectable, computed, inject, signal } from '@angular/core';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { FIREBASE_AUTH, FIRESTORE } from '../firebase/firebase.providers';
import { DEFAULT_CATEGORIES, DEFAULT_PROFILE_SETTINGS } from '../data/default-categories';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = inject(FIREBASE_AUTH);
  private readonly db = inject(FIRESTORE);

  /**
   * undefined = Firebase has not restored the session yet; null = signed out.
   * `equal: () => false` because Firebase reuses the same User object after
   * `user.reload()`, and we still want the signal to notify (e.g. emailVerified changed).
   */
  private readonly _user = signal<User | null | undefined>(undefined, { equal: () => false });

  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => !!this._user());
  readonly isVerified = computed(() => !!this._user()?.emailVerified);
  readonly uid = computed(() => this._user()?.uid ?? null);

  /** Resolves once Firebase has restored (or not) the persisted session. Guards await it. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = new Promise((resolve) => {
      onAuthStateChanged(this.auth, (user) => {
        this._user.set(user);
        resolve();
      });
    });
  }

  /**
   * Sign-up: creates the Auth account (Firebase hashes the password; it is never
   * stored in Firestore), then the profile and the default categories in ONE batch,
   * then sends the verification email.
   */
  async register(displayName: string, email: string, password: string): Promise<void> {
    const { user } = await createUserWithEmailAndPassword(this.auth, email, password);
    await updateProfile(user, { displayName });

    const batch = writeBatch(this.db);
    batch.set(doc(this.db, 'users', user.uid), {
      displayName,
      email,
      ...DEFAULT_PROFILE_SETTINGS,
      createdAt: serverTimestamp(),
    });
    for (const [id, category] of Object.entries(DEFAULT_CATEGORIES)) {
      batch.set(doc(this.db, 'users', user.uid, 'categories', id), category);
    }
    await batch.commit();

    await sendEmailVerification(user, this.actionCodeSettings());
    this._user.set(user);
  }

  /**
   * Renames the Firebase Auth user (shown in the toolbar). updateProfile mutates the
   * same User object, so the signal is set again to notify (equal: () => false).
   */
  async updateDisplayName(displayName: string): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) return;
    await updateProfile(user, { displayName });
    this._user.set(user);
  }

  async login(email: string, password: string): Promise<void> {
    const { user } = await signInWithEmailAndPassword(this.auth, email, password);
    this._user.set(user);
  }

  logout(): Promise<void> {
    return signOut(this.auth);
  }

  sendPasswordReset(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email, this.actionCodeSettings());
  }

  async resendVerificationEmail(): Promise<void> {
    const user = this.auth.currentUser;
    if (user) await sendEmailVerification(user, this.actionCodeSettings());
  }

  /** Reloads the user from Firebase (after clicking the email link) and returns emailVerified. */
  async refreshUser(): Promise<boolean> {
    const user = this.auth.currentUser;
    if (!user) return false;
    await user.reload();
    if (user.emailVerified) {
      // Force a new ID token so its email_verified claim is up to date.
      await user.getIdToken(true);
    }
    this._user.set(this.auth.currentUser);
    return !!this.auth.currentUser?.emailVerified;
  }

  /** Where Firebase's email pages redirect to after the action. */
  private actionCodeSettings() {
    return { url: `${window.location.origin}/login` };
  }
}

/** Maps Firebase Auth error codes to French messages for the UI. */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse email.';
    case 'auth/invalid-email':
      return "L'adresse email n'est pas valide.";
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez dans quelques minutes.';
    case 'auth/network-request-failed':
      return 'Erreur réseau. Vérifiez votre connexion (ou que les émulateurs sont lancés).';
    default:
      return 'Une erreur est survenue. Veuillez réessayer.';
  }
}
