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
    apiKey: 'AIzaSyBojpJCHZVKjKSv-yidOEFxU0x3Btncxzg',
    authDomain: 'suivi-depenses-a1b2c.firebaseapp.com',
    projectId: 'suivi-depenses-a1b2c',
    storageBucket: 'suivi-depenses-a1b2c.firebasestorage.app',
    messagingSenderId: '785068130879',
    appId: '1:785068130879:web:9759091348abfa6655ae8a',
  },
  emulators: {
    authUrl: '',
    firestoreHost: '',
    firestorePort: 0,
  },
};
