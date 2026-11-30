import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { injectResponsiveDialog } from '../../../shared/dialog/responsive-dialog';
import type { TransactionDialog, TransactionDialogData } from './transaction-dialog';

/**
 * Opens the add / edit expense dialog from anywhere (toolbar « Dépense » button,
 * mobile bottom bar, pages). The dialog code is downloaded on first use.
 */
@Injectable({ providedIn: 'root' })
export class TransactionDialogLauncher {
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogSize = injectResponsiveDialog();

  /** Resolves to true once the expense is saved (a confirmation is shown). */
  async open(data: TransactionDialogData = {}): Promise<boolean> {
    const { TransactionDialog } = await import('./transaction-dialog');
    const ref = this.dialog.open<TransactionDialog, TransactionDialogData, boolean>(TransactionDialog, {
      data,
      autoFocus: 'first-tabbable',
      ...this.dialogSize('560px'),
    });
    const saved = (await firstValueFrom(ref.afterClosed())) === true;
    if (saved) {
      const message = data.transaction ? 'Dépense modifiée.' : 'Dépense ajoutée.';
      this.snackBar.open(message, 'OK', { duration: 3000 });
    }
    return saved;
  }
}
