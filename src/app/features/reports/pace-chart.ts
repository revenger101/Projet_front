import { Component, computed, input, viewChild } from '@angular/core';
import { formatDate } from '@angular/common';
import {
  CategoryScale,
  Chart,
  ChartConfiguration,
  LineController,
  LineElement,
  LinearScale,
  Plugin,
  PointElement,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { CurrencyCode } from '../../core/models';
import { addDays } from '../../core/utils/dates';
import { formatMoney, fromMinorUnits } from '../../core/utils/money';
import {
  ChartTheme,
  compactNumber,
  injectChartTheme,
  readChartTheme,
  tooltipStyle,
} from '../../shared/charts/chart-theme';

/**
 * Size of the chart on paper (CSS px): the A4 text width at 96 dpi minus the
 * card's padding. The print styles give the container the same size.
 */
const PRINT_SIZE = { width: 640, height: 190 };

const day = (date: Date) => formatDate(date, 'd MMM', 'fr');

/**
 * Pace of spending: running total day by day over the report period (solid
 * line), next to the previous period aligned on its first day (dashed line).
 * Two series told apart by color AND dash; the legend is in the page.
 */
@Component({
  selector: 'app-pace-chart',
  imports: [BaseChartDirective],
  providers: [
    provideCharts({
      registerables: [LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip],
    }),
  ],
  host: {
    '(window:beforeprint)': 'beforePrint()',
    '(window:afterprint)': 'afterPrint()',
  },
  template: `
    <div class="chart">
      <canvas
        baseChart
        type="line"
        [data]="data()"
        [options]="options()"
        [plugins]="plugins"
        role="img"
        [attr.aria-label]="ariaLabel()"
      ></canvas>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .chart {
      position: relative;
      width: 100%;
      height: 220px;
    }

    @media print {
      .chart {
        width: 640px;
        height: 190px;
      }
    }
  `,
})
export class PaceChart {
  /** Running totals (minor units), one per day from `from`. */
  readonly current = input.required<number[]>();
  readonly from = input.required<Date>();
  readonly previous = input<number[] | null>(null);
  readonly previousFrom = input<Date | null>(null);
  readonly currency = input.required<CurrencyCode>();

  private readonly theme = injectChartTheme();
  private readonly chart = viewChild(BaseChartDirective);

  /** Vertical line under the pointer (axis label color): shows which day the tooltip is about. */
  protected readonly plugins: Plugin<'line'>[] = [
    {
      id: 'crosshair',
      afterDatasetsDraw: (chart) => {
        const active = chart.tooltip?.getActiveElements();
        if (!active?.length) return;
        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.strokeStyle = String(chart.options.scales?.['x']?.ticks?.color ?? '#888');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(active[0].element.x, chartArea.top);
        ctx.lineTo(active[0].element.x, chartArea.bottom);
        ctx.stroke();
        ctx.restore();
      },
    },
  ];

  private readonly length = computed(() =>
    Math.max(this.current().length, this.previous()?.length ?? 0),
  );

  protected readonly data = computed(() => this.buildData(this.theme()));
  protected readonly options = computed(() => this.buildOptions(this.theme()));

  private buildData(theme: ChartTheme): ChartConfiguration<'line'>['data'] {
    const currency = this.currency();
    const current = this.current();
    const last = current.length - 1;
    const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
      {
        label: 'Cette période',
        data: current.map((v) => fromMinorUnits(v, currency)),
        borderColor: theme.primary,
        backgroundColor: theme.primary,
        borderWidth: 2,
        // The end of the line (today, for a period in progress) gets a dot.
        pointRadius: current.map((_, i) => (i === last ? 4 : 0)),
        pointHoverRadius: 4,
        pointHitRadius: 8,
      },
    ];
    const previous = this.previous();
    if (previous) {
      datasets.push({
        label: 'Période précédente',
        data: previous.map((v) => fromMinorUnits(v, currency)),
        borderColor: theme.muted,
        backgroundColor: theme.muted,
        borderWidth: 2,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 8,
      });
    }
    const from = this.from();
    return {
      labels: Array.from({ length: this.length() }, (_, i) => day(addDays(from, i))),
      datasets,
    };
  }

  private buildOptions(theme: ChartTheme): ChartConfiguration<'line'>['options'] {
    const currency = this.currency();
    const from = this.from();
    const previousFrom = this.previousFrom();
    const current = this.current();
    const previous = this.previous() ?? [];
    const total = this.length();
    return {
      responsive: true,
      maintainAspectRatio: false,
      // No animation: hundreds of points moving at each period change only blur the reading.
      animation: false,
      interaction: { mode: 'index', axis: 'x', intersect: false },
      scales: {
        x: {
          grid: { display: false },
          border: { color: theme.grid },
          ticks: { color: theme.text, maxRotation: 0, autoSkipPadding: 24 },
        },
        y: {
          beginAtZero: true,
          grid: { color: theme.grid },
          border: { display: false },
          ticks: { color: theme.text, maxTicksLimit: 5, callback: (value) => compactNumber(Number(value)) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle(theme),
          callbacks: {
            title: (items) => `Jour ${items[0].dataIndex + 1} sur ${total}`,
            // "30 nov. : 2 332,600 TND", then the same day of the previous period.
            label: (ctx) => {
              const i = ctx.dataIndex;
              const isCurrent = ctx.datasetIndex === 0;
              const values = isCurrent ? current : previous;
              const start = isCurrent ? from : previousFrom;
              if (!start || i >= values.length) return '';
              return ` ${day(addDays(start, i))} : ${formatMoney(values[i], currency)}`;
            },
          },
        },
      },
    };
  }

  protected readonly ariaLabel = computed(() => {
    const currency = this.currency();
    const current = this.current();
    const previous = this.previous();
    let text =
      `Dépenses cumulées jour après jour : ${formatMoney(current.at(-1) ?? 0, currency)} ` +
      `au ${day(addDays(this.from(), current.length - 1))}`;
    if (previous?.length) {
      text += `, contre ${formatMoney(previous.at(-1) ?? 0, currency)} sur la période précédente`;
    }
    return text + '.';
  });

  // ---------- Printing ----------
  // The canvas does not follow the print layout by itself (Chart.js docs:
  // resize it in beforeprint). It is also redrawn in light colors for the paper.

  protected beforePrint(): void {
    const chart = this.chart()?.chart;
    if (!chart) return;
    const theme = readChartTheme('light');
    this.redraw(chart, theme, { ...this.buildOptions(theme), devicePixelRatio: 2 });
    chart.resize(PRINT_SIZE.width, PRINT_SIZE.height);
  }

  protected afterPrint(): void {
    const chart = this.chart()?.chart;
    if (!chart) return;
    this.redraw(chart, this.theme(), this.options());
    chart.resize();
  }

  private redraw(chart: Chart<'line'>, theme: ChartTheme, options: ChartConfiguration<'line'>['options']): void {
    chart.data = this.buildData(theme);
    chart.options = options ?? {};
    chart.update('none');
  }
}
