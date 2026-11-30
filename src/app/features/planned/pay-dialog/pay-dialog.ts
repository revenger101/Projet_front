import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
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
import { Due, dueState, nextMonthlyDate } from '../../../core/utils/planned';
import { maxDecimals } from '../../../core/validators/transaction.validators';

/** "Prévue aujourd'hui", "En retard de 3 jours"… */
function describeDue(due: Due): string {
  if (due.state === 'overdue') return `En retard de ${-due.days} jour${due.days < -1 ? 's' : ''}`;
  if (due.state === 'today') return "Prévue aujourd'hui";
  return due.days === 1 ? 'Prévue demain' : `Prévue dans ${due.days} jours`;
}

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
      gap: 14px;
      margin-bottom: 20px;

      strong {
        display: block;
        font: var(--mat-sys-title-medium);
      }
    }

    .tile {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 52px;
      border-radius: var(--app-radius-sm);
      background: var(--mat-sys-surface-container);
      line-height: 1;

      &.overdue {
        background: color-mix(in srgb, var(--status-exceeded) 12%, transparent);
        box-shadow: inset 0 0 0 1px var(--status-exceeded);
        color: var(--status-exceeded);
      }
    }

    .tile-day {
      font-family: var(--app-font-display);
      font-size: 1.375rem;
      font-weight: 600;
    }

    .tile-month {
      margin-top: 3px;
      font: var(--mat-sys-label-small);
      opacity: 0.75;
    }

    .planned-meta,
    .planned-due {
      display: flex;
      align-items: center;
      gap: 6px;
      font: var(--mat-sys-body-small);
      color: var(--app-muted);
    }

    .planned-due {
      font-weight: 500;
    }

    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--app-unknown-category);
    }

    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 12px;

      @media (max-width: 480px) {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
    }

    mat-form-field {
      margin-bottom: 4px;
    }

    .quick-dates {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 4px 0 8px;

      .selected {
        border-color: transparent;
        background: var(--mat-sys-secondary-container);
        color: var(--mat-sys-on-secondary-container);
      }
    }

    .effect {
      display: flex;
      gap: 10px;
      margin: 12px 0 0;
      padding: 12px 14px;
      border-radius: var(--app-radius-sm);
      background: color-mix(in srgb, var(--mat-sys-primary) 8%, transparent);
      font: var(--mat-sys-body-medium);

      mat-icon {
        flex: none;
        font-size: 20px;
        width: 20px;
        height: 20px;
        color: var(--app-muted);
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
  protected readonly today = startOfDay(new Date());
  protected readonly due = dueState(this.dueDate, this.today);
  protected readonly dueLabel = describeDue(this.due);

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
    date: this.fb.control<Date | null>(this.today, Validators.required),
  });

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  /** Amount typed differs from the planned one: the planned amount is shown as a reminder. */
  protected readonly changedAmount = computed(() => {
    const amount = this.value().amount;
    return amount != null && toMinorUnits(amount, this.currency()) !== this.planned.amount;
  });

  protected isDate(date: Date): boolean {
    const value = this.value().date;
    return !!value && startOfDay(value).getTime() === date.getTime();
  }

  protected setDate(date: Date): void {
    this.form.controls.date.setValue(date);
    this.form.controls.date.markAsDirty();
  }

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
