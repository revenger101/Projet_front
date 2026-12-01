import { Component, booleanAttribute, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * What a list or a page shows when there is nothing in it: what is missing,
 * why, and the action that fills it.
 *
 *   <app-empty-state icon="receipt_long" heading="Aucune dépense pour l'instant.">
 *     Explanation (optional).
 *     <button emptyAction mat-flat-button>Ajouter ma première dépense</button>
 *   </app-empty-state>
 *
 * `compact`: inside a card (no frame, icon on the left).
 */
@Component({
  selector: 'app-empty-state',
  imports: [MatIconModule],
  host: { '[class.compact]': 'compact()' },
  template: `
    <span class="icon" aria-hidden="true"><mat-icon>{{ icon() }}</mat-icon></span>
    <div class="body">
      <p class="heading">{{ heading() }}</p>
      <div class="text"><ng-content /></div>
      <div class="actions"><ng-content select="[emptyAction]" /></div>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 40px 24px;
      border: 1px dashed var(--app-line);
      border-radius: var(--app-radius-md);
      text-align: center;
    }

    .icon {
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--mat-sys-primary) 10%, transparent);
      color: var(--mat-sys-primary);

      mat-icon {
        font-size: 28px;
        width: 28px;
        height: 28px;
      }
    }

    .body {
      display: flex;
      flex-direction: column;
      align-items: inherit;
      gap: 4px;
      max-width: 460px;
    }

    .heading {
      margin: 0;
      font: var(--mat-sys-title-medium);
      color: var(--app-ink);
    }

    .text {
      font: var(--mat-sys-body-medium);
      color: var(--app-muted);

      &:empty {
        display: none;
      }
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: inherit;
      gap: 8px;
      margin-top: 12px;

      &:empty {
        display: none;
      }
    }

    :host(.compact) {
      flex-direction: row;
      align-items: flex-start;
      gap: 16px;
      padding: 8px 0;
      border: none;
      text-align: start;

      .icon {
        flex: none;
        width: 44px;
        height: 44px;

        mat-icon {
          font-size: 24px;
          width: 24px;
          height: 24px;
        }
      }

      .heading {
        font: var(--mat-sys-title-small);
      }

      .body {
        align-items: flex-start;
      }

      .actions {
        justify-content: flex-start;
        margin-top: 8px;
      }
    }
  `,
})
export class EmptyState {
  readonly icon = input.required<string>();
  readonly heading = input.required<string>();
  readonly compact = input(false, { transform: booleanAttribute });
}
