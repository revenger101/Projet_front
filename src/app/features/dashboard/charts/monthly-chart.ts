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
import { MonthTotal } from '../../../core/utils/stats';
import { compactNumber, injectChartTheme, tooltipStyle } from '../../../shared/charts/chart-theme';

const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
const longMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });

/**
 * Monthly evolution: one column per month (one series, no legend). The current
 * month, still in progress, is in the primary color; the past ones are lighter.
 */
@Component({
  selector: 'app-monthly-chart',
  imports: [BaseChartDirective],
  providers: [
    provideCharts({
      registerables: [BarController, BarElement, CategoryScale, LinearScale, Tooltip],
    }),
  ],
  template: `
    <div class="chart">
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
      height: 260px;
    }
  `,
})
export class MonthlyChart {
  readonly months = input.required<MonthTotal[]>();
  readonly currency = input.required<CurrencyCode>();
  private readonly theme = injectChartTheme();

  protected readonly data = computed<ChartConfiguration<'bar'>['data']>(() => {
    const months = this.months();
    return {
      // The year is shown under the first month and under every January.
      labels: months.map(({ month }, i) =>
        i === 0 || month.getMonth() === 0
          ? [shortMonth.format(month), String(month.getFullYear())]
          : shortMonth.format(month),
      ),
      datasets: [
        {
          data: months.map((m) => fromMinorUnits(m.total, this.currency())),
          backgroundColor: months.map((_, i) =>
            i === months.length - 1 ? this.theme().primary : this.theme().muted,
          ),
          borderRadius: 4,
          borderSkipped: 'start',
          maxBarThickness: 24,
        },
      ],
    };
  });

  protected readonly options = computed<ChartConfiguration<'bar'>['options']>(() => {
    const theme = this.theme();
    const months = this.months();
    const currency = this.currency();
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 300 },
      interaction: { mode: 'index', axis: 'x', intersect: false },
      scales: {
        x: {
          grid: { display: false },
          border: { color: theme.grid },
          ticks: { color: theme.text },
        },
        y: {
          beginAtZero: true,
          grid: { color: theme.grid },
          border: { display: false },
          ticks: { color: theme.text, callback: (value) => compactNumber(Number(value)) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle(theme),
          callbacks: {
            title: (items) => longMonth.format(months[items[0].dataIndex].month),
            label: (ctx) => ' ' + formatMoney(months[ctx.dataIndex].total, currency),
          },
        },
      },
    };
  });

  protected readonly ariaLabel = computed(
    () =>
      'Dépenses par mois : ' +
      this.months()
        .map((m) => `${longMonth.format(m.month)} ${formatMoney(m.total, this.currency())}`)
        .join(', '),
  );
}
