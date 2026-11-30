import { inject } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialogConfig } from '@angular/material/dialog';

/** Phones: dialogs become a sheet anchored to the bottom (thumb reach). */
const PHONE_QUERY = '(max-width: 599.98px)';

/**
 * Size of a form dialog: `width` on larger screens, a bottom sheet on phones
 * (style: .sheet-dialog in styles.scss). Call it in an injection context
 * (field initializer) and spread the result into MatDialog.open's config.
 */
export function injectResponsiveDialog(): (width: string) => MatDialogConfig {
  const breakpoints = inject(BreakpointObserver);
  return (width) =>
    breakpoints.isMatched(PHONE_QUERY)
      ? { width: '100vw', maxWidth: '100vw', position: { bottom: '0' }, panelClass: 'sheet-dialog' }
      : { width, maxWidth: '95vw' };
}
