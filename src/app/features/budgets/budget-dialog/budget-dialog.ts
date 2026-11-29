import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Category } from '../../../core/models';
import { MoneyPipe } from '../../../core/pipes/money.pipe';
import { BudgetService } from '../../../core/services/budget.service';
import { ProfileService } from '../../../core/services/profile.service';
import {
  CURRENCY_DECIMALS,
  MAX_AMOUNT,
  fromMinorUnits,
  toMinorUnits,
} from '../../../core/utils/money';
import { maxDecimals } from '../../../core/validators/transaction.validators';

export interface BudgetDialogData {
  /** "2026-11" */
  month: string;
  /** "novembre 2026", shown in the title. */
  monthLabel: string;
  category: Category;
  /** Current limit in minor units; absent = new budget. */
  limit?: number;
  /** Already spent this month in the category (minor units), shown as a hint. */
  spent: number;
}

/** Sets the monthly budget of one category. Closes with `true` once saved. */
@Component({
  selector: 'app-budget-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MoneyPipe,
  ],
  templateUrl: './budget-dialog.html',
  styles: `
    .category {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
      font: var(--mat-sys-title-small);
    }
  `,
})
export class BudgetDialog {
  private readonly service = inject(BudgetService);
  private readonly dialogRef = inject<MatDialogRef<BudgetDialog, boolean>>(MatDialogRef);
  protected readonly data = inject<BudgetDialogData>(MAT_DIALOG_DATA);

  protected readonly currency = inject(ProfileService).currency;
  private readonly decimals = computed(() => CURRENCY_DECIMALS[this.currency()]);
  protected readonly step = computed(() => 1 / 10 ** this.decimals());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    limit: this.fb.control<number | null>(
      this.data.limit ? fromMinorUnits(this.data.limit, this.currency()) : null,
      [
        Validators.required,
        Validators.min(0.001),
        Validators.max(MAX_AMOUNT),
        maxDecimals(() => this.decimals()),
      ],
    ),
  });

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    try {
      const limit = toMinorUnits(this.form.getRawValue().limit!, this.currency());
      await this.service.set(this.data.month, this.data.category.id, limit);
      this.dialogRef.close(true);
    } catch (error) {
      console.error(error);
      this.error.set("L'enregistrement a échoué. Veuillez réessayer.");
    } finally {
      this.saving.set(false);
    }
  }
}
