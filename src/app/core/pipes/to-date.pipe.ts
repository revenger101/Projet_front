import { Pipe, PipeTransform } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';

/**
 * Firestore Timestamp -> JavaScript Date, to chain with Angular's date pipe.
 * Usage: {{ tx.date | toDate | date: 'dd/MM/yyyy' }}
 */
@Pipe({ name: 'toDate' })
export class ToDatePipe implements PipeTransform {
  transform(value: Timestamp | null | undefined): Date | null {
    return value ? value.toDate() : null;
  }
}
