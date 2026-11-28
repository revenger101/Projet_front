/**
 * Production environment (`ng build`).
 *
 * Paste the web app config from the Firebase console
 * (Project settings > General > Your apps > SDK setup and configuration).
 *
 * The apiKey is NOT a secret: it only identifies the Firebase project.
 * Data is protected by the Firestore security rules (firestore.rules).
 */
export const environment = {
  production: true,
  useEmulators: false,
  firebase: {
    apiKey: 'REPLACE_ME',
    authDomain: 'REPLACE_ME.firebaseapp.com',
    projectId: 'REPLACE_ME',
    storageBucket: 'REPLACE_ME.firebasestorage.app',
    messagingSenderId: 'REPLACE_ME',
    appId: 'REPLACE_ME',
  },
  emulators: {
    authUrl: '',
    firestoreHost: '',
    firestorePort: 0,
  },
};
