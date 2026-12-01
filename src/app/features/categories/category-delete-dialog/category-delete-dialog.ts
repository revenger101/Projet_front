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
    <h2 mat-dialog-title>Supprimer la catégorie ?</h2>

    <mat-dialog-content>
      <div class="subject">
        <span class="category-avatar" [style.background-color]="category.color">
          <mat-icon>{{ category.icon }}</mat-icon>
        </span>
        <strong>{{ category.name }}</strong>
      </div>

      @if (loading()) {
        <p class="muted">Recherche des dépenses de cette catégorie…</p>
        <mat-progress-bar mode="indeterminate" />
      } @else if (others().length === 0) {
        <p>C'est votre dernière catégorie : créez-en une autre avant de la supprimer.</p>
      } @else if (usage(); as u) {
        @if (needsTarget()) {
          <p>{{ usageText() }} Où les déplacer ?</p>
          <mat-form-field appearance="outline" class="full-width">
            <mat-label>Déplacer vers</mat-label>
            <mat-select [formControl]="target">
              @for (c of others(); track c.id) {
                <mat-option [value]="c.id">
                  <span class="option">
                    <span class="dot" [style.background-color]="c.color"></span>
                    {{ c.name }}
                  </span>
                </mat-option>
              }
            </mat-select>
            @if (target.hasError('required')) {
              <mat-error>Choisissez une catégorie.</mat-error>
            }
          </mat-form-field>
        } @else {
          <p>Aucune dépense n'utilise cette catégorie.</p>
        }
        @if (u.budgets > 0) {
          <p>
            <mat-icon class="inline-icon" aria-hidden="true">savings</mat-icon>
            {{ u.budgets > 1 ? 'Ses ' + u.budgets + ' budgets mensuels seront supprimés.' : 'Son budget mensuel sera supprimé.' }}
          </p>
        }
        <p class="muted">La catégorie elle-même ne pourra pas être récupérée.</p>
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
        class="danger-button"
        [disabled]="loading() || deleting() || !usage() || others().length === 0"
        (click)="confirm()"
      >
        {{ deleting() ? 'Suppression…' : needsTarget() ? 'Déplacer et supprimer' : 'Supprimer' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .subject {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 4px 0 16px;
      font: var(--mat-sys-title-medium);
    }

    .muted {
      color: var(--app-muted);
    }

    .option {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }

    .dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
    }

    .inline-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      vertical-align: -3px;
      margin-right: 4px;
      color: var(--app-muted);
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

  /** "Elle classe 12 dépenses et 2 dépenses planifiées." */
  protected readonly usageText = computed(() => {
    const u = this.usage();
    if (!u) return '';
    const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
    const parts = [
      u.transactions ? plural(u.transactions, 'dépense', 'dépenses') : '',
      u.planned ? plural(u.planned, 'dépense planifiée', 'dépenses planifiées') : '',
    ].filter(Boolean);
    return `Elle classe ${parts.join(' et ')}.`;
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
