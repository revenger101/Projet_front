import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Logo } from '../../../shared/logo/logo';
import { Zellige } from '../../../shared/zellige/zellige';

/** Example budgets shown on the brand panel: what the app does, in one glance. */
const SAMPLE_BUDGETS = [
  { name: 'Alimentation', icon: 'restaurant', color: '#cf6a1e', percent: 85, status: 'warning' },
  { name: 'Transport', icon: 'directions_car', color: '#2f78b5', percent: 71, status: 'ok' },
  { name: 'Shopping', icon: 'shopping_bag', color: '#b83b6b', percent: 140, status: 'exceeded' },
] as const;

/**
 * Frame of the visitor pages (login, register, forgot password, verify email):
 * brand panel in Encre with a zellige pattern, form on the other side.
 * Projects the form, then the `[authFooter]` links.
 */
@Component({
  selector: 'app-auth-layout',
  imports: [Logo, MatIconModule, Zellige],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss',
})
export class AuthLayout {
  readonly heading = input.required<string>();
  readonly lead = input<string>();

  protected readonly samples = SAMPLE_BUDGETS;
  protected readonly statusIcon = { ok: 'check_circle', warning: 'warning', exceeded: 'error' } as const;
}
