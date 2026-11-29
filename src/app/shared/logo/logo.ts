import { Component, input } from '@angular/core';

/**
 * Brand mark: an arched door of Sidi Bou Saïd with its knocker.
 * Drawn in currentColor, so the parent's text color paints it
 * (white on the Encre sidebar, Encre on a light page).
 */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="0 0 32 32" [attr.width]="size()" [attr.height]="size()" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        fill-rule="evenodd"
        d="M5 27V14.5a11 11 0 0 1 22 0V27h2a1 1 0 1 1 0 2H3a1 1 0 1 1 0-2h2Zm4.5 0h13V14.8a6.5 6.5 0 0 0-13 0V27Z"
      />
      <circle cx="19.25" cy="20" r="2" fill="currentColor" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class Logo {
  readonly size = input(28);
}
