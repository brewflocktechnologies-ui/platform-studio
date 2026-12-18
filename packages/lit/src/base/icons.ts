/**
 * The few inline icons the chat components draw directly (kept apart from the
 * `ds-icon` registry in `icon-glyphs.ts`, so the embed launcher stays small):
 * sized by `font-size` (1em), painted with `currentColor`.
 */
import { html, type TemplateResult } from 'lit';

const icon = (path: string): TemplateResult =>
  html`<svg class="icon-svg" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">
    <path d=${path}></path>
  </svg>`;

export const chatIcon = icon('M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z');
export const closeIcon = icon('M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z');
/** Points toward the inline end; mirror it in RTL. */
export const sendIcon = icon('M2.5 21V14l9-2-9-2V3l19.5 9z');
/** An upward arrow (a send button's alternative glyph); symmetric, so mirroring leaves it unchanged. */
export const arrowUpIcon = icon('M12 3.6 19.4 11 18 12.4l-5-5V21h-2V7.4l-5 5L4.6 11z');
