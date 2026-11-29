import { TestBed } from '@angular/core/testing';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import { FrDateAdapter } from './fr-date-adapter';

describe('FrDateAdapter', () => {
  let adapter: FrDateAdapter;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [FrDateAdapter, { provide: MAT_DATE_LOCALE, useValue: 'fr-FR' }],
    });
    adapter = TestBed.inject(FrDateAdapter);
  });

  it('reads dd/MM/yyyy', () => {
    expect(adapter.parse('05/11/2026')).toEqual(new Date(2026, 10, 5));
    expect(adapter.parse('5-11-2026')).toEqual(new Date(2026, 10, 5));
  });

  it('rejects impossible dates', () => {
    expect(adapter.isValid(adapter.parse('31/02/2026')!)).toBe(false);
  });
});
