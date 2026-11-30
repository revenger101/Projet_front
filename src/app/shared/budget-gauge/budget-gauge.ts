import { Component, computed, input } from '@angular/core';
import { BudgetStatus } from '../../core/utils/stats';

/**
 * Budget gauge: the fill is the budget used (status color), the mark is the
 * share of the month gone by. A fill ahead of the mark = spending faster than
 * the month. Without `elapsed` (past or future month) there is no mark.
 *
 * Look set by CSS variables on the host: --gauge-height, --gauge-track,
 * --gauge-mark, --gauge-ring (the mark's outline, = the background behind).
 */
@Component({
  selector: 'app-budget-gauge',
  template: `
    <span class="meter-fill fill" [class]="'status-' + status()" [style.width.%]="fill() * 100"></span>
    @if (elapsed() !== null) {
      <span class="mark" [style.left.%]="elapsed()! * 100"></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      height: var(--gauge-height, 8px);
      border-radius: 999px;
      background: var(--gauge-track, var(--mat-sys-surface-container-highest));
    }

    .fill {
      position: absolute;
      inset: 0 auto 0 0;
      border-radius: inherit;
    }

    .mark {
      position: absolute;
      top: -4px;
      bottom: -4px;
      width: 3px;
      margin-left: -1.5px;
      border-radius: 2px;
      background: var(--gauge-mark, var(--app-ink));
      box-shadow: 0 0 0 2px var(--gauge-ring, var(--app-card));
    }
  `,
  host: {
    role: 'progressbar',
    'aria-valuemin': '0',
    '[attr.aria-valuemax]': 'percent() > 100 ? percent() : 100',
    '[attr.aria-valuenow]': 'percent()',
    '[attr.aria-valuetext]': 'valueText()',
    '[attr.aria-label]': 'label()',
  },
})
export class BudgetGauge {
  /** spent / limit (1 = 100 %). */
  readonly ratio = input.required<number>();
  readonly status = input.required<BudgetStatus>();
  /** Share of the month gone by (0–1), or null for no mark. */
  readonly elapsed = input<number | null>(null);
  readonly label = input('Budget consommé');

  protected readonly fill = computed(() => Math.min(Math.max(this.ratio(), 0), 1));
  protected readonly percent = computed(() => Math.round(this.ratio() * 100));
  protected readonly valueText = computed(() => {
    const elapsed = this.elapsed();
    const used = `${this.percent()} % du budget`;
    return elapsed === null ? used : `${used}, ${Math.round(elapsed * 100)} % du mois écoulé`;
  });
}
