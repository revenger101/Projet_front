import { Component, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CategoryService } from '../../core/services/category.service';
import { TransactionService } from '../../core/services/transaction.service';
import { Category } from '../../core/models';
import { CategoryDialog, CategoryDialogData } from './category-dialog/category-dialog';
import {
  CategoryDeleteDialog,
  CategoryDeleteDialogData,
} from './category-delete-dialog/category-delete-dialog';

/** Categories page (spec 3.8): list, create, edit, delete with reassignment. */
@Component({
  selector: 'app-categories',
  imports: [
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './categories.html',
  styleUrl: './categories.scss',
})
export class Categories {
  protected readonly service = inject(CategoryService);
  protected readonly transactions = inject(TransactionService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected openCreate(): void {
    this.dialog
      .open<CategoryDialog, CategoryDialogData, boolean>(CategoryDialog, {
        data: {},
        width: '520px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((saved) => saved && this.notify('Catégorie créée.'));
  }

  protected openEdit(category: Category): void {
    this.dialog
      .open<CategoryDialog, CategoryDialogData, boolean>(CategoryDialog, {
        data: { category },
        width: '520px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((saved) => saved && this.notify('Catégorie modifiée.'));
  }

  protected openDelete(category: Category): void {
    this.dialog
      .open<CategoryDeleteDialog, CategoryDeleteDialogData, boolean>(CategoryDeleteDialog, {
        data: { category },
        width: '480px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((deleted) => deleted && this.notify('Catégorie supprimée.'));
  }

  private notify(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 3000 });
  }
}
