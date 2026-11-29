import { Component, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DEFAULT_PROFILE_SETTINGS } from '../../core/data/default-categories';
import { AlertType, UserProfile } from '../../core/models';
import { ProfileService } from '../../core/services/profile.service';
import { ALERT_LABELS } from '../../core/utils/alerts';
import { CURRENCY_NAMES } from '../../core/utils/money';
import { maxDecimals } from '../../core/validators/transaction.validators';
import { CurrencyDialog } from './currency-dialog/currency-dialog';

interface AlertOption {
  type: AlertType;
  description: string;
}

/**
 * Profile and alert settings (spec 3.10: "seuil de budget, activation par type d'alerte",
 * N of the unusual expense rule).
 */
@Component({
  selector: 'app-profile',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  protected readonly profileService = inject(ProfileService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  protected readonly currencyNames = CURRENCY_NAMES;
  protected readonly saving = signal(false);
  protected readonly labels = ALERT_LABELS;

  protected readonly alertOptions: AlertOption[] = [
    { type: 'budget_threshold', description: 'Un budget du mois atteint le seuil ci-dessous.' },
    { type: 'budget_exceeded', description: 'Un budget du mois dépasse 100 %.' },
    {
      type: 'unusual',
      description: 'Une nouvelle dépense dépasse N fois votre moyenne de la catégorie sur 3 mois.',
    },
    { type: 'planned_due', description: 'Une dépense planifiée arrive à échéance dans 3 jours ou est en retard.' },
  ];

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    alertThreshold: this.fb.control<number | null>(DEFAULT_PROFILE_SETTINGS.alertThreshold, [
      Validators.required,
      Validators.min(1),
      Validators.max(100),
      Validators.pattern(/^\d+$/),
    ]),
    unusualFactor: this.fb.control<number | null>(DEFAULT_PROFILE_SETTINGS.unusualFactor, [
      Validators.required,
      Validators.min(1),
      Validators.max(20),
      maxDecimals(() => 1),
    ]),
    alertsEnabled: this.fb.group({
      budget_threshold: true,
      budget_exceeded: true,
      unusual: true,
      planned_due: true,
    }),
  });

  protected readonly nameForm = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(60), Validators.pattern(/\S/)]],
  });
  protected readonly savingName = signal(false);

  constructor() {
    // Fill the forms when the profile arrives (and when it changes elsewhere),
    // unless the user is editing them.
    effect(() => {
      const profile = this.profileService.profile();
      if (!profile) return;
      untracked(() => {
        if (!this.form.dirty) this.fill(profile);
        if (!this.nameForm.dirty) this.nameForm.reset({ displayName: profile.displayName });
      });
    });
  }

  protected async saveName(): Promise<void> {
    if (this.nameForm.invalid) {
      this.nameForm.markAllAsTouched();
      return;
    }
    const displayName = this.nameForm.getRawValue().displayName.trim();
    this.savingName.set(true);
    try {
      await this.profileService.updateDisplayName(displayName);
      this.nameForm.reset({ displayName });
      this.snackBar.open('Nom enregistré.', 'OK', { duration: 3000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open("L'enregistrement a échoué. Veuillez réessayer.", 'OK', { duration: 5000 });
    } finally {
      this.savingName.set(false);
    }
  }

  protected cancelName(): void {
    this.nameForm.reset({ displayName: this.profileService.profile()?.displayName ?? '' });
  }

  protected changeCurrency(): void {
    this.dialog
      .open<CurrencyDialog, void, number>(CurrencyDialog, { width: '560px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((converted) => {
        if (converted === undefined) return;
        const currency = this.profileService.currency();
        this.snackBar.open(
          `Devise changée en ${currency} : ${converted} montant${converted > 1 ? 's' : ''} converti${converted > 1 ? 's' : ''}.`,
          'OK',
          { duration: 5000 },
        );
      });
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const value = this.form.getRawValue();
    try {
      await this.profileService.updateAlertSettings({
        alertThreshold: Number(value.alertThreshold),
        unusualFactor: Number(value.unusualFactor),
        alertsEnabled: value.alertsEnabled,
      });
      this.form.markAsPristine();
      this.snackBar.open('Paramètres des alertes enregistrés.', 'OK', { duration: 3000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open("L'enregistrement a échoué. Veuillez réessayer.", 'OK', { duration: 5000 });
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    const profile = this.profileService.profile();
    if (profile) this.fill(profile);
  }

  /** reset() also marks the form pristine. */
  private fill(profile: UserProfile): void {
    this.form.reset({
      alertThreshold: profile.alertThreshold,
      unusualFactor: profile.unusualFactor,
      alertsEnabled: { ...DEFAULT_PROFILE_SETTINGS.alertsEnabled, ...profile.alertsEnabled },
    });
  }
}
