import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { CategoryService } from '../../../core/services/category.service';
import { notBlank, uniqueCategoryName } from '../../../core/validators/category.validators';
import { Category } from '../../../core/models';
import { whiteContrast } from '../../../core/utils/color';
import { CATEGORY_COLORS, CATEGORY_ICON_GROUPS } from '../category-options';

export interface CategoryDialogData {
  /** Category to edit; absent = create a new one. */
  category?: Category;
}

/** Create / edit a category. Closes with `true` once saved. */
@Component({
  selector: 'app-category-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './category-dialog.html',
  styleUrl: './category-dialog.scss',
})
export class CategoryDialog {
  private readonly service = inject(CategoryService);
  private readonly dialogRef = inject<MatDialogRef<CategoryDialog, boolean>>(MatDialogRef);
  protected readonly editing = inject<CategoryDialogData>(MAT_DIALOG_DATA).category;

  protected readonly colors = CATEGORY_COLORS;
  protected readonly iconGroups = CATEGORY_ICON_GROUPS;
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      this.editing?.name ?? '',
      [
        notBlank,
        Validators.maxLength(40),
        uniqueCategoryName(this.service.categories, this.editing?.id),
      ],
    ],
    color: [
      this.editing?.color ?? CATEGORY_COLORS[0].value,
      [Validators.required, Validators.pattern(/^#[0-9a-fA-F]{6}$/)],
    ],
    icon: [this.editing?.icon ?? 'category', Validators.required],
  });

  // Live values for the preview and the pickers.
  protected readonly name = toSignal(this.form.controls.name.valueChanges, {
    initialValue: this.form.controls.name.value,
  });
  protected readonly color = toSignal(this.form.controls.color.valueChanges, {
    initialValue: this.form.controls.color.value,
  });
  protected readonly icon = toSignal(this.form.controls.icon.valueChanges, {
    initialValue: this.form.controls.icon.value,
  });
  /** A color picked with the color input, not one of the presets. */
  protected readonly customColor = computed(() => {
    const color = this.color().toLowerCase();
    return !CATEGORY_COLORS.some((c) => c.value === color);
  });
  /** The white icon would be hard to see (WCAG: 3:1 for an icon). */
  protected readonly lowContrast = computed(() => whiteContrast(this.color()) < 3);

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const input = { ...value, name: value.name.trim() };
    try {
      if (this.editing) {
        await this.service.update(this.editing.id, input);
      } else {
        await this.service.create(input);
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
