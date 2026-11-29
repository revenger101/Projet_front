import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Category, PlannedExpense } from '../../../core/models';
import { MoneyPipe } from '../../../core/pipes/money.pipe';
import {
  PaymentReceipt,
  PlannedConflictError,
  PlannedService,
} from '../../../core/services/planned.service';
import { ProfileService } from '../../../core/services/profile.service';
import { startOfDay } from '../../../core/utils/dates';
import {
  CURRENCY_DECIMALS,
  MAX_AMOUNT,
  fromMinorUnits,
  toMinorUnits,
} from '../../../core/utils/money';
import { nextMonthlyDate } from '../../../core/utils/planned';
import { maxDecimals } from '../../../core/validators/transaction.validators';

export interface PayDialogData {
  planned: PlannedExpense;
  category: Category | undefined;
}

/**
 * "Marquer comme payée": confirms the real amount and date, then creates the
 * transaction. Closes with the PaymentReceipt (used by "Annuler" in the snackbar).
 */
@Component({
  selector: 'app-pay-dialog',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MoneyPipe,
  ],
  templateUrl: './pay-dialog.html',
  styles: `
    .planned {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;

      strong {
        display: block;
        font: var(--mat-sys-title-small);
      }

      span {
        font: var(--mat-sys-body-small);
        color: var(--mat-sys-on-surface-variant);
      }
    }

    .row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;

      @media (max-width: 480px) {
        grid-template-columns: 1fr;
        gap: 0;
      }
    }

    .effect {
      display: flex;
      gap: 8px;
      margin: 4px 0 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);

      mat-icon {
        flex: none;
        font-size: 20px;
        width: 20px;
        height: 20px;
      }
    }
  `,
})
export class PayDialog {
  private readonly service = inject(PlannedService);
  private readonly dialogRef = inject<MatDialogRef<PayDialog, PaymentReceipt>>(MatDialogRef);
  protected readonly data = inject<PayDialogData>(MAT_DIALOG_DATA);
  protected readonly planned = this.data.planned;
  protected readonly dueDate = this.planned.dueDate.toDate();
  protected readonly nextDueDate = nextMonthlyDate(this.dueDate);

  protected readonly currency = inject(ProfileService).currency;
  private readonly decimals = computed(() => CURRENCY_DECIMALS[this.currency()]);
  protected readonly step = computed(() => 1 / 10 ** this.decimals());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    amount: this.fb.control<number | null>(fromMinorUnits(this.planned.amount, this.currency()), [
      Validators.required,
      Validators.min(0.001),
      Validators.max(MAX_AMOUNT),
      maxDecimals(() => this.decimals()),
    ]),
    date: this.fb.control<Date | null>(startOfDay(new Date()), Validators.required),
  });

  protected async confirm(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    try {
      const receipt = await this.service.markPaid(this.planned, {
        amount: toMinorUnits(value.amount!, this.currency()),
        date: startOfDay(value.date!),
      });
      this.dialogRef.close(receipt);
    } catch (error) {
      if (error instanceof PlannedConflictError) {
        this.error.set(
          error.reason === 'deleted'
            ? 'Cette dépense planifiée a été supprimée entre-temps.'
            : 'Cette échéance a déjà été payée (depuis un autre onglet ou appareil). Rien n’a été enregistré.',
        );
      } else {
        console.error(error);
        this.error.set("L'enregistrement a échoué. Veuillez réessayer.");
      }
    } finally {
      this.saving.set(false);
    }
  }
}
