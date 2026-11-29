import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { DateAdapter, MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';

import { routes } from './app.routes';
import { FrDateAdapter } from './core/date/fr-date-adapter';

// French formatting for the date / number / currency pipes.
registerLocaleData(localeFr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    { provide: LOCALE_ID, useValue: 'fr' },
    // Material datepicker
    provideNativeDateAdapter(),
    { provide: DateAdapter, useClass: FrDateAdapter }, // reads typed dates as dd/MM/yyyy
    { provide: MAT_DATE_LOCALE, useValue: 'fr-FR' },
  ],
};
