import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe, NgTemplateOutlet, PercentPipe, formatDate } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { filter, switchMap } from 'rxjs';
import { UNKNOWN_CATEGORY_COLOR } from '../../core/data/default-categories';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { ToDatePipe } from '../../core/pipes/to-date.pipe';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import { CsvCell, downloadCsv, toCsv } from '../../core/utils/csv';
import { DateRange, PeriodPreset, addDays, rangeLabel, sameRange, startOfDay } from '../../core/utils/dates';
import { fromMinorUnits, splitMoney } from '../../core/utils/money';
import {
  compareByCategory,
  coveringRange,
  cumulativeByDay,
  dayCount,
  reportPeriods,
} from '../../core/utils/report';
import { filterByRange, percentChange, sumAmounts } from '../../core/utils/stats';
import { Logo } from '../../shared/logo/logo';
import { PaceChart } from './pace-chart';
import { EmptyState } from '../../shared/empty-state/empty-state';

/** Periods offered by the report, in display order, with their chip label. */
const PERIODS: { value: PeriodPreset; label: string }[] = [
  { value: 'this_month', label: 'Ce mois-ci' },
  { value: 'last_month', label: 'Mois dernier' },
  { value: 'last_30_days', label: '30 derniers jours' },
  { value: 'this_year', label: 'Cette année' },
  { value: 'all', label: 'Tout' },
  { value: 'custom', label: 'Personnalisée' },
];
/** Expenses shown in the detail table before "Afficher tout". */
const DETAIL_PREVIEW = 25;

/** Data of the pace chart: running totals of both periods. */
interface PaceData {
  from: Date;
  current: number[];
  previousFrom: Date | null;
  previous: number[] | null;
}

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
    EmptyState,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    PercentPipe,
    MoneyPipe,
    ToDatePipe,
    RouterLink,
    MatButtonModule,
    ReactiveFormsModule,
    MatChipsModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    Logo,
    PaceChart,
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports {
  private readonly transactionService = inject(TransactionService);
  private readonly categoryService = inject(CategoryService);
  private readonly profileService = inject(ProfileService);
  private readonly injector = inject(Injector);

  constructor() {
    // Clicking the selected chip unselects it: select it again (after the
    // listbox's own update, or it would undo this one).
    let last = this.periodControl.value;
    this.periodControl.valueChanges.subscribe((value) => {
      if (value) last = value;
      else queueMicrotask(() => this.periodControl.setValue(last));
    });
  }

  protected readonly currency = this.profileService.currency;
  protected readonly userName = computed(() => this.profileService.profile()?.displayName ?? '');
  protected readonly periods = PERIODS;
  protected readonly generatedAt = new Date();

  // ---------- Period ----------
  /** Chips of the period: one is always selected. */
  protected readonly periodControl = new FormControl<PeriodPreset>('this_month', { nonNullable: true });
  protected readonly period = toSignal(
    this.periodControl.valueChanges.pipe(filter((value): value is PeriodPreset => !!value)),
    {
      initialValue: this.periodControl.value,
    },
  );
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

  /** "Du 1er au 30 novembre 2026" (null: no expense at all). */
  protected readonly rangeText = computed(() => {
    const { from, to } = this.shownRange();
    if (!from) return null;
    const text = rangeLabel(from, to);
    return text.charAt(0).toUpperCase() + text.slice(1);
  });
  protected readonly previousText = computed(() => {
    const previous = this.previous();
    return previous ? rangeLabel(previous.from, previous.to) : '';
  });
  /** The total, with a smaller currency: "2 332,600" + "TND". */
  protected readonly totalParts = computed(() => splitMoney(this.current().total, this.currency()));

  /**
   * Running totals for the pace chart. A period still in progress stops at
   * today; the previous period starts on its own first day.
   * While another period loads, the chart keeps the last data: it is updated
   * in place rather than destroyed and created again.
   */
  protected readonly pace = linkedSignal<PaceData | null | undefined, PaceData | null>({
    source: () => (this.loading() ? undefined : this.computePace()),
    computation: (data, previous) => (data === undefined ? (previous?.value ?? null) : data),
  });

  private computePace(): PaceData | null {
    const { from, to } = this.shownRange();
    if (!from || !this.transactions().length) return null;
    const end = to < this.today ? to : this.today;
    const days = dayCount({ from, to: addDays(end, 1) });
    if (days < 2) return null;
    const previousRange = this.periodsInfo().previous;
    return {
      from,
      current: cumulativeByDay(this.transactions(), from, days),
      previousFrom: previousRange?.from ?? null,
      previous: previousRange?.from
        ? cumulativeByDay(this.previousTransactions(), previousRange.from, dayCount(previousRange))
        : null,
    };
  }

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
  /** Longest bar: the largest amount of either period, so both read on the same scale. */
  protected readonly categoryScale = computed(() =>
    Math.max(1, ...this.categories().map((r) => Math.max(r.total, r.previousTotal))),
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
