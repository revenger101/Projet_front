import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AlertService } from '../../../core/services/alert.service';
import { CategoryService } from '../../../core/services/category.service';
import { ProfileService } from '../../../core/services/profile.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { Transaction } from '../../../core/models';
import { CURRENCY_DECIMALS, MAX_AMOUNT, fromMinorUnits, toMinorUnits } from '../../../core/utils/money';
import { startOfDay } from '../../../core/utils/dates';
import { MAX_TAGS, normalizeTag } from '../../../core/utils/tags';
import {
  categoryExists,
  maxDecimals,
  maxItems,
} from '../../../core/validators/transaction.validators';

export interface TransactionDialogData {
  /** Transaction to edit; absent = new expense. */
  transaction?: Transaction;
}

/** Add / edit an expense (typed reactive form). Closes with `true` once saved. */
@Component({
  selector: 'app-transaction-dialog',
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatChipsModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './transaction-dialog.html',
  styleUrl: './transaction-dialog.scss',
})
export class TransactionDialog {
  private readonly service = inject(TransactionService);
  private readonly alerts = inject(AlertService);
  protected readonly categories = inject(CategoryService);
  private readonly dialogRef = inject<MatDialogRef<TransactionDialog, boolean>>(MatDialogRef);
  protected readonly editing = inject<TransactionDialogData>(MAT_DIALOG_DATA).transaction;

  protected readonly currency = inject(ProfileService).currency;
  private readonly decimals = computed(() => CURRENCY_DECIMALS[this.currency()]);
  /** Input step: 0.001 for TND, 0.01 for EUR / USD. */
  protected readonly step = computed(() => 1 / 10 ** this.decimals());

  protected readonly maxTags = MAX_TAGS;
  protected readonly maxAmount = MAX_AMOUNT;
  protected readonly separatorKeys = [ENTER, COMMA] as const;
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    amount: this.fb.control<number | null>(
      this.editing ? fromMinorUnits(this.editing.amount, this.currency()) : null,
      [
        Validators.required,
        Validators.min(0.001),
        Validators.max(MAX_AMOUNT),
        maxDecimals(() => this.decimals()),
      ],
    ),
    date: this.fb.control<Date | null>(
      this.editing ? this.editing.date.toDate() : startOfDay(new Date()),
      Validators.required,
    ),
    categoryId: [
      this.editing?.categoryId ?? '',
      [Validators.required, categoryExists(this.categories.byId)],
    ],
    description: [this.editing?.description ?? '', Validators.maxLength(200)],
    tags: this.fb.control<string[]>(this.editing?.tags ?? [], maxItems(MAX_TAGS)),
  });

  // ---------- Tags (chips + autocomplete) ----------
  private readonly tagInput = viewChild.required<ElementRef<HTMLInputElement>>('tagInput');
  protected readonly tagText = signal('');
  protected readonly tags = toSignal(this.form.controls.tags.valueChanges, {
    initialValue: this.form.controls.tags.value,
  });

  /** Known tags matching the typed text, minus those already selected. */
  protected readonly tagSuggestions = computed(() => {
    const term = normalizeTag(this.tagText());
    const selected = new Set(this.tags());
    return this.service
      .knownTags()
      .map((t) => t.tag)
      .filter((tag) => !selected.has(tag) && tag.includes(term))
      .slice(0, 8);
  });

  constructor() {
    // The category list arrives asynchronously: re-run categoryExists when it changes.
    effect(() => {
      this.categories.byId();
      this.form.controls.categoryId.updateValueAndValidity();
    });

    // Tapping the selected category chip would unselect it: keep the last choice instead.
    let lastCategory = this.form.controls.categoryId.value;
    this.form.controls.categoryId.valueChanges.pipe(takeUntilDestroyed()).subscribe((id) => {
      if (id) lastCategory = id;
      // After the listbox has finished its own update, or it would undo this one.
      else if (lastCategory) queueMicrotask(() => this.form.controls.categoryId.setValue(lastCategory));
    });
  }

  protected addTag(event: MatChipInputEvent): void {
    this.pushTag(event.value);
    event.chipInput.clear();
  }

  protected selectTag(event: MatAutocompleteSelectedEvent): void {
    this.pushTag(event.option.value);
    this.tagInput().nativeElement.value = '';
  }

  protected removeTag(tag: string): void {
    const control = this.form.controls.tags;
    control.setValue(control.value.filter((t) => t !== tag));
    control.markAsDirty();
  }

  private pushTag(raw: string): void {
    const tag = normalizeTag(raw ?? '');
    const control = this.form.controls.tags;
    if (tag && !control.value.includes(tag) && control.value.length < MAX_TAGS) {
      control.setValue([...control.value, tag]);
      control.markAsDirty();
    }
    this.tagText.set('');
  }

  // ---------- Save ----------
  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const input = {
      // 12.5 TND -> 12500 millimes (integer, avoids rounding errors)
      amount: toMinorUnits(value.amount!, this.currency()),
      date: value.date!,
      categoryId: value.categoryId,
      description: value.description.trim(),
      tags: value.tags,
    };
    try {
      if (this.editing) {
        await this.service.update(this.editing.id, input);
      } else {
        const id = await this.service.create(input);
        // Not awaited: the dialog closes right away, the alert arrives in the notification centre.
        this.alerts.checkUnusual({ id, ...input }).catch((e) => console.error('Unusual check failed', e));
      }
      this.dialogRef.close(true);
    } catch (error) {
      console.error(error);
      this.error.set("L'enregistrement a échoué. Veuillez réessayer.");
    } finally {
      this.saving.set(false);
    }
  }
}
