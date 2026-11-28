import { Pipe, PipeTransform } from '@angular/core';
import { CurrencyCode } from '../models';
import { formatMoney } from '../utils/money';

/**
 * Displays an amount stored in minor units.
 * Usage: {{ tx.amount | money: currency() }}  ->  "12,500 TND"
 */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(minor: number | null | undefined, currency: CurrencyCode = 'TND'): string {
    return minor == null ? '' : formatMoney(minor, currency);
  }
}
