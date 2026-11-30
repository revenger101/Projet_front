import { Component, computed, input } from '@angular/core';
import {
  BarController,
  BarElement,
  CategoryScale,
  ChartConfiguration,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { CurrencyCode } from '../../../core/models';
import { formatMoney, fromMinorUnits } from '../../../core/utils/money';
import { compactNumber, injectChartTheme, tooltipStyle } from '../../../shared/charts/chart-theme';

export interface ChartItem {
  label: string;
  /** Amount in minor units. */
  value: number;
  color: string;
}

/**
 * Breakdown by category: ranked horizontal bars, one per category, in the
 * category's own color. The names are on the axis, so the color is never
 * the only way to tell the categories apart.
 */
@Component({
  selector: 'app-category-bar-chart',
  imports: [BaseChartDirective],
  // Only the Chart.js parts we use are registered (smaller bundle).
  providers: [
    provideCharts({
      registerables: [BarController, BarElement, CategoryScale, LinearScale, Tooltip],
    }),
  ],
  template: `
    <div class="chart" [style.height.px]="height()">
      <canvas
        baseChart
        type="bar"
        [data]="data()"
        [options]="options()"
        role="img"
        [attr.aria-label]="ariaLabel()"
      ></canvas>
    </div>
  `,
  styles: `
    .chart {
      position: relative;
      width: 100%;
    }
  `,
})
export class CategoryBarChart {
  readonly items = input.required<ChartItem[]>();
  readonly currency = input.required<CurrencyCode>();
  private readonly theme = injectChartTheme();

  /** 36px per bar + room for the axis. */
  protected readonly height = computed(() => 40 + this.items().length * 36);

  protected readonly data = computed<ChartConfiguration<'bar'>['data']>(() => {
    const items = this.items();
    return {
      labels: items.map((i) => i.label),
      datasets: [
        {
          data: items.map((i) => fromMinorUnits(i.value, this.currency())),
          backgroundColor: items.map((i) => i.color),
          borderRadius: 4,
          borderSkipped: 'start', // square at the baseline, rounded at the end
          maxBarThickness: 24,
        },
      ],
    };
  });

  protected readonly options = computed<ChartConfiguration<'bar'>['options']>(() => {
    const theme = this.theme();
    const items = this.items();
    const currency = this.currency();
    return {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 300 },
      // Hovering anywhere on a row shows its tooltip (bigger target than the bar).
      interaction: { mode: 'index', axis: 'y', intersect: false },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: theme.grid },
          border: { display: false },
          ticks: { color: theme.text, callback: (value) => compactNumber(Number(value)) },
        },
        y: {
          grid: { display: false },
          border: { color: theme.grid },
          ticks: { color: theme.text },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle(theme),
          callbacks: { label: (ctx) => ' ' + formatMoney(items[ctx.dataIndex].value, currency) },
        },
      },
    };
  });

  protected readonly ariaLabel = computed(
    () =>
      'Répartition par catégorie : ' +
      this.items()
        .map((i) => `${i.label} ${formatMoney(i.value, this.currency())}`)
        .join(', '),
  );
}
