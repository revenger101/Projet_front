import { Component, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { StepperSelectionEvent } from '@angular/cdk/stepper';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatStep, MatStepper, MatStepperModule } from '@angular/material/stepper';
import { parse } from 'papaparse';
import {
  ColumnMapping,
  DATE_FORMAT_LABELS,
  DateFormat,
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  ImportField,
  ImportOptions,
  MAX_IMPORT_FILE_SIZE,
  MAX_IMPORT_ROWS,
  duplicateKey,
  guessMapping,
  mappingErrors,
  validateRows,
} from '../../core/import/csv-import';
import { MoneyPipe } from '../../core/pipes/money.pipe';
import { CategoryService } from '../../core/services/category.service';
import { ProfileService } from '../../core/services/profile.service';
import { TransactionService } from '../../core/services/transaction.service';
import { CsvCell, downloadCsv, toCsv } from '../../core/utils/csv';
import { addDays } from '../../core/utils/dates';

/** Step names in the stepper header (hidden on phones, where they do not fit). */
const STEP_LABELS = ['Fichier', 'Colonnes', 'Vérification', 'Terminé'];

/** What each column may contain (step 1, "Format attendu"). */
const FIELD_HINTS: Record<ImportField, string> = {
  date: '28/11/2026 ou 2026-11-28',
  amount: '85,450 ou 85.45 (positif)',
  category: "Nom d'une de vos catégories",
  description: 'Texte libre',
  tags: 'Séparés par des virgules',
};

/** Lines shown in the previews and in the error report on screen. */
const PREVIEW_ROWS = 5;
const VALID_PREVIEW_ROWS = 10;
const ERRORS_SHOWN = 100;

/**
 * CSV import (spec 3.7), in four steps:
 * 1. file (PapaParse, separator and encoding detected) and preview;
 * 2. column mapping (guessed from the headers);
 * 3. line-by-line validation, error report and duplicate detection;
 * 4. writing with writeBatch, split into batches of 500.
 */
@Component({
  selector: 'app-import',
  imports: [
    DatePipe,
    DecimalPipe,
    MoneyPipe,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    MatStepperModule,
  ],
  templateUrl: './import.html',
  styleUrl: './import.scss',
})
export class Import {
  private readonly transactionService = inject(TransactionService);
  protected readonly categoryService = inject(CategoryService);
  protected readonly currency = inject(ProfileService).currency;
  private readonly stepper = viewChild.required(MatStepper);
  private readonly checkStep = viewChild.required<MatStep>('checkStep');

  protected readonly fields = IMPORT_FIELDS;
  protected readonly fieldLabels = IMPORT_FIELD_LABELS;
  protected readonly requiredFields = new Set<ImportField>(['date', 'amount']);
  protected readonly dateFormats = Object.keys(DATE_FORMAT_LABELS) as DateFormat[];
  protected readonly dateFormatLabels = DATE_FORMAT_LABELS;
  protected readonly maxRows = MAX_IMPORT_ROWS;
  protected readonly maxSizeMb = MAX_IMPORT_FILE_SIZE / 1024 / 1024;
  protected readonly fieldHints = FIELD_HINTS;

  /** Phones: numbered circles only, each step names itself in its heading. */
  protected readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected stepLabel(index: number): string {
    return this.compact() ? '' : STEP_LABELS[index];
  }

  // ---------- Step 1: file ----------
  protected readonly fileName = signal('');
  protected readonly fileError = signal('');
  protected readonly fileInfo = signal<{ delimiter: string; encoding: string } | null>(null);
  protected readonly dragging = signal(false);
  private readonly rawRows = signal<string[][]>([]);
  protected readonly hasHeader = signal(true);

  private readonly columnCount = computed(() =>
    this.rawRows().reduce((max, row) => Math.max(max, row.length), 0),
  );
  /** Column names: the header row, or "Colonne 1", "Colonne 2"... */
  protected readonly headers = computed(() => {
    const first = this.hasHeader() ? (this.rawRows()[0] ?? []) : [];
    return Array.from(
      { length: this.columnCount() },
      (_, i) => first[i]?.trim() || `Colonne ${i + 1}`,
    );
  });
  protected readonly dataRows = computed(() =>
    this.hasHeader() ? this.rawRows().slice(1) : this.rawRows(),
  );
  /** File line number of the first data row. */
  protected readonly firstLine = computed(() => (this.hasHeader() ? 2 : 1));
  protected readonly preview = computed(() => this.dataRows().slice(0, PREVIEW_ROWS));
  protected readonly fileReady = computed(() => !this.fileError() && this.dataRows().length > 0);

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) void this.readFile(file);
  }

  protected onFileInput(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (file) void this.readFile(file);
  }

  private async readFile(file: File): Promise<void> {
    this.resetFile();
    this.fileName.set(file.name);
    if (!/\.(csv|txt)$/i.test(file.name)) {
      this.fileError.set('Choisissez un fichier .csv.');
      return;
    }
    if (file.size > MAX_IMPORT_FILE_SIZE) {
      this.fileError.set(`Fichier trop volumineux (${this.maxSizeMb} Mo maximum).`);
      return;
    }

    // UTF-8 first; Excel's "CSV (point-virgule)" is often saved in Windows-1252.
    const buffer = await file.arrayBuffer();
    let text: string;
    let encoding = 'UTF-8';
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder('windows-1252').decode(buffer);
      encoding = 'Windows-1252';
    }

    const result = parse<string[]>(text, {
      skipEmptyLines: 'greedy',
      delimitersToGuess: [';', ',', '\t', '|'],
    });
    const rows = result.data;
    if (rows.length === 0) {
      this.fileError.set('Le fichier est vide.');
      return;
    }
    if (rows.length > MAX_IMPORT_ROWS + 1) {
      this.fileError.set(
        `Trop de lignes (${rows.length}) : ${MAX_IMPORT_ROWS} maximum par import. Découpez le fichier.`,
      );
      return;
    }
    this.rawRows.set(rows);
    this.fileInfo.set({ delimiter: result.meta.delimiter, encoding });
  }

  private resetFile(): void {
    this.fileName.set('');
    this.fileError.set('');
    this.fileInfo.set(null);
    this.rawRows.set([]);
    this.existingKeys.set(null);
    this.imported.set(null);
    this.importError.set('');
  }

  protected delimiterLabel(delimiter: string): string {
    return { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation', '|': 'barre verticale' }[delimiter] ?? delimiter;
  }

  /** Example file with the expected columns. */
  protected downloadTemplate(): void {
    downloadCsv(
      'modele-import-depenses.csv',
      toCsv([
        ['Date', 'Description', 'Catégorie', 'Tags', 'Montant'],
        ['28/11/2026', 'Courses de la semaine', 'Alimentation', 'maison', '85,450'],
        ['29/11/2026', 'Taxi aéroport', 'Transport', 'voyage, travail', '25'],
      ]),
    );
  }

  // ---------- Step 2: column mapping ----------
  /** Re-guessed each time the headers change (new file, header option). */
  protected readonly mapping = linkedSignal<ColumnMapping>(() => guessMapping(this.headers()));
  protected readonly dateFormat = signal<DateFormat>('auto');
  protected readonly defaultCategoryId = signal<string | null>(null);

  protected setColumn(field: ImportField, column: number | null): void {
    this.mapping.update((m) => ({ ...m, [field]: column }));
  }

  protected readonly mappingProblems = computed(() =>
    mappingErrors(this.mapping(), this.defaultCategoryId()),
  );
  private readonly options = computed<ImportOptions>(() => ({
    currency: this.currency(),
    categories: this.categoryService.categories(),
    defaultCategoryId: this.defaultCategoryId(),
    dateFormat: this.dateFormat(),
  }));
  /** How the first lines are read with the current mapping. */
  protected readonly sample = computed(() =>
    validateRows(this.preview(), this.mapping(), this.options(), this.firstLine()),
  );

  // ---------- Step 3: validation ----------
  protected readonly result = computed(() =>
    this.mappingProblems().length
      ? { valid: [], errors: [] }
      : validateRows(this.dataRows(), this.mapping(), this.options(), this.firstLine()),
  );
  protected readonly errorsShown = computed(() => this.result().errors.slice(0, ERRORS_SHOWN));

  /** Keys of the expenses already saved over the file's dates (null = not checked yet). */
  private readonly existingKeys = signal<Set<string> | null>(null);
  protected readonly checkingDuplicates = signal(false);
  protected readonly duplicateError = signal('');
  protected readonly skipDuplicates = signal(true);

  /** Line numbers of the valid lines that look already imported. */
  protected readonly duplicates = computed(() => {
    const keys = this.existingKeys();
    if (!keys) return new Set<number>();
    return new Set(
      this.result()
        .valid.filter((r) => keys.has(duplicateKey(r.date, r.amount, r.description)))
        .map((r) => r.line),
    );
  });
  protected readonly toImport = computed(() =>
    this.skipDuplicates()
      ? this.result().valid.filter((r) => !this.duplicates().has(r.line))
      : this.result().valid,
  );
  protected readonly validPreview = computed(() => this.toImport().slice(0, VALID_PREVIEW_ROWS));
  protected readonly defaultCategoryCount = computed(
    () => this.toImport().filter((r) => r.usedDefaultCategory).length,
  );

  protected categoryName(id: string): string {
    return this.categoryService.byId().get(id)?.name ?? '—';
  }

  protected categoryColor(id: string): string | null {
    return this.categoryService.byId().get(id)?.color ?? null;
  }

  /** What the first data line holds in the column chosen for `field`. */
  protected sampleValue(field: ImportField): string {
    const column = this.mapping()[field];
    return column === null ? '' : (this.dataRows()[0]?.[column] ?? '').trim();
  }

  /** Index of the step shown (the header icons depend on it). */
  protected readonly selectedStep = signal(0);

  protected onStepChange(event: StepperSelectionEvent): void {
    this.selectedStep.set(event.selectedIndex);
    if (event.selectedIndex === 2) void this.checkDuplicates();
  }

  /** Reads the expenses already saved between the file's first and last date. */
  private async checkDuplicates(): Promise<void> {
    const valid = this.result().valid;
    this.existingKeys.set(null);
    this.duplicateError.set('');
    if (!valid.length) return;
    const times = valid.map((r) => r.date.getTime());
    const range = { from: new Date(Math.min(...times)), to: addDays(new Date(Math.max(...times)), 1) };
    this.checkingDuplicates.set(true);
    try {
      const existing = await this.transactionService.listRange(range);
      this.existingKeys.set(
        new Set(existing.map((t) => duplicateKey(t.date.toDate(), t.amount, t.description))),
      );
    } catch (error) {
      console.error(error);
      this.duplicateError.set("Les doublons n'ont pas pu être vérifiés.");
    } finally {
      this.checkingDuplicates.set(false);
    }
  }

  /** Error report as a CSV: line, errors, then the line's original columns. */
  protected downloadErrorReport(): void {
    const rows: CsvCell[][] = [
      ['Ligne', 'Erreurs', ...this.headers()],
      ...this.result().errors.map((e) => [e.line, e.messages.join(' '), ...e.raw]),
    ];
    const base = this.fileName().replace(/\.[^.]+$/, '');
    downloadCsv(`${base}_erreurs.csv`, toCsv(rows));
  }

  // ---------- Step 4: import ----------
  protected readonly importing = signal(false);
  protected readonly progress = signal({ done: 0, total: 0 });
  protected readonly imported = signal<number | null>(null);
  protected readonly importError = signal('');

  protected async runImport(): Promise<void> {
    const rows = this.toImport();
    if (!rows.length || this.importing()) return;
    this.importing.set(true);
    this.importError.set('');
    this.progress.set({ done: 0, total: rows.length });
    try {
      await this.transactionService.importMany(
        rows.map(({ amount, date, categoryId, description, tags }) => ({
          amount,
          date,
          categoryId,
          description,
          tags,
        })),
        (done, total) => this.progress.set({ done, total }),
      );
      this.imported.set(rows.length);
      // Set directly: the [completed] binding is only refreshed at the next change detection.
      this.checkStep().completed = true;
      this.stepper().next();
    } catch (error) {
      console.error(error);
      const done = this.progress().done;
      this.importError.set(
        `L'import s'est arrêté après ${done} dépense${done > 1 ? 's' : ''} enregistrée${done > 1 ? 's' : ''}. ` +
          'Relancez-le : les dépenses déjà enregistrées seront reconnues comme doublons.',
      );
      void this.checkDuplicates();
    } finally {
      this.importing.set(false);
    }
  }

  protected restart(): void {
    this.resetFile();
    this.hasHeader.set(true);
    this.dateFormat.set('auto');
    this.defaultCategoryId.set(null);
    this.skipDuplicates.set(true);
    this.stepper().reset();
    this.selectedStep.set(0);
  }
}
