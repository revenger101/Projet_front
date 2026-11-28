import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { CategoryService, CategoryUsage } from '../../../core/services/category.service';
import { Category } from '../../../core/models';

export interface CategoryDeleteDialogData {
  category: Category;
}

/**
 * Deletion confirmation (spec 3.8). If the category is used, the user must choose
 * where its transactions and planned expenses go before it can be deleted.
 * Closes with `true` once deleted.
 */
@Component({
  selector: 'app-category-delete-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Supprimer « {{ category.name }} » ?</h2>

    <mat-dialog-content>
      @if (loading()) {
        <p>Vérification de l'utilisation de la catégorie…</p>
        <mat-progress-bar mode="indeterminate" />
      } @else if (others().length === 0) {
        <p>Impossible de supprimer votre dernière catégorie.</p>
      } @else if (usage(); as u) {
        @if (needsTarget()) {
          <p>
            Cette catégorie est utilisée par
            <strong>{{ u.transactions }} transaction(s)</strong> et
            <strong>{{ u.planned }} dépense(s) planifiée(s)</strong>.
            Choisissez la catégorie vers laquelle les déplacer :
          </p>
          <mat-form-field class="full-width">
            <mat-label>Nouvelle catégorie</mat-label>
            <mat-select [formControl]="target">
              @for (c of others(); track c.id) {
                <mat-option [value]="c.id">
                  <mat-icon [style.color]="c.color">{{ c.icon }}</mat-icon>
                  {{ c.name }}
                </mat-option>
              }
            </mat-select>
            @if (target.hasError('required')) {
              <mat-error>Choisissez une catégorie.</mat-error>
            }
          </mat-form-field>
        } @else {
          <p>Cette catégorie n'est utilisée par aucune transaction.</p>
        }
        @if (u.budgets > 0) {
          <p>Ses <strong>{{ u.budgets }} budget(s)</strong> seront également supprimés.</p>
        }
        <p>Cette action est irréversible.</p>
      }

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Annuler</button>
      <button
        mat-flat-button
        type="button"
        class="danger"
        [disabled]="loading() || deleting() || !usage() || others().length === 0"
        (click)="confirm()"
      >
        {{ deleting() ? 'Suppression…' : 'Supprimer' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .danger {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
})
export class CategoryDeleteDialog {
  private readonly service = inject(CategoryService);
  private readonly dialogRef = inject<MatDialogRef<CategoryDeleteDialog, boolean>>(MatDialogRef);
  protected readonly category = inject<CategoryDeleteDialogData>(MAT_DIALOG_DATA).category;

  protected readonly usage = signal<CategoryUsage | null>(null);
  protected readonly loading = signal(true);
  protected readonly deleting = signal(false);
  protected readonly error = signal('');

  protected readonly others = computed(() =>
    this.service.categories().filter((c) => c.id !== this.category.id),
  );
  protected readonly needsTarget = computed(() => {
    const u = this.usage();
    return !!u && u.transactions + u.planned > 0;
  });

  /** Pre-selects "Autres" when it exists. */
  protected readonly target = new FormControl(
    this.category.id !== 'other' && this.service.byId().has('other') ? 'other' : '',
    { nonNullable: true, validators: Validators.required },
  );

  constructor() {
    this.service
      .usage(this.category.id)
      .then((usage) => this.usage.set(usage))
      .catch((error) => {
        console.error(error);
        this.error.set("Impossible de vérifier l'utilisation de la catégorie.");
      })
      .finally(() => this.loading.set(false));
  }

  protected async confirm(): Promise<void> {
    if (this.needsTarget() && this.target.invalid) {
      this.target.markAsTouched();
      return;
    }
    this.deleting.set(true);
    this.error.set('');
    try {
      await this.service.remove(this.category.id, this.needsTarget() ? this.target.value : null);
      this.dialogRef.close(true);
    } catch (error) {
      console.error(error);
      this.error.set('La suppression a échoué. Veuillez réessayer.');
    } finally {
      this.deleting.set(false);
    }
  }
}
