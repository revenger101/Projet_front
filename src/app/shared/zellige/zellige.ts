import { Component } from '@angular/core';

let nextId = 0;

/**
 * Zellige: eight-pointed stars linked by a lattice, as on Tunisian tiles.
 * Fills its host and is drawn in currentColor: the parent sets the color,
 * the size and usually a mask so the pattern fades out behind the text.
 */
@Component({
  selector: 'app-zellige',
  template: `
    <svg aria-hidden="true" focusable="false">
      <defs>
        <pattern [attr.id]="id" width="80" height="80" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" stroke-width="1.25">
            <path d="M26 26h28v28H26z" />
            <path d="M40 20.2 59.8 40 40 59.8 20.2 40z" />
            <path d="M0-9 9 0 0 9-9 0zM80-9l9 9-9 9-9-9zM0 71l9 9-9 9-9-9zM80 71l9 9-9 9-9-9z" />
            <path d="M40 0v20.2M40 59.8V80M0 40h20.2M59.8 40H80" />
            <path d="M26 26 4.5 4.5M54 26l21.5-21.5M54 54l21.5 21.5M26 54 4.5 75.5" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" [attr.fill]="'url(#' + id + ')'" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      pointer-events: none;
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
})
export class Zellige {
  /** Unique per instance: two patterns on one page must not share an id. */
  protected readonly id = `zellige-${nextId++}`;
}
