import { Component, computed, inject } from '@angular/core';
import { DatePipe, formatDate } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LoadState, valueOf, withLoadState } from '../../core/firebase/firestore-utils';
import { Category, PlannedExpense } from '../../core/models';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { CategoryService } from '../../core/services/category.service';
import { PaymentReceipt, PlannedService } from '../../core/services/planned.service';
import { ProfileService } from '../../core/services/profile.service';
import { addDays, addMonths, startOfDay } from '../../core/utils/dates';
import { formatMoney } from '../../core/utils/money';
import {
  Due,
  dueState,
  monthlyCommitment,
  occurrencesBefore,
  plannedForecast,
} from '../../core/utils/planned';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog/confirm-dialog';
import { injectResponsiveDialog } from '../../shared/dialog/responsive-dialog';
import { PayDialog, PayDialogData } from './pay-dialog/pay-dialog';
import { PlannedDialog, PlannedDialogData } from './planned-dialog/planned-dialog';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';

/** Paid one-off expenses shown under "Payées récemment". */
const PAID_SHOWN = 10;

/** The summary looks this many days ahead (a rolling window: still useful on the 30th). */
const HORIZON_DAYS = 30;

interface PlannedRow {
  item: PlannedExpense;
  category: Category | undefined;
  dueDate: Date;
  due: Due;
  /** Unpaid occurrences already late (> 1 for a monthly expense left unpaid for months). */
  lateCount: number;
}

interface PlannedGroup {
  id: string;
  title: string;
  rows: PlannedRow[];
}

/** One day of the 30-day strip that has something to pay. */
interface StripMark {
  /** Position on the strip, 0–100 (%). */
  left: number;
  /** Dot diameter in px: grows with the amount. */
  size: number;
  overdue: boolean;
  title: string;
}

/**
 * Planned expenses (spec 3.9): one-off or monthly (rent, subscriptions).
 * Shown as a timeline (late, next 7 days, later); "Payer" creates the
 * matching transaction. What is left to pay this month feeds the dashboard forecast.
 */
@Component({
  selector: 'app-planned',
  imports: [
    EmptyState,
    Skeleton,
    DatePipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './planned.html',
  styleUrl: './planned.scss',
})
export class Planned {
  private readonly service = inject(PlannedService);
  private readonly categoryService = inject(CategoryService);
  private readonly dialog = inject(MatDialog);
  private readonly dialogSize = injectResponsiveDialog();
  private readonly snackBar = inject(MatSnackBar);
  protected readonly currency = inject(ProfileService).currency;

  protected readonly today = startOfDay(new Date());
  /** End (excluded) of the summary window. */
  protected readonly horizon = addDays(this.today, HORIZON_DAYS);
  protected readonly horizonLast = addDays(this.horizon, -1);
  /** First day of next month: marked on the strip when inside the window. */
  private readonly nextMonth = addMonths(this.today, 1);

  // ---------- Data ----------
  private readonly paidState = toSignal(
    withLoadState(() => this.service.listenPaid(PAID_SHOWN)),
    { initialValue: { status: 'loading' } as LoadState<PlannedExpense[]> },
  );

  protected readonly loading = computed(
    () => this.service.activeState().status === 'loading' || !this.categoryService.loaded(),
  );
  protected readonly errorMessage = computed(() => {
    for (const state of [this.service.activeState(), this.paidState()]) {
      if (state.status === 'error') return state.message;
    }
    return '';
  });

  private readonly rows = computed<PlannedRow[]>(() => {
    const categories = this.categoryService.byId();
    return this.service.active().map((item) => {
      const dueDate = item.dueDate.toDate();
      return {
        item,
        category: categories.get(item.categoryId),
        dueDate,
        due: dueState(dueDate, this.today),
        lateCount: occurrencesBefore(item, this.today).length,
      };
    });
  });

  /** Rows are already sorted by due date (Firestore orderBy). */
  protected readonly groups = computed<PlannedGroup[]>(() => {
    const groups: PlannedGroup[] = [
      { id: 'overdue', title: 'En retard', rows: [] },
      { id: 'week', title: 'Dans les 7 jours', rows: [] },
      { id: 'later', title: 'Plus tard', rows: [] },
    ];
    for (const row of this.rows()) {
      const index = row.due.state === 'overdue' ? 0 : row.due.state === 'later' ? 2 : 1;
      groups[index].rows.push(row);
    }
    return groups.filter((g) => g.rows.length > 0);
  });

  protected readonly paid = computed(() => {
    const categories = this.categoryService.byId();
    return valueOf(this.paidState(), []).map((item) => ({
      item,
      category: categories.get(item.categoryId),
      dueDate: item.dueDate.toDate(),
    }));
  });

  // ---------- Summary ----------
  protected readonly forecast = computed(() =>
    plannedForecast(this.service.active(), this.today, this.horizon),
  );
  protected readonly monthly = computed(() => monthlyCommitment(this.service.active()));
  protected readonly monthlyCount = computed(
    () => this.service.active().filter((i) => i.recurrence === 'monthly').length,
  );
  protected readonly next = computed(() => this.rows().find((r) => r.due.state !== 'overdue'));

  /** The next 30 days as a strip: one dot per day with something to pay, late ones at the start. */
  protected readonly strip = computed(() => {
    const byDay = new Map<number, { amount: number; labels: string[]; overdue: boolean }>();
    for (const item of this.service.active()) {
      for (const date of occurrencesBefore(item, this.horizon)) {
        const offset = Math.max(0, dueState(date, this.today).days);
        const overdue = date < this.today;
        const key = overdue ? -1 : offset;
        const day = byDay.get(key) ?? { amount: 0, labels: [], overdue };
        day.amount += item.amount;
        day.labels.push(item.label);
        byDay.set(key, day);
      }
    }
    const largest = Math.max(1, ...[...byDay.values()].map((d) => d.amount));
    const currency = this.currency();
    const marks: StripMark[] = [...byDay.entries()].map(([key, day]) => ({
      left: (Math.max(0, key) / (HORIZON_DAYS - 1)) * 100,
      size: Math.round(10 + 10 * Math.sqrt(day.amount / largest)),
      overdue: day.overdue,
      title:
        (day.overdue
          ? 'En retard'
          : formatDate(addDays(this.today, key), 'EEEE d MMMM', 'fr')) +
        ` : ${day.labels.join(', ')} (${formatMoney(day.amount, currency)})`,
    }));
    const monthOffset = dueState(this.nextMonth, this.today).days;
    return {
      marks,
      month:
        monthOffset > 0 && monthOffset < HORIZON_DAYS
          ? { left: (monthOffset / (HORIZON_DAYS - 1)) * 100, date: this.nextMonth }
          : null,
    };
  });

  /** "Demain", "Dans 5 jours", "En retard de 3 jours"… */
  protected when(row: PlannedRow): string {
    const days = row.due.days;
    switch (row.due.state) {
      case 'overdue':
        return `En retard de ${-days} jour${days < -1 ? 's' : ''}`;
      case 'today':
        return "Aujourd'hui";
      default:
        return days === 1 ? 'Demain' : `Dans ${days} jours`;
    }
  }

  // ---------- Actions ----------
  protected openCreate(): void {
    this.openForm({}, 'Dépense planifiée ajoutée.');
  }

  protected openEdit(row: PlannedRow): void {
    this.openForm({ planned: row.item }, 'Dépense planifiée modifiée.');
  }

  private openForm(data: PlannedDialogData, message: string): void {
    this.dialog
      .open<PlannedDialog, PlannedDialogData, boolean>(PlannedDialog, {
        data,
        ...this.dialogSize('520px'),
      })
      .afterClosed()
      .subscribe((saved) => saved && this.snackBar.open(message, 'OK', { duration: 3000 }));
  }

  protected pay(row: PlannedRow): void {
    this.dialog
      .open<PayDialog, PayDialogData, PaymentReceipt>(PayDialog, {
        data: { planned: row.item, category: row.category },
        ...this.dialogSize('480px'),
      })
      .afterClosed()
      .subscribe((receipt) => {
        if (!receipt) return;
        this.snackBar
          .open(`Paiement enregistré : « ${row.item.label} » est dans vos dépenses.`, 'Annuler', {
            duration: 8000,
          })
          .onAction()
          .subscribe(() => this.undo(() => this.service.undoPayment(receipt), 'Paiement annulé.'));
      });
  }

  /** Monthly expense: moves to the next month without recording a payment. */
  protected async skip(row: PlannedRow): Promise<void> {
    const previous = row.item.dueDate;
    try {
      await this.service.skip(row.item);
    } catch (error) {
      console.error(error);
      this.snackBar.open("L'opération a échoué.", 'OK', { duration: 5000 });
      return;
    }
    const date = formatDate(row.dueDate, 'd MMMM', 'fr');
    this.snackBar
      .open(`Échéance du ${date} ignorée.`, 'Annuler', { duration: 8000 })
      .onAction()
      .subscribe(() =>
        this.undo(() => this.service.setDueDate(row.item.id, previous), 'Échéance rétablie.'),
      );
  }

  private async undo(action: () => Promise<void>, message: string): Promise<void> {
    try {
      await action();
      this.snackBar.open(message, 'OK', { duration: 3000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open("L'annulation a échoué.", 'OK', { duration: 5000 });
    }
  }

  protected confirmDelete(item: PlannedExpense, paid = false): void {
    const amount = formatMoney(item.amount, this.currency());
    const message = paid
      ? `« ${item.label} » (${amount}) sera retirée de l'historique. La dépense enregistrée reste dans vos transactions.`
      : item.recurrence === 'monthly'
        ? `« ${item.label} » (${amount} par mois) ne sera plus prévue. Les paiements déjà enregistrés restent dans vos transactions.`
        : `« ${item.label} » (${amount}) ne sera plus prévue.`;
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        data: { title: 'Supprimer cette dépense planifiée ?', message, confirmLabel: 'Supprimer', danger: true },
      })
      .afterClosed()
      .subscribe(async (confirmed) => {
        if (!confirmed) return;
        try {
          await this.service.remove(item.id);
          this.snackBar.open('Dépense planifiée supprimée.', 'OK', { duration: 3000 });
        } catch (error) {
          console.error(error);
          this.snackBar.open('La suppression a échoué.', 'OK', { duration: 5000 });
        }
      });
  }
}
