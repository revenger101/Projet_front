import { InjectionToken, inject } from '@angular/core';
import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import { Firestore, connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { environment } from '../../../environments/environment';

/**
 * The Firebase modular SDK wrapped in Angular injection tokens.
 * Components never import Firebase directly: they inject services,
 * and the services inject these tokens.
 */
export const FIREBASE_APP = new InjectionToken<FirebaseApp>('FIREBASE_APP', {
  providedIn: 'root',
  factory: () => initializeApp(environment.firebase),
});

export const FIREBASE_AUTH = new InjectionToken<Auth>('FIREBASE_AUTH', {
  providedIn: 'root',
  factory: () => {
    const auth = getAuth(inject(FIREBASE_APP));
    if (environment.useEmulators) {
      connectAuthEmulator(auth, environment.emulators.authUrl, { disableWarnings: true });
    }
    return auth;
  },
});

export const FIRESTORE = new InjectionToken<Firestore>('FIRESTORE', {
  providedIn: 'root',
  factory: () => {
    const db = getFirestore(inject(FIREBASE_APP));
    if (environment.useEmulators) {
      connectFirestoreEmulator(db, environment.emulators.firestoreHost, environment.emulators.firestorePort);
    }
    return db;
  },
});
