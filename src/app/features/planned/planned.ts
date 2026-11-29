import { Component, computed, inject } from '@angular/core';
import { DatePipe, formatDate } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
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
import { addMonths, startOfDay } from '../../core/utils/dates';
import { formatMoney } from '../../core/utils/money';
import {
  Due,
  dueState,
  monthlyCommitment,
  occurrencesBefore,
  plannedForecast,
} from '../../core/utils/planned';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog/confirm-dialog';
import { PayDialog, PayDialogData } from './pay-dialog/pay-dialog';
import { PlannedDialog, PlannedDialogData } from './planned-dialog/planned-dialog';

/** Paid one-off expenses shown under "Payées récemment". */
const PAID_SHOWN = 10;

interface PlannedRow {
  item: PlannedExpense;
  category: Category | undefined;
  dueDate: Date;
  due: Due;
  /** Unpaid occurrences already late (> 1 for a monthly expense left unpaid for months). */
  lateCount: number;
}

interface PlannedGroup {
  title: string;
  rows: PlannedRow[];
}

/**
 * Planned expenses (spec 3.9): one-off or monthly (rent, subscriptions).
 * "Payée" creates the matching transaction; what is left to pay this month
 * is added to the dashboard forecast.
 */
@Component({
  selector: 'app-planned',
  imports: [
    DatePipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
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
  private readonly snackBar = inject(MatSnackBar);
  protected readonly currency = inject(ProfileService).currency;

  protected readonly today = startOfDay(new Date());
  /** First day of next month: end (excluded) of "this month". */
  protected readonly monthEnd = addMonths(this.today, 1);
  protected readonly lastDayOfMonth = new Date(this.monthEnd.getTime() - 86_400_000);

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
    const overdue: PlannedRow[] = [];
    const thisMonth: PlannedRow[] = [];
    const later: PlannedRow[] = [];
    for (const row of this.rows()) {
      if (row.due.state === 'overdue') overdue.push(row);
      else if (row.dueDate < this.monthEnd) thisMonth.push(row);
      else later.push(row);
    }
    return [
      { title: 'En retard', rows: overdue },
      { title: 'Ce mois-ci', rows: thisMonth },
      { title: 'Plus tard', rows: later },
    ].filter((g) => g.rows.length > 0);
  });

  protected readonly paid = computed(() => {
    const categories = this.categoryService.byId();
    return valueOf(this.paidState(), []).map((item) => ({
      item,
      category: categories.get(item.categoryId),
      dueDate: item.dueDate.toDate(),
    }));
  });

  // ---------- Key figures ----------
  protected readonly forecast = computed(() =>
    plannedForecast(this.service.active(), this.today, this.monthEnd),
  );
  protected readonly monthly = computed(() => monthlyCommitment(this.service.active()));
  protected readonly monthlyCount = computed(
    () => this.service.active().filter((i) => i.recurrence === 'monthly').length,
  );
  protected readonly next = computed(() => this.rows().find((r) => r.due.state !== 'overdue'));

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
        width: '520px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((saved) => saved && this.snackBar.open(message, 'OK', { duration: 3000 }));
  }

  protected pay(row: PlannedRow): void {
    this.dialog
      .open<PayDialog, PayDialogData, PaymentReceipt>(PayDialog, {
        data: { planned: row.item, category: row.category },
        width: '520px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((receipt) => {
        if (!receipt) return;
        this.snackBar
          .open(`Dépense « ${row.item.label} » ajoutée à vos transactions.`, 'Annuler', {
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
