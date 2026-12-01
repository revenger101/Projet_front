import { Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { DatePipe, formatDate } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, defer, firstValueFrom, map, of, startWith, switchMap } from 'rxjs';
import { firestoreErrorMessage } from '../../core/firebase/firestore-utils';
import { Transaction } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { ToDatePipe } from '../../core/pipes/to-date.pipe';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import {
  PageCursor,
  TransactionFilters,
  TransactionPage,
  TransactionService,
} from '../../core/services/transaction.service';
import { PERIOD_LABELS, PeriodPreset, dayLabel, periodRange } from '../../core/utils/dates';
import { formatMoney } from '../../core/utils/money';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { normalizeText } from '../../core/utils/text';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog/confirm-dialog';
import { TransactionDialogLauncher } from './transaction-dialog/transaction-dialog-launcher';

type SortKey = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

const SORT_LABELS: Record<SortKey, string> = {
  date_desc: 'Plus récentes',
  date_asc: 'Plus anciennes',
  amount_desc: 'Montant décroissant',
  amount_asc: 'Montant croissant',
};

/** Expenses of one day (date sort), or the whole page in one block (amount sort). */
interface DayGroup {
  key: string;
  /** « Aujourd'hui », « Hier », « samedi 28 novembre »… null when not grouped by day. */
  label: string | null;
  total: number;
  items: Transaction[];
}

const SORTERS: Record<SortKey, (a: Transaction, b: Transaction) => number> = {
  date_desc: (a, b) => b.date.toMillis() - a.date.toMillis(),
  date_asc: (a, b) => a.date.toMillis() - b.date.toMillis(),
  amount_desc: (a, b) => b.amount - a.amount,
  amount_asc: (a, b) => a.amount - b.amount,
};

type PageState =
  | { status: 'loading' }
  | { status: 'ready'; page: TransactionPage }
  | { status: 'error'; message: string };

const sameFilters = (a: TransactionFilters, b: TransactionFilters) =>
  a.categoryId === b.categoryId &&
  a.tag === b.tag &&
  a.from?.getTime() === b.from?.getTime() &&
  a.to?.getTime() === b.to?.getTime();

/**
 * Transactions page (spec 3.2 / 3.3).
 * - Server side (Firestore): category, tag and period filters, cursor pagination.
 * - Client side (computed): text search and sort of the loaded page,
 *   because Firestore has no full-text search.
 */
@Component({
  selector: 'app-transactions',
  imports: [
    RouterLink,
    EmptyState,
    Skeleton,
    DatePipe,
    MoneyPipe,
    ToDatePipe,
    MatButtonModule,
    MatChipsModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './transactions.html',
  styleUrl: './transactions.scss',
})
export class Transactions {
  /** Query parameters (?category=food&tag=vacances), bound by withComponentInputBinding(). */
  readonly category = input<string>();
  readonly tag = input<string>();
  /** ?open=<id>: a notification about this expense opens it in the edit dialog. */
  readonly open = input<string>();

  protected readonly service = inject(TransactionService);
  protected readonly categoryService = inject(CategoryService);
  protected readonly currency = inject(ProfileService).currency;
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly transactionDialog = inject(TransactionDialogLauncher);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      const id = this.open();
      if (id) untracked(() => this.openFromLink(id));
    });
  }

  /** Opens the expense of ?open=<id>, then drops the parameter (back does not reopen it). */
  private async openFromLink(id: string): Promise<void> {
    void this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
    try {
      const transaction = await this.service.get(id);
      if (transaction) await this.transactionDialog.open({ transaction });
      else this.snackBar.open('Cette dépense a été supprimée.', 'OK', { duration: 5000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open("La dépense n'a pas pu être ouverte.", 'OK', { duration: 5000 });
    }
  }

  protected readonly periodLabels = PERIOD_LABELS;
  protected readonly periods = Object.keys(PERIOD_LABELS) as PeriodPreset[];
  protected readonly pageSizes = [10, 25, 50];
  protected readonly sortLabels = SORT_LABELS;
  protected readonly sortKeys = Object.keys(SORT_LABELS) as SortKey[];

  // ---------- Filters applied by Firestore ----------
  /** linkedSignal: starts from the query parameter, then the user can change it. */
  protected readonly categoryFilter = linkedSignal(() => this.category() ?? '');
  protected readonly tagFilter = linkedSignal(() => this.tag() ?? '');
  protected readonly period = signal<PeriodPreset>('all');
  protected readonly customStart = signal<Date | null>(null);
  protected readonly customEnd = signal<Date | null>(null);
  protected readonly pageSize = signal(25);

  /** Known tags, plus the tag from the URL if it is not among the recent ones. */
  protected readonly tagOptions = computed(() => {
    const tags = this.service.knownTags();
    const current = this.tagFilter();
    return current && !tags.some((t) => t.tag === current)
      ? [{ tag: current, count: 0 }, ...tags]
      : tags;
  });

  private readonly filters = computed<TransactionFilters>(
    () => ({
      categoryId: this.categoryFilter() || null,
      tag: this.tagFilter() || null,
      ...periodRange(this.period(), new Date(), this.customStart(), this.customEnd()),
    }),
    { equal: sameFilters },
  );

  // ---------- Pagination (startAfter cursors) ----------
  /**
   * Stack of cursors: element i = last document of page i + 1.
   * linkedSignal resets it to [] (back to page 1) whenever the filters or the page size change.
   */
  private readonly cursors = linkedSignal<unknown, PageCursor[]>({
    source: () => [this.filters(), this.pageSize()],
    computation: () => [],
  });
  protected readonly pageNumber = computed(() => this.cursors().length + 1);

  /** Current page, in real time. switchMap closes the previous listener on every change. */
  private readonly state = toSignal(
    toObservable(
      computed(() => ({
        filters: this.filters(),
        cursor: this.cursors().at(-1) ?? null,
        size: this.pageSize(),
      })),
    ).pipe(
      switchMap(({ filters, cursor, size }) =>
        defer(() => this.service.listenPage(filters, cursor, size)).pipe(
          map((page): PageState => ({ status: 'ready', page })),
          catchError((error) => {
            console.error(error);
            return of<PageState>({ status: 'error', message: firestoreErrorMessage(error) });
          }),
          startWith<PageState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as PageState },
  );

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly errorMessage = computed(() => {
    const state = this.state();
    return state.status === 'error' ? state.message : '';
  });
  private readonly page = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.page : null;
  });
  protected readonly hasNext = computed(() => !!this.page()?.hasNext);

  // ---------- Search and sort (client side, on the loaded page) ----------
  protected readonly search = signal('');
  protected readonly sort = signal<SortKey>('date_desc');

  protected readonly visible = computed(() => {
    const items = this.page()?.items ?? [];
    const term = normalizeText(this.search());
    const categories = this.categoryService.byId();
    const matches = term
      ? items.filter((t) =>
          normalizeText(
            [t.description, categories.get(t.categoryId)?.name ?? '', ...t.tags].join(' '),
          ).includes(term),
        )
      : items;
    return [...matches].sort(SORTERS[this.sort()]);
  });

  protected readonly visibleTotal = computed(() =>
    this.visible().reduce((sum, t) => sum + t.amount, 0),
  );

  /** Sorted by date: one block per day with its total. Sorted by amount: one block. */
  protected readonly groups = computed<DayGroup[]>(() => {
    const items = this.visible();
    if (!this.sort().startsWith('date')) {
      return items.length ? [{ key: 'all', label: null, total: this.visibleTotal(), items }] : [];
    }
    const groups: DayGroup[] = [];
    for (const t of items) {
      const date = t.date.toDate();
      const key = formatDate(date, 'yyyy-MM-dd', 'fr');
      let group = groups.at(-1);
      if (group?.key !== key) {
        group = { key, label: dayLabel(date), total: 0, items: [] };
        groups.push(group);
      }
      group.total += t.amount;
      group.items.push(t);
    }
    return groups;
  });

  /** Chip labels of the active filters. */
  protected readonly categoryChip = computed(() => {
    const id = this.categoryFilter();
    return id ? (this.categoryService.byId().get(id) ?? null) : null;
  });

  protected readonly hasFilters = computed(
    () =>
      !!this.categoryFilter() || !!this.tagFilter() || this.period() !== 'all' || !!this.search(),
  );

  // ---------- Actions ----------
  protected nextPage(): void {
    const last = this.page()?.last;
    if (this.hasNext() && last) this.cursors.update((c) => [...c, last]);
  }

  protected previousPage(): void {
    this.cursors.update((c) => c.slice(0, -1));
  }

  protected resetFilters(): void {
    this.categoryFilter.set('');
    this.tagFilter.set('');
    this.period.set('all');
    this.customStart.set(null);
    this.customEnd.set(null);
    this.search.set('');
  }

  protected openCreate(): void {
    void this.transactionDialog.open();
  }

  protected openEdit(transaction: Transaction): void {
    void this.transactionDialog.open({ transaction });
  }

  protected async confirmDelete(transaction: Transaction): Promise<void> {
    const label =
      transaction.description ||
      this.categoryService.byId().get(transaction.categoryId)?.name ||
      'Dépense';
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
          data: {
            title: 'Supprimer cette dépense ?',
            message: `${label} — ${formatMoney(transaction.amount, this.currency())}, le ${formatDate(
              transaction.date.toDate(),
              'dd/MM/yyyy',
              'fr',
            )}. Cette action est irréversible.`,
            confirmLabel: 'Supprimer',
            danger: true,
          },
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    try {
      await this.service.remove(transaction.id);
      this.notify('Dépense supprimée.');
    } catch (error) {
      console.error(error);
      this.notify('La suppression a échoué.');
    }
  }

  private notify(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 3000 });
  }
}
