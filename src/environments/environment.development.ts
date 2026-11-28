/**
 * Development environment: `ng serve` talks to the local Firebase Emulator Suite.
 *
 * The project id starts with "demo-", which tells the emulators this is an
 * offline demo project: no real Firebase project or credentials are needed.
 */
export const environment = {
  production: false,
  useEmulators: true,
  firebase: {
    apiKey: 'demo-api-key',
    authDomain: 'demo-expense-tracker.firebaseapp.com',
    projectId: 'demo-expense-tracker',
    storageBucket: 'demo-expense-tracker.appspot.com',
    messagingSenderId: '000000000000',
    appId: '1:000000000000:web:0000000000000000',
  },
  emulators: {
    authUrl: 'http://127.0.0.1:9099',
    firestoreHost: '127.0.0.1',
    firestorePort: 8080,
  },
};
