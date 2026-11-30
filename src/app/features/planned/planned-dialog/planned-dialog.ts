import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { PlannedExpense, Recurrence } from '../../../core/models';
import { CategoryService } from '../../../core/services/category.service';
import { PlannedService } from '../../../core/services/planned.service';
import { ProfileService } from '../../../core/services/profile.service';
import { startOfDay } from '../../../core/utils/dates';
import {
  CURRENCY_DECIMALS,
  MAX_AMOUNT,
  fromMinorUnits,
  toMinorUnits,
} from '../../../core/utils/money';
import { MAX_MONTHLY_DAY } from '../../../core/utils/planned';
import { categoryExists, maxDecimals } from '../../../core/validators/transaction.validators';

export interface PlannedDialogData {
  /** Planned expense to edit; absent = new one. */
  planned?: PlannedExpense;
}

export const MAX_LABEL_LENGTH = 80;

/**
 * A monthly expense must fall on day 1–28: every month has that day, so the
 * due date never drifts (see MAX_MONTHLY_DAY). Form-level: depends on two fields.
 */
const monthlyDayAllowed: ValidatorFn = (group) => {
  const recurrence = group.get('recurrence')?.value as Recurrence;
  const dueDate = group.get('dueDate')?.value as Date | null;
  return recurrence === 'monthly' && dueDate && dueDate.getDate() > MAX_MONTHLY_DAY
    ? { monthlyDay: true }
    : null;
};

/** Add / edit a planned expense. Closes with `true` once saved. */
@Component({
  selector: 'app-planned-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './planned-dialog.html',
  styles: `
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

    .recurrence {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 4px 0 20px;
    }

    .recurrence-label {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }

    .recurrence-hint {
      margin: 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);

      &.error {
        color: var(--mat-sys-error);
      }
    }
  `,
})
export class PlannedDialog {
  private readonly service = inject(PlannedService);
  protected readonly categories = inject(CategoryService);
  private readonly dialogRef = inject<MatDialogRef<PlannedDialog, boolean>>(MatDialogRef);
  protected readonly editing = inject<PlannedDialogData>(MAT_DIALOG_DATA).planned;

  protected readonly currency = inject(ProfileService).currency;
  private readonly decimals = computed(() => CURRENCY_DECIMALS[this.currency()]);
  protected readonly step = computed(() => 1 / 10 ** this.decimals());
  protected readonly maxLabel = MAX_LABEL_LENGTH;
  protected readonly maxDay = MAX_MONTHLY_DAY;
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group(
    {
      label: [
        this.editing?.label ?? '',
        [Validators.required, Validators.maxLength(MAX_LABEL_LENGTH), Validators.pattern(/\S/)],
      ],
      amount: this.fb.control<number | null>(
        this.editing ? fromMinorUnits(this.editing.amount, this.currency()) : null,
        [
          Validators.required,
          Validators.min(0.001),
          Validators.max(MAX_AMOUNT),
          maxDecimals(() => this.decimals()),
        ],
      ),
      dueDate: this.fb.control<Date | null>(
        this.editing ? this.editing.dueDate.toDate() : null,
        Validators.required,
      ),
      categoryId: [
        this.editing?.categoryId ?? '',
        [Validators.required, categoryExists(this.categories.byId)],
      ],
      recurrence: this.fb.control<Recurrence>(this.editing?.recurrence ?? 'monthly'),
    },
    { validators: monthlyDayAllowed },
  );

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly monthly = computed(() => this.value().recurrence === 'monthly');
  /** Day of the month of a monthly expense, for the hint ("le 5 de chaque mois"). */
  protected readonly day = computed(() => this.value().dueDate?.getDate() ?? null);

  constructor() {
    effect(() => {
      this.categories.byId();
      this.form.controls.categoryId.updateValueAndValidity();
    });
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const input = {
      label: value.label.trim().replace(/\s+/g, ' '),
      amount: toMinorUnits(value.amount!, this.currency()),
      dueDate: startOfDay(value.dueDate!),
      categoryId: value.categoryId,
      recurrence: value.recurrence,
    };
    try {
      if (this.editing) {
        await this.service.update(this.editing.id, input);
      } else {
        await this.service.create(input);
      }
      this.dialogRef.close(true);
    } catch (error) {
      console.error(error);
      this.error.set("L'enregistrement a échoué. Veuillez réessayer.");
    } finally {
      this.saving.set(false);
    }
  }
}
