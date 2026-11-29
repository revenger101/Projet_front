import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet, PercentPipe, formatDate } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { switchMap } from 'rxjs';
import { UNKNOWN_CATEGORY_COLOR } from '../../core/data/default-categories';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { ToDatePipe } from '../../core/pipes/to-date.pipe';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import { CsvCell, downloadCsv, toCsv } from '../../core/utils/csv';
import { DateRange, PERIOD_LABELS, PeriodPreset, addDays, sameRange, startOfDay } from '../../core/utils/dates';
import { fromMinorUnits } from '../../core/utils/money';
import { compareByCategory, coveringRange, dayCount, reportPeriods } from '../../core/utils/report';
import { filterByRange, percentChange, sumAmounts } from '../../core/utils/stats';

/** Periods offered by the report, in display order. */
const PERIODS: PeriodPreset[] = ['this_month', 'last_month', 'last_30_days', 'this_year', 'all', 'custom'];
/** Expenses shown in the detail table before "Afficher tout". */
const DETAIL_PREVIEW = 25;

/** Totals of one period. */
interface PeriodFigures {
  total: number;
  count: number;
  days: number;
  dailyAverage: number;
}

function figures(transactions: Transaction[], range: DateRange): PeriodFigures {
  const total = sumAmounts(transactions);
  const days = dayCount(range);
  return { total, count: transactions.length, days, dailyAverage: days ? Math.round(total / days) : 0 };
}

/** "2026-11-29": date format of the exported files (understood by every spreadsheet). */
const isoDay = (date: Date) => formatDate(date, 'yyyy-MM-dd', 'fr');

/**
 * Reports (spec 3.5): total, daily average and breakdown by category over a chosen
 * period, compared with the previous period; CSV export and a printable version
 * (the browser's "print to PDF").
 * One real-time listener covers both periods; everything else is computed signals.
 */
@Component({
  selector: 'app-reports',
  imports: [
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    PercentPipe,
    MoneyPipe,
    ToDatePipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports {
  private readonly transactionService = inject(TransactionService);
  private readonly categoryService = inject(CategoryService);
  private readonly profileService = inject(ProfileService);
  private readonly injector = inject(Injector);

  protected readonly currency = this.profileService.currency;
  protected readonly userName = computed(() => this.profileService.profile()?.displayName ?? '');
  protected readonly periods = PERIODS;
  protected readonly periodLabels = PERIOD_LABELS;
  protected readonly generatedAt = new Date();

  // ---------- Period ----------
  protected readonly period = signal<PeriodPreset>('this_month');
  protected readonly customStart = signal<Date | null>(null);
  protected readonly customEnd = signal<Date | null>(null);

  private readonly today = startOfDay(this.generatedAt);
  private readonly periodsInfo = computed(
    () => reportPeriods(this.period(), this.today, this.customStart(), this.customEnd()),
    {
      equal: (a, b) =>
        sameRange(a.current, b.current) &&
        (a.previous === b.previous || (!!a.previous && !!b.previous && sameRange(a.previous, b.previous))),
    },
  );
  private readonly queryRange = computed(() => coveringRange(this.periodsInfo()), { equal: sameRange });

  // ---------- Firestore listener (both periods in one query) ----------
  private readonly state = toSignal(
    toObservable(this.queryRange).pipe(
      switchMap((range) => withLoadState(() => this.transactionService.listenRange(range))),
    ),
    { initialValue: { status: 'loading' } as LoadState<Transaction[]> },
  );
  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly errorMessage = computed(() => {
    const state = this.state();
    return state.status === 'error' ? state.message : '';
  });
  private readonly all = computed(() => valueOf(this.state(), []));

  /** Transactions of the report period, newest first (the query is ordered by date desc). */
  protected readonly transactions = computed(() =>
    filterByRange(this.all(), this.periodsInfo().current),
  );
  private readonly previousTransactions = computed(() => {
    const previous = this.periodsInfo().previous;
    return previous ? filterByRange(this.all(), previous) : [];
  });

  /**
   * Bounds actually shown: an open side ("Toutes les dates", custom range without
   * an end) is closed with the first / last expense, or today.
   */
  protected readonly shownRange = computed<{ from: Date | null; to: Date }>(() => {
    const { from, to } = this.periodsInfo().current;
    const list = this.transactions();
    const first = list.length ? startOfDay(list[list.length - 1].date.toDate()) : null;
    const last = list.length ? startOfDay(list[0].date.toDate()) : this.today;
    return {
      from: from ?? first,
      to: to ? addDays(to, -1) : last > this.today ? last : this.today,
    };
  });

  protected readonly current = computed(() => {
    const { from, to } = this.shownRange();
    return figures(this.transactions(), { from, to: addDays(to, 1) });
  });
  protected readonly previous = computed(() => {
    const range = this.periodsInfo().previous;
    return range ? { ...figures(this.previousTransactions(), range), from: range.from!, to: addDays(range.to!, -1) } : null;
  });
  protected readonly change = computed(() => {
    const previous = this.previous();
    if (!previous) return null;
    const current = this.current();
    return {
      total: percentChange(current.total, previous.total),
      dailyAverage: percentChange(current.dailyAverage, previous.dailyAverage),
      count: percentChange(current.count, previous.count),
    };
  });

  // ---------- By category ----------
  protected readonly categories = computed(() => {
    const byId = this.categoryService.byId();
    return compareByCategory(this.transactions(), this.previousTransactions()).map((row) => {
      const category = byId.get(row.categoryId);
      return {
        ...row,
        name: category?.name ?? 'Catégorie inconnue',
        color: category?.color ?? UNKNOWN_CATEGORY_COLOR,
      };
    });
  });
  protected readonly maxShare = computed(() =>
    Math.max(0, ...this.categories().map((r) => r.share)),
  );

  // ---------- Detail ----------
  protected readonly showAll = signal(false);
  protected readonly detail = computed(() =>
    this.showAll() ? this.transactions() : this.transactions().slice(0, DETAIL_PREVIEW),
  );

  protected categoryName(id: string): string {
    return this.categoryService.byId().get(id)?.name ?? 'Catégorie inconnue';
  }

  protected categoryColor(id: string): string {
    return this.categoryService.byId().get(id)?.color ?? UNKNOWN_CATEGORY_COLOR;
  }

  // ---------- Export / print ----------
  private fileSuffix(): string {
    const { from, to } = this.shownRange();
    return `${from ? isoDay(from) : 'debut'}_${isoDay(to)}`;
  }

  /** Detailed expenses of the period. */
  protected exportTransactions(): void {
    const currency = this.currency();
    const rows: CsvCell[][] = [
      ['Date', 'Description', 'Catégorie', 'Tags', 'Montant', 'Devise', 'Source'],
      ...this.transactions().map((t) => [
        isoDay(t.date.toDate()),
        t.description,
        this.categoryName(t.categoryId),
        t.tags.join(', '),
        fromMinorUnits(t.amount, currency),
        currency,
        t.source,
      ]),
    ];
    downloadCsv(`depenses_${this.fileSuffix()}.csv`, toCsv(rows));
  }

  /** Summary by category, with the previous period. */
  protected exportCategories(): void {
    const currency = this.currency();
    const withPrevious = !!this.previous();
    const header = ['Catégorie', 'Nombre de dépenses', `Total (${currency})`, 'Part (%)'];
    if (withPrevious) header.push(`Période précédente (${currency})`, 'Évolution (%)');
    const round1 = (n: number) => Math.round(n * 10) / 10;
    const rows: CsvCell[][] = [
      header,
      ...this.categories().map((r) => {
        const row: CsvCell[] = [r.name, r.count, fromMinorUnits(r.total, currency), round1(r.share * 100)];
        if (withPrevious) {
          row.push(fromMinorUnits(r.previousTotal, currency), r.change === null ? '' : round1(r.change));
        }
        return row;
      }),
    ];
    downloadCsv(`rapport-categories_${this.fileSuffix()}.csv`, toCsv(rows));
  }

  /** Shows every expense, then opens the print dialog once the page is rendered. */
  protected print(): void {
    if (this.showAll()) {
      window.print();
      return;
    }
    this.showAll.set(true);
    afterNextRender(() => window.print(), { injector: this.injector });
  }
}
