import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import {
  DateAdapter,
  MATERIAL_ANIMATIONS,
  MAT_DATE_LOCALE,
  provideNativeDateAdapter,
} from '@angular/material/core';

import { routes } from './app.routes';
import { FrDateAdapter } from './core/date/fr-date-adapter';
import { AppTitleStrategy } from './core/router/app-title-strategy';

/** The system asks for less motion: Material skips its animations (dialogs, menus, ripples). */
const reducedMotion =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// French formatting for the date / number / currency pipes.
registerLocaleData(localeFr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: reducedMotion } },
    { provide: LOCALE_ID, useValue: 'fr' },
    // Material datepicker
    provideNativeDateAdapter(),
    { provide: DateAdapter, useClass: FrDateAdapter }, // reads typed dates as dd/MM/yyyy
    { provide: MAT_DATE_LOCALE, useValue: 'fr-FR' },
  ],
};
