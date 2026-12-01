import { Component, computed, input } from '@angular/core';

/**
 * Grey placeholders in the shape of the content being loaded (rows of a list,
 * or tiles), so the page does not jump when it arrives. Announced once as
 * « Chargement… »; the pulse stops when reduced motion is asked for.
 */
@Component({
  selector: 'app-skeleton',
  host: { role: 'status', '[class]': 'variant()' },
  template: `
    <span class="visually-hidden">Chargement…</span>
    @for (i of items(); track i) {
      @if (variant() === 'rows') {
        <div class="row" aria-hidden="true">
          <span class="bone round"></span>
          <span class="lines">
            <span class="bone" [style.width.%]="40 + ((i * 17) % 35)"></span>
            <span class="bone short"></span>
          </span>
          <span class="bone amount"></span>
        </div>
      } @else {
        <div class="tile" aria-hidden="true">
          <span class="bone round"></span>
          <span class="bone" [style.width.%]="45 + ((i * 13) % 30)"></span>
          <span class="bone big"></span>
          <span class="bone bar"></span>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }

    :host(.rows) {
      border: 1px solid var(--app-line);
      border-radius: var(--app-radius-md);
      background: var(--app-card);
      overflow: hidden;
    }

    :host(.tiles) {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
      gap: 16px;
    }

    .row {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px;

      & + .row {
        border-top: 1px solid var(--app-line);
      }
    }

    .lines {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tile {
      display: flex;
      flex-direction: column;
      gap: 12px;
      height: 168px;
      padding: 16px;
      border: 1px solid var(--app-line);
      border-radius: var(--app-radius-md);
      background: var(--app-card);
    }

    .bone {
      display: block;
      height: 12px;
      border-radius: 6px;
      background: var(--mat-sys-surface-container-high);
      animation: pulse 1.4s ease-in-out infinite;
    }

    .round {
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 50%;
    }

    .short {
      width: 25%;
    }

    .amount {
      flex: none;
      width: 72px;
    }

    .big {
      width: 55%;
      height: 22px;
    }

    .bar {
      margin-top: auto;
      height: 8px;
    }

    @keyframes pulse {
      50% {
        opacity: 0.45;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .bone {
        animation: none;
      }
    }
  `,
})
export class Skeleton {
  readonly variant = input<'rows' | 'tiles'>('rows');
  readonly count = input(4);
  protected readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i));
}
