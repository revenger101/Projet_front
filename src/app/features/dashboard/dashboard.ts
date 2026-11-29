import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, switchMap } from 'rxjs';
import { UNKNOWN_CATEGORY_COLOR } from '../../core/data/default-categories';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Budget, Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { BudgetService } from '../../core/services/budget.service';
import { CategoryService } from '../../core/services/category.service';
import { PlannedService } from '../../core/services/planned.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import {
  DateRange,
  PERIOD_LABELS,
  PeriodPreset,
  addMonths,
  monthKey,
  periodRange,
  previousMonthToDate,
  rangeContains,
  sameRange,
  startOfMonth,
} from '../../core/utils/dates';
import {
  BudgetStatus,
  budgetStatus,
  budgetSummary,
  filterByRange,
  monthlyTotals,
  percentChange,
  sumAmounts,
  totalsByCategory,
} from '../../core/utils/stats';
import { plannedForecast } from '../../core/utils/planned';
import {
  TransactionDialog,
  TransactionDialogData,
} from '../transactions/transaction-dialog/transaction-dialog';
import { CategoryBarChart, ChartItem } from './charts/category-bar-chart';
import { MonthlyChart } from './charts/monthly-chart';

/** Months shown in the evolution chart (current month included). */
const HISTORY_MONTHS = 12;
/** Top categories listed for the current month. */
const TOP_COUNT = 5;
/** Bars of the breakdown chart; the smaller categories are grouped together. */
const CHART_MAX_BARS = 8;

/**
 * Dashboard (spec 3.4).
 * - One real-time listener on the last 12 months feeds the month figures,
 *   the top categories and the monthly evolution (aggregated by computed signals).
 * - The summary by category uses a period chosen by the user. When that period
 *   is inside the 12 months already loaded, no extra query is made.
 * - The charts (Chart.js) are loaded with @defer (on viewport).
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    DatePipe,
    DecimalPipe,
    PercentPipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    CategoryBarChart,
    MonthlyChart,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly transactionService = inject(TransactionService);
  private readonly budgetService = inject(BudgetService);
  private readonly categoryService = inject(CategoryService);
  private readonly profileService = inject(ProfileService);
  private readonly plannedService = inject(PlannedService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly currency = this.profileService.currency;
  protected readonly periodLabels = PERIOD_LABELS;
  protected readonly periods = Object.keys(PERIOD_LABELS) as PeriodPreset[];

  // ---------- Fixed dates (computed once when the page opens) ----------
  protected readonly today = new Date();
  protected readonly monthStart = startOfMonth(this.today);
  private readonly monthRange = periodRange('this_month', this.today);
  private readonly previousRange = previousMonthToDate(this.today);
  private readonly historyStart = addMonths(this.today, -(HISTORY_MONTHS - 1));
  private readonly historyRange: DateRange = { from: this.historyStart, to: this.monthRange.to };

  // ---------- Firestore listeners ----------
  private readonly historyState = toSignal(
    withLoadState(() => this.transactionService.listenRange(this.historyRange)),
    { initialValue: { status: 'loading' } as LoadState<Transaction[]> },
  );
  private readonly budgetState = toSignal(
    withLoadState(() => this.budgetService.listenMonth(monthKey(this.today))),
    { initialValue: { status: 'loading' } as LoadState<Budget[]> },
  );

  private readonly history = computed(() => valueOf(this.historyState(), []));
  private readonly budgets = computed(() => valueOf(this.budgetState(), []));
  protected readonly loading = computed(() => this.historyState().status === 'loading');
  protected readonly budgetsLoaded = computed(() => this.budgetState().status === 'ready');
  protected readonly errorMessage = computed(() => {
    const state = this.historyState();
    return state.status === 'error' ? state.message : '';
  });

  // ---------- Current month ----------
  private readonly monthTransactions = computed(() =>
    filterByRange(this.history(), this.monthRange),
  );
  protected readonly monthTotal = computed(() => sumAmounts(this.monthTransactions()));
  protected readonly monthCount = computed(() => this.monthTransactions().length);
  /** Previous month up to the same day, to compare periods of the same length. */
  protected readonly previousTotal = computed(() =>
    sumAmounts(filterByRange(this.history(), this.previousRange)),
  );
  protected readonly monthChange = computed(() =>
    percentChange(this.monthTotal(), this.previousTotal()),
  );
  protected readonly dailyAverage = computed(() =>
    Math.round(this.monthTotal() / this.today.getDate()),
  );

  // ---------- Month forecast (spec 3.9) ----------
  /** Planned expenses still to pay before the end of the month (late ones included). */
  protected readonly planned = computed(() =>
    plannedForecast(this.plannedService.active(), this.today, this.monthRange.to!),
  );
  protected readonly plannedLoaded = computed(
    () => this.plannedService.activeState().status !== 'loading',
  );
  /** Already spent + still planned this month. */
  protected readonly forecast = computed(() => this.monthTotal() + this.planned().total);

  private readonly monthByCategory = computed(() => totalsByCategory(this.monthTransactions()));

  private statusOf(ratio: number): BudgetStatus {
    return budgetStatus(ratio, this.profileService.alertRatio());
  }

  /** Overall budget of the month (categories with a budget only). */
  protected readonly budget = computed(() => {
    const summary = budgetSummary(this.budgets(), this.monthByCategory());
    return summary
      ? {
          ...summary,
          status: this.statusOf(summary.ratio),
          fill: Math.min(summary.ratio, 1),
          percent: Math.round(summary.ratio * 100),
        }
      : null;
  });

  protected readonly topCategories = computed(() => {
    const categories = this.categoryService.byId();
    const budgets = new Map(this.budgets().map((b) => [b.categoryId, b.limit]));
    return this.monthByCategory()
      .slice(0, TOP_COUNT)
      .map((row) => {
        const category = categories.get(row.categoryId);
        const limit = budgets.get(row.categoryId);
        const ratio = limit ? row.total / limit : null;
        return {
          ...row,
          name: category?.name ?? 'Catégorie inconnue',
          color: category?.color ?? UNKNOWN_CATEGORY_COLOR,
          icon: category?.icon ?? 'help',
          limit,
          budgetRatio: ratio,
          budgetStatus: ratio === null ? null : this.statusOf(ratio),
        };
      });
  });

  // ---------- Monthly evolution ----------
  protected readonly months = computed(() =>
    monthlyTotals(this.history(), this.historyStart, HISTORY_MONTHS),
  );

  // ---------- Summary by category, on a chosen period ----------
  protected readonly period = signal<PeriodPreset>('this_month');
  protected readonly customStart = signal<Date | null>(null);
  protected readonly customEnd = signal<Date | null>(null);

  private readonly summaryRange = computed(
    () => periodRange(this.period(), this.today, this.customStart(), this.customEnd()),
    { equal: sameRange },
  );
  /** true when the period is inside the 12 months already loaded: no extra query. */
  private readonly summaryCovered = computed(() =>
    rangeContains(this.historyRange, this.summaryRange()),
  );
  /** Extra listener, only for periods outside the 12 months (e.g. "Toutes les dates"). */
  private readonly extraState = toSignal(
    toObservable(computed(() => (this.summaryCovered() ? null : this.summaryRange()))).pipe(
      switchMap((range) =>
        range ? withLoadState(() => this.transactionService.listenRange(range)) : of(null),
      ),
    ),
    { initialValue: null },
  );

  protected readonly summaryLoading = computed(() =>
    this.summaryCovered() ? this.loading() : this.extraState()?.status === 'loading',
  );
  protected readonly summaryError = computed(() => {
    const state = this.summaryCovered() ? this.historyState() : this.extraState();
    return state?.status === 'error' ? state.message : '';
  });
  private readonly summaryTransactions = computed(() =>
    this.summaryCovered()
      ? filterByRange(this.history(), this.summaryRange())
      : valueOf(this.extraState() ?? undefined, []),
  );
  protected readonly summaryTotal = computed(() => sumAmounts(this.summaryTransactions()));
  protected readonly summaryCount = computed(() => this.summaryTransactions().length);
  protected readonly summary = computed(() => {
    const categories = this.categoryService.byId();
    return totalsByCategory(this.summaryTransactions()).map((row) => {
      const category = categories.get(row.categoryId);
      return {
        ...row,
        name: category?.name ?? 'Catégorie inconnue',
        color: category?.color ?? UNKNOWN_CATEGORY_COLOR,
      };
    });
  });

  /** Chart bars: the biggest categories, the rest grouped in one bar. */
  protected readonly summaryChart = computed<ChartItem[]>(() => {
    const rows = this.summary();
    const items = rows.map((r) => ({ label: r.name, value: r.total, color: r.color }));
    if (items.length <= CHART_MAX_BARS) return items;
    const head = items.slice(0, CHART_MAX_BARS - 1);
    const rest = items.slice(CHART_MAX_BARS - 1);
    return [
      ...head,
      {
        label: `${rest.length} autres catégories`,
        value: rest.reduce((sum, i) => sum + i.value, 0),
        color: UNKNOWN_CATEGORY_COLOR,
      },
    ];
  });

  // ---------- Actions ----------
  protected openCreate(): void {
    this.dialog
      .open<TransactionDialog, TransactionDialogData, boolean>(TransactionDialog, {
        data: {},
        width: '560px',
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((saved) => saved && this.snackBar.open('Dépense ajoutée.', 'OK', { duration: 3000 }));
  }
}
