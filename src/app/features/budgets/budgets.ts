import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { PercentPipe, formatDate } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { switchMap } from 'rxjs';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Budget, Category, Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { BudgetService } from '../../core/services/budget.service';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import { DateRange, addMonths, monthKey, sameRange, startOfMonth } from '../../core/utils/dates';
import { formatMoney } from '../../core/utils/money';
import {
  BudgetStatus,
  budgetStatus,
  budgetSummary,
  totalsByCategory,
} from '../../core/utils/stats';
import { BudgetGauge } from '../../shared/budget-gauge/budget-gauge';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog/confirm-dialog';
import { injectResponsiveDialog } from '../../shared/dialog/responsive-dialog';
import { BudgetDialog, BudgetDialogData } from './budget-dialog/budget-dialog';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';

/** One category of the month, with or without a budget. */
interface BudgetRow {
  category: Category;
  /** Spent this month, minor units. */
  spent: number;
  /** Budget limit, minor units; null = no budget. */
  limit: number | null;
  /** spent / limit (1 = 100 %); null = no budget. */
  ratio: number | null;
  status: BudgetStatus | null;
  /** Gauge width, between 0 and 1. */
  fill: number;
  /** Rounded percentage (112 = 112 %), for aria-valuenow. */
  percent: number;
}

/** "novembre 2026" -> "Novembre 2026" */
/** "2026-11" → 1 November 2026; null when absent or malformed. */
function parseMonth(value: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (!match || +match[2] < 1 || +match[2] > 12) return null;
  return new Date(+match[1], +match[2] - 1, 1);
}

function monthLabel(month: Date): string {
  const label = formatDate(month, 'MMMM y', 'fr');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Budgets (spec 3.6): a monthly budget per category, a consumption gauge in
 * percent, an alert from the profile's threshold (80 % by default) and when
 * a budget is exceeded.
 * Two real-time listeners follow the selected month: its budgets and its expenses.
 */
@Component({
  selector: 'app-budgets',
  imports: [
    EmptyState,
    Skeleton,
    PercentPipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatTooltipModule,
    BudgetGauge,
  ],
  templateUrl: './budgets.html',
  styleUrl: './budgets.scss',
})
export class Budgets {
  private readonly budgetService = inject(BudgetService);
  private readonly transactionService = inject(TransactionService);
  protected readonly categoryService = inject(CategoryService);
  private readonly profileService = inject(ProfileService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogSize = injectResponsiveDialog();

  protected readonly currency = this.profileService.currency;
  protected readonly threshold = this.profileService.alertRatio;
  /** A status is always shown with its icon, never by color alone. */
  protected readonly statusIcon: Record<BudgetStatus, string> = {
    ok: 'check_circle',
    warning: 'warning',
    exceeded: 'error',
  };

  // ---------- Selected month ----------
  private readonly currentMonth = startOfMonth(new Date());
  /** ?month=2026-11 (a notification about that month's budgets), bound by the router. */
  readonly monthParam = input<string | undefined>(undefined, { alias: 'month' });
  /** First day of the selected month: the one of the link, else the current one. */
  protected readonly month = linkedSignal(() => parseMonth(this.monthParam()) ?? this.currentMonth);
  protected readonly key = computed(() => monthKey(this.month()));
  protected readonly label = computed(() => monthLabel(this.month()));
  protected readonly previousLabel = computed(() => monthLabel(addMonths(this.month(), -1)));
  protected readonly isCurrentMonth = computed(
    () => this.month().getTime() === this.currentMonth.getTime(),
  );
  private readonly range = computed<DateRange>(
    () => ({ from: this.month(), to: addMonths(this.month(), 1) }),
    { equal: sameRange },
  );

  /** Share of the month gone by: the mark on the gauges (current month only). */
  protected readonly elapsed = computed(() => {
    if (!this.isCurrentMonth()) return null;
    const today = new Date();
    return today.getDate() / new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  });
  /** Days left in the current month, today included. */
  protected readonly daysLeft = computed(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate() + 1;
  });

  protected goTo(offset: number): void {
    this.month.update((m) => addMonths(m, offset));
  }

  protected goToCurrent(): void {
    this.month.set(this.currentMonth);
  }

  // ---------- Firestore listeners (switchMap closes the previous month's ones) ----------
  private readonly budgetState = toSignal(
    toObservable(this.key).pipe(
      switchMap((key) => withLoadState(() => this.budgetService.listenMonth(key))),
    ),
    { initialValue: { status: 'loading' } as LoadState<Budget[]> },
  );
  private readonly spendingState = toSignal(
    toObservable(this.range).pipe(
      switchMap((range) => withLoadState(() => this.transactionService.listenRange(range))),
    ),
    { initialValue: { status: 'loading' } as LoadState<Transaction[]> },
  );

  protected readonly loading = computed(
    () =>
      this.budgetState().status === 'loading' ||
      this.spendingState().status === 'loading' ||
      !this.categoryService.loaded(),
  );
  protected readonly errorMessage = computed(() => {
    for (const state of [this.budgetState(), this.spendingState()]) {
      if (state.status === 'error') return state.message;
    }
    return '';
  });

  private readonly budgets = computed(() => valueOf(this.budgetState(), []));
  private readonly totals = computed(() =>
    totalsByCategory(valueOf(this.spendingState(), [])),
  );

  // ---------- Rows and summary ----------
  private readonly rows = computed<BudgetRow[]>(() => {
    const spentBy = new Map(this.totals().map((t) => [t.categoryId, t.total]));
    const limitBy = new Map(this.budgets().map((b) => [b.categoryId, b.limit]));
    const threshold = this.threshold();
    return this.categoryService.categories().map((category) => {
      const spent = spentBy.get(category.id) ?? 0;
      const limit = limitBy.get(category.id) ?? null;
      const ratio = limit ? spent / limit : null;
      return {
        category,
        spent,
        limit,
        ratio,
        status: ratio === null ? null : budgetStatus(ratio, threshold),
        fill: ratio === null ? 0 : Math.min(ratio, 1),
        percent: ratio === null ? 0 : Math.round(ratio * 100),
      };
    });
  });

  /** Budgets of the month, the most consumed first (those needing attention lead). */
  protected readonly budgeted = computed(() =>
    this.rows()
      .filter((r) => r.limit !== null)
      .sort((a, b) => b.ratio! - a.ratio!),
  );
  protected readonly unbudgeted = computed(() => this.rows().filter((r) => r.limit === null));
  /** Spent in categories without a budget (not counted in the overall gauge). */
  protected readonly unbudgetedSpent = computed(() =>
    this.unbudgeted().reduce((sum, r) => sum + r.spent, 0),
  );

  /** Budgets at or above the threshold, exceeded ones first. */
  protected readonly alerts = computed(() => this.budgeted().filter((r) => r.status !== 'ok'));

  protected readonly summary = computed(() => {
    // Only the budgets of existing categories (a deleted category's budgets are deleted too).
    const categories = this.categoryService.byId();
    const budgets = this.budgets().filter((b) => categories.has(b.categoryId));
    const summary = budgetSummary(budgets, this.totals());
    return summary
      ? {
          ...summary,
          status: budgetStatus(summary.ratio, this.threshold()),
          fill: Math.min(summary.ratio, 1),
          percent: Math.round(summary.ratio * 100),
          /** Current month: what can still be spent each day. */
          perDay:
            this.isCurrentMonth() && summary.remaining > 0
              ? Math.floor(summary.remaining / this.daysLeft())
              : null,
        }
      : null;
  });

  // ---------- Actions ----------
  protected openEdit(row: BudgetRow): void {
    this.dialog
      .open<BudgetDialog, BudgetDialogData, boolean>(BudgetDialog, {
        data: {
          month: this.key(),
          monthLabel: this.label().toLowerCase(),
          category: row.category,
          limit: row.limit ?? undefined,
          spent: row.spent,
        },
        ...this.dialogSize('460px'),
      })
      .afterClosed()
      .subscribe((saved) => saved && this.snackBar.open('Budget enregistré.', 'OK', { duration: 3000 }));
  }

  protected confirmDelete(row: BudgetRow): void {
    const month = this.key();
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        data: {
          title: 'Supprimer ce budget ?',
          message: `Budget « ${row.category.name} » de ${this.label().toLowerCase()} : ${formatMoney(
            row.limit!,
            this.currency(),
          )}. Les dépenses ne sont pas supprimées.`,
          confirmLabel: 'Supprimer',
          danger: true,
        },
      })
      .afterClosed()
      .subscribe(async (confirmed) => {
        if (!confirmed) return;
        try {
          await this.budgetService.remove(month, row.category.id);
          this.snackBar.open('Budget supprimé.', 'OK', { duration: 3000 });
        } catch (error) {
          console.error(error);
          this.snackBar.open('La suppression a échoué.', 'OK', { duration: 5000 });
        }
      });
  }

  protected readonly copying = signal(false);

  /** Copies the previous month's budgets (missing categories only), in one writeBatch. */
  protected async copyPrevious(): Promise<void> {
    const from = monthKey(addMonths(this.month(), -1));
    const source = this.previousLabel().toLowerCase();
    this.copying.set(true);
    try {
      const categoryIds = new Set(this.categoryService.categories().map((c) => c.id));
      const { copied, skipped } = await this.budgetService.copyMonth(from, this.key(), categoryIds);
      let message: string;
      if (copied > 0) {
        message = `${copied} budget${copied > 1 ? 's' : ''} copié${copied > 1 ? 's' : ''} depuis ${source}.`;
      } else if (skipped > 0) {
        message = `Les budgets de ${source} sont déjà tous définis ce mois-ci.`;
      } else {
        message = `Aucun budget à copier : ${source} n'a pas de budget.`;
      }
      this.snackBar.open(message, 'OK', { duration: 4000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open('La copie a échoué. Veuillez réessayer.', 'OK', { duration: 5000 });
    } finally {
      this.copying.set(false);
    }
  }
}
