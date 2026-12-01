import { Component, computed, inject } from '@angular/core';
import { DecimalPipe, formatDate } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Budget, Category, Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { BudgetService } from '../../core/services/budget.service';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import { addMonths, monthKey, startOfMonth } from '../../core/utils/dates';
import { BudgetStatus, budgetStatus, totalsByCategory } from '../../core/utils/stats';
import { BudgetGauge } from '../../shared/budget-gauge/budget-gauge';
import { injectResponsiveDialog } from '../../shared/dialog/responsive-dialog';
import { CategoryDialog, CategoryDialogData } from './category-dialog/category-dialog';
import {
  CategoryDeleteDialog,
  CategoryDeleteDialogData,
} from './category-delete-dialog/category-delete-dialog';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';

/** One tile: the category and its current month. */
interface CategoryTile {
  category: Category;
  /** Spent this month, minor units. */
  spent: number;
  count: number;
  /** Spent last month, minor units: the reference early in a month. */
  previous: number;
  /** This month's budget, minor units; null = none. */
  limit: number | null;
  ratio: number;
  status: BudgetStatus;
}

/**
 * Categories page (spec 3.8): create, edit, delete with reassignment.
 * Each tile also shows the category's current month (spent, budget), read by
 * two real-time listeners, so the page tells which categories matter.
 */
@Component({
  selector: 'app-categories',
  imports: [
    EmptyState,
    Skeleton,
    DecimalPipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    BudgetGauge,
  ],
  templateUrl: './categories.html',
  styleUrl: './categories.scss',
})
export class Categories {
  protected readonly service = inject(CategoryService);
  protected readonly transactionService = inject(TransactionService);
  private readonly budgetService = inject(BudgetService);
  private readonly profile = inject(ProfileService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogSize = injectResponsiveDialog();

  protected readonly currency = this.profile.currency;
  protected readonly statusIcon: Record<BudgetStatus, string> = {
    ok: 'check_circle',
    warning: 'warning',
    exceeded: 'error',
  };

  // ---------- The current month ----------
  private readonly month = startOfMonth(new Date());
  private readonly previousMonth = addMonths(this.month, -1);
  protected readonly monthLabel = formatDate(this.month, 'MMMM y', 'fr');
  protected readonly monthName = formatDate(this.month, 'MMMM', 'fr');
  protected readonly previousMonthName = formatDate(this.previousMonth, 'MMMM', 'fr');
  /** Share of the month gone by: the mark on the budget gauges. */
  protected readonly elapsed = (() => {
    const today = new Date();
    return today.getDate() / new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  })();

  private readonly spendingState = toSignal(
    withLoadState(() =>
      this.transactionService.listenRange({
        from: this.previousMonth,
        to: addMonths(this.month, 1),
      }),
    ),
    { initialValue: { status: 'loading' } as LoadState<Transaction[]> },
  );
  private readonly budgetState = toSignal(
    withLoadState(() => this.budgetService.listenMonth(monthKey(this.month))),
    { initialValue: { status: 'loading' } as LoadState<Budget[]> },
  );

  protected readonly loading = computed(
    () => !this.service.loaded() || this.spendingState().status === 'loading',
  );
  protected readonly error = computed(() => {
    const state = this.spendingState();
    return state.status === 'error' ? state.message : '';
  });

  protected readonly tiles = computed<CategoryTile[]>(() => {
    const start = this.month.getTime();
    const all = valueOf(this.spendingState(), []);
    const byCategory = (list: Transaction[]) =>
      new Map(totalsByCategory(list).map((t) => [t.categoryId, t]));
    const totals = byCategory(all.filter((t) => t.date.toMillis() >= start));
    const previous = byCategory(all.filter((t) => t.date.toMillis() < start));
    const limits = new Map(valueOf(this.budgetState(), []).map((b) => [b.categoryId, b.limit]));
    const threshold = this.profile.alertRatio();
    return this.service.categories().map((category) => {
      const spent = totals.get(category.id)?.total ?? 0;
      const limit = limits.get(category.id) ?? null;
      const ratio = limit ? spent / limit : 0;
      return {
        category,
        spent,
        count: totals.get(category.id)?.count ?? 0,
        previous: previous.get(category.id)?.total ?? 0,
        limit,
        ratio,
        status: budgetStatus(ratio, threshold),
      };
    });
  });

  // ---------- Dialogs ----------

  protected openCreate(): void {
    this.dialog
      .open<CategoryDialog, CategoryDialogData, boolean>(CategoryDialog, {
        data: {},
        ...this.dialogSize('560px'),
      })
      .afterClosed()
      .subscribe((saved) => saved && this.notify('Catégorie créée.'));
  }

  protected openEdit(category: Category): void {
    this.dialog
      .open<CategoryDialog, CategoryDialogData, boolean>(CategoryDialog, {
        data: { category },
        ...this.dialogSize('560px'),
      })
      .afterClosed()
      .subscribe((saved) => saved && this.notify('Catégorie modifiée.'));
  }

  protected openDelete(category: Category): void {
    this.dialog
      .open<CategoryDeleteDialog, CategoryDeleteDialogData, boolean>(CategoryDeleteDialog, {
        data: { category },
        ...this.dialogSize('480px'),
      })
      .afterClosed()
      .subscribe((deleted) => deleted && this.notify(`« ${category.name} » supprimée.`));
  }

  private notify(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 3000 });
  }
}
