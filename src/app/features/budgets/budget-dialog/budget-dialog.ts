import { Component, computed, inject, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { firstValueFrom } from 'rxjs';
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
import { TransactionService } from '../../../core/services/transaction.service';
import { addMonths, monthKey } from '../../../core/utils/dates';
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

    .limit-field input {
      font-family: var(--app-font-display);
      font-size: 1.5rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .suggestions {
      margin: 12px 0 4px;
    }

    .suggestion-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .suggestions-label {
      display: block;
      margin-bottom: 6px;
      font: var(--mat-sys-label-medium);
      color: var(--app-muted);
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

  // ---------- Suggestions from the previous month (one tap fills the field) ----------
  private readonly previousMonth = addMonths(new Date(`${this.data.month}-01T00:00:00`), -1);
  protected readonly previousLabel = formatDate(this.previousMonth, 'MMMM', 'fr');
  protected readonly suggestions = signal<{ label: string; amount: number }[]>([]);
  private readonly transactionService = inject(TransactionService);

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

  constructor() {
    void this.loadSuggestions();
  }

  /** Last month's budget and spending in this category (read once; optional). */
  private async loadSuggestions(): Promise<void> {
    const categoryId = this.data.category.id;
    try {
      const [budgets, transactions] = await Promise.all([
        firstValueFrom(this.service.listenMonth(monthKey(this.previousMonth))),
        this.transactionService.listRange({
          from: this.previousMonth,
          to: addMonths(this.previousMonth, 1),
        }),
      ]);
      const list: { label: string; amount: number }[] = [];
      const lastLimit = budgets.find((b) => b.categoryId === categoryId)?.limit;
      if (lastLimit) list.push({ label: `Budget de ${this.previousLabel}`, amount: lastLimit });
      const spent = transactions
        .filter((t) => t.categoryId === categoryId)
        .reduce((sum, t) => sum + t.amount, 0);
      if (spent > 0) list.push({ label: `Dépensé en ${this.previousLabel}`, amount: spent });
      this.suggestions.set(list);
    } catch (error) {
      // The suggestions are only a shortcut: the form works without them.
      console.warn('Budget suggestions unavailable', error);
    }
  }

  protected apply(amount: number): void {
    const control = this.form.controls.limit;
    control.setValue(fromMinorUnits(amount, this.currency()));
    control.markAsDirty();
  }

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
