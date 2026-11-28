import { Routes } from '@angular/router';
import { authGuard, guestGuard, unverifiedGuard } from './core/auth/auth.guards';

/**
 * Every page is lazy-loaded (loadComponent): its code is only downloaded
 * the first time the user navigates to it.
 */
export const routes: Routes = [
  // Visitors only (guestGuard)
  {
    path: 'login',
    title: 'Connexion',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: 'Inscription',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
  },
  {
    path: 'forgot-password',
    title: 'Mot de passe oublié',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'verify-email',
    title: 'Vérification email',
    canActivate: [unverifiedGuard],
    loadComponent: () => import('./features/auth/verify-email/verify-email').then((m) => m.VerifyEmail),
  },

  // Signed-in area (authGuard), wrapped in the shell (toolbar + side menu)
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Tableau de bord',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'transactions',
        title: 'Transactions',
        loadComponent: () => import('./features/transactions/transactions').then((m) => m.Transactions),
      },
      {
        path: 'budgets',
        title: 'Budgets',
        loadComponent: () => import('./features/budgets/budgets').then((m) => m.Budgets),
      },
      {
        path: 'planned',
        title: 'Planification',
        loadComponent: () => import('./features/planned/planned').then((m) => m.Planned),
      },
      {
        path: 'reports',
        title: 'Rapports',
        loadComponent: () => import('./features/reports/reports').then((m) => m.Reports),
      },
      {
        path: 'categories',
        title: 'Catégories',
        loadComponent: () => import('./features/categories/categories').then((m) => m.Categories),
      },
      {
        path: 'import',
        title: 'Import CSV',
        loadComponent: () => import('./features/import/import').then((m) => m.Import),
      },
      {
        path: 'notifications',
        title: 'Notifications',
        loadComponent: () => import('./features/notifications/notifications').then((m) => m.Notifications),
      },
      {
        path: 'profile',
        title: 'Profil',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
