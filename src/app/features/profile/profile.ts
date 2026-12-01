import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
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
import { THEME_LABELS, ThemeMode, ThemeService } from '../../core/theme/theme.service';
import { ALERT_ICONS, ALERT_LABELS } from '../../core/utils/alerts';
import { CURRENCY_NAMES, formatMoney, toMinorUnits } from '../../core/utils/money';
import { initialsOf } from '../../core/utils/text';
import { maxDecimals } from '../../core/validators/transaction.validators';
import { injectResponsiveDialog } from '../../shared/dialog/responsive-dialog';
import { CurrencyDialog } from './currency-dialog/currency-dialog';

interface AlertOption {
  type: AlertType;
  description: string;
}

/** Amounts of the worked examples under the two settings, in major units. */
const EXAMPLE_BUDGET = 500;
const EXAMPLE_AVERAGE = 40;

/**
 * Profile and alert settings (spec 3.10: "seuil de budget, activation par type d'alerte",
 * N of the unusual expense rule), plus the theme of this device.
 */
@Component({
  selector: 'app-profile',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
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
  protected readonly theme = inject(ThemeService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly dialogSize = injectResponsiveDialog();
  protected readonly currencyNames = CURRENCY_NAMES;
  protected readonly saving = signal(false);
  protected readonly labels = ALERT_LABELS;
  protected readonly icons = ALERT_ICONS;

  protected readonly themes: { mode: ThemeMode; icon: string; label: string }[] = [
    { mode: 'system', icon: 'brightness_auto', label: THEME_LABELS.system },
    { mode: 'light', icon: 'light_mode', label: THEME_LABELS.light },
    { mode: 'dark', icon: 'dark_mode', label: THEME_LABELS.dark },
  ];

  protected readonly initials = computed(() => {
    const profile = this.profileService.profile();
    return initialsOf(profile?.displayName, profile?.email);
  });

  protected readonly alertOptions: AlertOption[] = [
    { type: 'budget_threshold', description: "Un budget du mois atteint le seuil d'alerte." },
    { type: 'budget_exceeded', description: 'Un budget du mois dépasse 100 %.' },
    { type: 'unusual', description: 'Une nouvelle dépense est bien au-dessus de vos habitudes dans sa catégorie.' },
    { type: 'planned_due', description: 'Une dépense planifiée est à payer dans 3 jours ou est en retard.' },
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
  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** "Budget de 500 TND : alerte dès 400 TND" — the threshold read on an example. */
  protected readonly thresholdExample = computed(() => {
    const percent = Number(this.formValue().alertThreshold);
    if (this.form.controls.alertThreshold.invalid || !percent) return '';
    const currency = this.profileService.currency();
    const budget = toMinorUnits(EXAMPLE_BUDGET, currency);
    return (
      `Pour un budget de ${formatMoney(budget, currency)}, alerte dès ` +
      `${formatMoney(Math.round((budget * percent) / 100), currency)} dépensés.`
    );
  });

  protected readonly unusualExample = computed(() => {
    const factor = Number(this.formValue().unusualFactor);
    if (this.form.controls.unusualFactor.invalid || !factor) return '';
    const currency = this.profileService.currency();
    const average = toMinorUnits(EXAMPLE_AVERAGE, currency);
    return (
      `Si vous dépensez en moyenne ${formatMoney(average, currency)} par achat dans une catégorie, ` +
      `alerte au-delà de ${formatMoney(Math.round(average * factor), currency)}.`
    );
  });

  protected readonly enabled = computed(() => ({
    ...DEFAULT_PROFILE_SETTINGS.alertsEnabled,
    ...this.formValue().alertsEnabled,
  }));
  protected readonly enabledCount = computed(() => Object.values(this.enabled()).filter(Boolean).length);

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
      .open<CurrencyDialog, void, number>(CurrencyDialog, { autoFocus: 'first-tabbable', ...this.dialogSize('560px') })
      .afterClosed()
      .subscribe((converted) => {
        if (converted === undefined) return;
        const currency = this.profileService.currency();
        const s = converted > 1 ? 's' : '';
        this.snackBar.open(`Devise changée en ${currency} : ${converted} montant${s} converti${s}.`, 'OK', {
          duration: 5000,
        });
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
      this.snackBar.open('Réglages des alertes enregistrés.', 'OK', { duration: 3000 });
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
