import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Functional guards (spec 3.1).
 *
 * Each guard first awaits `auth.ready`. Otherwise, on a page refresh, the user
 * would look signed out for a split second (Firebase restores the session
 * asynchronously) and get redirected to /login.
 */

/** Signed-in area: requires a signed-in user whose email is verified. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;

  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (!auth.isVerified()) return router.createUrlTree(['/verify-email']);
  return true;
};

/** Login / register / forgot-password: only for visitors who are not signed in. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;

  if (!auth.isLoggedIn()) return true;
  return router.createUrlTree([auth.isVerified() ? '/dashboard' : '/verify-email']);
};

/** "Verify your email" page: signed in but not verified yet. */
export const unverifiedGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;

  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (auth.isVerified()) return router.createUrlTree(['/dashboard']);
  return true;
};
