import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { BATCH_LIMIT } from '../../../core/firebase/firestore-utils';
import { CurrencyCode } from '../../../core/models';
import {
  AmountCounts,
  CurrencyChangeError,
  ProfileService,
} from '../../../core/services/profile.service';
import {
  CURRENCY_DECIMALS,
  CURRENCY_NAMES,
  MAX_RATE,
  MIN_RATE,
  SUPPORTED_CURRENCIES,
  convertMinorUnits,
  formatMoney,
  toMinorUnits,
} from '../../../core/utils/money';
import { maxDecimals } from '../../../core/validators/transaction.validators';

/** Amount used in the "100,000 TND deviennent …" preview, in major units. */
const EXAMPLE_AMOUNT = 100;
const RATE_DECIMALS = 6;

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const rateFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });

/**
 * "Changer de devise": converts every stored amount at a fixed rate entered by the
 * user (no live exchange rate). Closes with the number of amounts converted.
 */
@Component({
  selector: 'app-currency-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  templateUrl: './currency-dialog.html',
  styles: `
    .current {
      margin: 0 0 16px;
      font: var(--mat-sys-body-medium);
    }

    .row {
      display: grid;
      grid-template-columns: 1fr 1.4fr;
      gap: 12px;

      @media (max-width: 480px) {
        grid-template-columns: 1fr;
        gap: 0;
      }
    }

    .note {
      display: flex;
      gap: 8px;
      margin: 8px 0 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);

      mat-icon {
        flex: none;
        font-size: 20px;
        width: 20px;
        height: 20px;
      }

      strong {
        color: var(--mat-sys-on-surface);
      }
    }

    .progress {
      margin-top: 16px;

      p {
        margin: 4px 0 0;
        font: var(--mat-sys-body-small);
        color: var(--mat-sys-on-surface-variant);
      }
    }

    .form-error {
      margin: 16px 0 0;
    }
  `,
})
export class CurrencyDialog {
  private readonly profile = inject(ProfileService);
  private readonly dialogRef = inject<MatDialogRef<CurrencyDialog, number>>(MatDialogRef);

  protected readonly names = CURRENCY_NAMES;
  protected readonly from = this.profile.currency();
  protected readonly choices = SUPPORTED_CURRENCIES.filter((c) => c !== this.from);

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    to: this.fb.control<CurrencyCode>(this.choices[0], Validators.required),
    rate: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(MIN_RATE),
      Validators.max(MAX_RATE),
      maxDecimals(() => RATE_DECIMALS),
    ]),
  });
  protected readonly limits = { min: MIN_RATE, max: MAX_RATE, decimals: RATE_DECIMALS };

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly to = computed(() => this.value().to ?? this.choices[0]);
  /** Amounts are rounded to the minor unit of the new currency. */
  protected readonly unit = computed(() => (CURRENCY_DECIMALS[this.to()] === 3 ? 'millime' : 'centime'));

  /** Preview of the conversion, null while the rate is not valid. */
  protected readonly preview = computed(() => {
    this.value();
    if (this.form.controls.rate.invalid) return null;
    const rate = Number(this.form.controls.rate.value);
    const to = this.to();
    const example = toMinorUnits(EXAMPLE_AMOUNT, this.from);
    return {
      before: formatMoney(example, this.from),
      after: formatMoney(convertMinorUnits(example, this.from, to, rate), to),
      inverse: rateFormat.format(1 / rate),
    };
  });

  protected readonly counts = signal<AmountCounts | null>(null);
  protected readonly countError = signal(false);
  protected readonly total = computed(() => {
    const c = this.counts();
    return c ? c.transactions + c.budgets + c.planned : null;
  });
  protected readonly countText = computed(() => {
    const c = this.counts();
    if (!c) return '';
    return [
      plural(c.transactions, 'transaction', 'transactions'),
      plural(c.budgets, 'budget', 'budgets'),
      plural(c.planned, 'dépense planifiée', 'dépenses planifiées'),
    ].join(', ');
  });
  /** One writeBatch holds the amounts + the profile: past that, several batches. */
  protected readonly severalBatches = computed(() => (this.total() ?? 0) >= BATCH_LIMIT);

  protected readonly saving = signal(false);
  protected readonly progress = signal<{ done: number; total: number } | null>(null);
  protected readonly error = signal('');

  constructor() {
    this.profile
      .countAmounts()
      .then((counts) => this.counts.set(counts))
      .catch((error) => {
        console.error(error);
        this.countError.set(true);
      });
  }

  protected async confirm(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { to, rate } = this.form.getRawValue();
    this.saving.set(true);
    this.dialogRef.disableClose = true;
    this.error.set('');
    try {
      const converted = await this.profile.changeCurrency(to, Number(rate), (done, total) =>
        this.progress.set({ done, total }),
      );
      this.dialogRef.close(converted);
    } catch (error) {
      this.error.set(this.errorMessage(error, to));
    } finally {
      this.saving.set(false);
      this.progress.set(null);
      this.dialogRef.disableClose = false;
    }
  }

  private errorMessage(error: unknown, to: CurrencyCode): string {
    if (error instanceof CurrencyChangeError) {
      if (error.reason === 'too-large') {
        return 'Avec ce taux, un montant dépasserait la limite autorisée. Rien n’a été modifié.';
      }
      return (
        `Conversion interrompue : ${error.done} montants sur ${error.total} sont déjà en ${to}, ` +
        `les autres sont restés en ${this.from} et la devise du profil n’a pas changé.`
      );
    }
    console.error(error);
    return 'La conversion a échoué. Rien n’a été modifié, veuillez réessayer.';
  }
}
