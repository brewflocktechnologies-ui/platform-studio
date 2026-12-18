import { css, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { closeIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';
import type { FieldValueDetail } from '../../atoms/field/ds-field-element.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import { DsSelect } from '../../atoms/select/ds-select.ts';

export type CropShape = 'square' | 'rounded' | 'circle';
export type CropAspect = '1:1' | '4:3' | '16:9';

/** `detail` of `ds-crop`. */
export interface CropDetail {
  dataUrl: string;
  shape: CropShape;
  width: number;
  height: number;
}

/** The drawing buffer of the preview (CSS scales it to the dialog). */
const VIEW = { width: 400, height: 290 } as const;

function cornerRadius(shape: string, width: number): number {
  if (shape === 'circle') return width / 2;
  return shape === 'rounded' ? 16 : 0;
}

function circlePath(x: number, y: number, r: number, width: number): string {
  return `M ${x} ${y + r} a ${r} ${r} 0 1 0 ${width} 0 a ${r} ${r} 0 1 0 ${-width} 0 Z`;
}

function roundedRectPath(x: number, y: number, r: number, width: number, height: number): string {
  const w = width - 2 * r;
  const h = height - 2 * r;
  return `M ${x + r} ${y} h ${w} a ${r} ${r} 0 0 1 ${r} ${r} v ${h} a ${r} ${r} 0 0 1 ${-r} ${r} h ${-w} a ${r} ${r} 0 0 1 ${-r} ${-r} v ${-h} a ${r} ${r} 0 0 1 ${r} ${-r} Z`;
}
/** The crop window on the preview, per aspect ratio. */
const FRAMES: Record<CropAspect, { width: number; height: number }> = {
  '1:1': { width: 200, height: 200 },
  '4:3': { width: 240, height: 180 },
  '16:9': { width: 320, height: 180 },
};
const ZOOM = { min: 0.5, max: 3, step: 0.1 } as const;
const PAN_STEP = 10;

/**
 * Crop an image before sending it (`<ds-image-cropper open src=${dataUrl}>`).
 *
 * A modal `<dialog>` (focus trapped, Escape cancels) with a preview, a zoom
 * slider, a rotate button, a shape (square, rounded, circle) and an aspect
 * ratio. The image moves by dragging (mouse, pen or touch) or, with the preview
 * focused, by the arrow keys; `+` and `-` zoom and `R` rotates. Apply exports
 * the crop window as a PNG `width` pixels wide (`ds-crop`); a circle is clipped.
 * The crop frame and the dimmed area outside it use the brand stroke and the
 * scrim tokens. All text is overridable for other languages.
 *
 * @fires ds-crop - Applied; `detail` has `dataUrl`, `shape`, `width` and `height`.
 * @fires ds-cancel - Cancelled (button, close or Escape).
 * @csspart dialog - The dialog surface.
 *
 * @tagname ds-image-cropper
 */
export class DsImageCropper extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-button': DsButton, 'ds-icon-button': DsIconButton, 'ds-icon': DsIcon, 'ds-select': DsSelect };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: contents;
      }
      dialog {
        inline-size: min(100% - var(--ds-spacing-xl) * 2, calc(var(--ds-spacing-xxxl) * 14));
        margin: auto;
        padding: var(--ds-spacing-l);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-16);
        font-family: var(--ds-font-family-base);
      }
      dialog::backdrop {
        background-color: var(--ds-color-overlay-scrim);
        opacity: var(--ds-opacity-scrim);
      }
      .top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-block-end: var(--ds-spacing-m);
      }
      .title {
        margin: 0;
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .stage {
        position: relative;
        aspect-ratio: 400 / 290;
        overflow: hidden;
        border-radius: var(--ds-radius-large);
        background-color: var(--ds-color-background-3);
        touch-action: none;
        cursor: grab;
      }
      .stage:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: var(--ds-stroke-width-thin);
      }
      .dragging {
        cursor: grabbing;
      }
      canvas,
      .frame {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
      }
      .frame {
        pointer-events: none;
      }
      .dim {
        fill: var(--ds-color-overlay-scrim);
        fill-opacity: var(--ds-opacity-scrim);
      }
      .edge {
        fill: none;
        stroke: var(--ds-color-surface-card);
        stroke-width: 2;
      }
      .controls {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: var(--ds-spacing-m);
        margin-block-start: var(--ds-spacing-m);
      }
      .zoom {
        display: flex;
        grid-column: 1 / -1;
        align-items: center;
        gap: var(--ds-spacing-s);
        font-size: var(--ds-font-size-300);
      }
      .zoom input {
        flex: 1 1 auto;
        accent-color: var(--ds-color-brand-background);
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--ds-spacing-s);
        margin-block-start: var(--ds-spacing-l);
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** The image: a data URL or a same-origin (or CORS-enabled) URL. */
  @property() accessor src = '';
  @property({ reflect: true }) accessor shape: CropShape = 'square';
  @property({ reflect: true }) accessor aspect: CropAspect = '1:1';
  /** Width of the exported PNG, in pixels. */
  @property({ type: Number }) accessor width = 256;
  @property() accessor heading = 'Crop image';
  @property({ attribute: 'apply-label' }) accessor applyLabel = 'Apply';
  @property({ attribute: 'cancel-label' }) accessor cancelLabel = 'Cancel';
  @property({ attribute: 'rotate-label' }) accessor rotateLabel = 'Rotate';
  @property({ attribute: 'zoom-label' }) accessor zoomLabel = 'Zoom';
  @property({ attribute: 'shape-label' }) accessor shapeLabel = 'Shape';
  @property({ attribute: 'aspect-label' }) accessor aspectLabel = 'Aspect ratio';
  @property({ attribute: 'preview-label' }) accessor previewLabel = 'Image preview. Drag or use the arrow keys to move it, plus and minus to zoom, R to rotate.';

  @state() private accessor zoom = 1;
  @state() private accessor rotation = 0;
  @state() private accessor offsetX = 0;
  @state() private accessor offsetY = 0;
  @state() private accessor dragging = false;
  @state() private accessor image: HTMLImageElement | null = null;

  @query('dialog') private accessor dialog!: HTMLDialogElement | null;
  @query('canvas') private accessor canvas!: HTMLCanvasElement | null;

  #drag: { x: number; y: number; scale: number } | null = null;

  /** The crop window for the current shape and aspect (a circle is always 1:1). */
  get frame(): { width: number; height: number } {
    return FRAMES[this.shape === 'circle' ? '1:1' : this.aspect];
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('src')) this.#load();
    if (changed.has('open') && this.open) {
      this.zoom = 1;
      this.rotation = 0;
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const dialog = this.dialog;
    if (changed.has('open') && dialog) {
      if (this.open && !dialog.open) dialog.showModal();
      else if (!this.open && dialog.open) dialog.close();
    }
    this.#draw();
  }

  #load(): void {
    if (!this.src) {
      this.image = null;
      return;
    }
    const src = this.src;
    const image = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) image.crossOrigin = 'anonymous';
    // Ignore a load that finishes after `src` changed again.
    image.onload = () => {
      if (this.src === src) this.image = image;
    };
    image.src = src;
  }

  #draw(): void {
    const canvas = this.canvas;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = VIEW.width;
    canvas.height = VIEW.height;
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    const image = this.image;
    if (!image) return;
    ctx.save();
    ctx.translate(VIEW.width / 2 + this.offsetX, VIEW.height / 2 + this.offsetY);
    ctx.rotate((this.rotation * Math.PI) / 180);
    ctx.scale(this.zoom, this.zoom);
    // Fit the whole image into the view first; zoom and pan from there.
    const fit = Math.min(VIEW.width / image.naturalWidth, VIEW.height / image.naturalHeight);
    const w = image.naturalWidth * fit;
    const h = image.naturalHeight * fit;
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  /** Exports the crop window as a PNG data URL (what Apply sends). */
  exportImage(): CropDetail | null {
    const canvas = this.canvas;
    if (!canvas || !this.image) return null;
    this.#draw();
    const frame = this.frame;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(this.width));
    out.height = Math.max(1, Math.round(this.width * (frame.height / frame.width)));
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    if (this.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(out.width / 2, out.height / 2, out.width / 2, 0, Math.PI * 2);
      ctx.clip();
    }
    const sx = (VIEW.width - frame.width) / 2;
    const sy = (VIEW.height - frame.height) / 2;
    ctx.drawImage(canvas, sx, sy, frame.width, frame.height, 0, 0, out.width, out.height);
    return { dataUrl: out.toDataURL('image/png'), shape: this.shape, width: out.width, height: out.height };
  }

  #setZoom(zoom: number): void {
    this.zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(zoom * 10) / 10));
  }

  #rotate(): void {
    this.rotation = (this.rotation + 90) % 360;
  }

  #onKeydown = (event: KeyboardEvent): void => {
    const rtl = getComputedStyle(this.renderRoot.querySelector('.stage')!).direction === 'rtl';
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [rtl ? PAN_STEP : -PAN_STEP, 0],
      ArrowRight: [rtl ? -PAN_STEP : PAN_STEP, 0],
      ArrowUp: [0, -PAN_STEP],
      ArrowDown: [0, PAN_STEP],
    };
    if (Object.hasOwn(moves, event.key)) {
      const [dx, dy] = moves[event.key];
      this.offsetX += dx;
      this.offsetY += dy;
    } else if (event.key === '+' || event.key === '=') this.#setZoom(this.zoom + ZOOM.step);
    else if (event.key === '-') this.#setZoom(this.zoom - ZOOM.step);
    else if (event.key === 'r' || event.key === 'R') this.#rotate();
    else return;
    event.preventDefault();
  };

  #onPointerDown = (event: PointerEvent): void => {
    const stage = event.currentTarget as HTMLElement;
    stage.setPointerCapture(event.pointerId);
    // Pointer pixels → preview units (the preview is scaled to the dialog width).
    const scale = VIEW.width / stage.getBoundingClientRect().width;
    this.#drag = { x: event.clientX * scale - this.offsetX, y: event.clientY * scale - this.offsetY, scale };
    this.dragging = true;
  };

  #onPointerMove = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag) return;
    this.offsetX = event.clientX * drag.scale - drag.x;
    this.offsetY = event.clientY * drag.scale - drag.y;
  };

  #onPointerUp = (): void => {
    this.#drag = null;
    this.dragging = false;
  };

  readonly #onCancelEvent = (e: Event): void => {
    e.preventDefault();
    this.#cancel();
  };

  readonly #onShapeInput = (e: CustomEvent<FieldValueDetail>): void => {
    e.stopPropagation();
    this.shape = e.detail.value as CropShape;
  };

  readonly #onAspectInput = (e: CustomEvent<FieldValueDetail>): void => {
    e.stopPropagation();
    this.aspect = e.detail.value as CropAspect;
  };

  #cancel(): void {
    this.open = false;
    emit(this, 'ds-cancel', null);
  }

  #apply(): void {
    const result = this.exportImage();
    if (!result) return;
    this.open = false;
    emit<CropDetail>(this, 'ds-crop', result);
  }

  #renderFrame(): TemplateResult {
    const { width, height } = this.frame;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    const r = cornerRadius(this.shape, width);
    const hole = this.shape === 'circle' ? circlePath(x, y, r, width) : roundedRectPath(x, y, r, width, height);
    const dim = `M 0 0 H ${VIEW.width} V ${VIEW.height} H 0 Z ${hole}`;
    return html`<svg class="frame" viewBox="0 0 ${VIEW.width} ${VIEW.height}" aria-hidden="true">
      ${svg`<path class="dim" fill-rule="evenodd" d=${dim}></path>
        <path class="edge" d=${hole}></path>`}
    </svg>`;
  }

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-button');
    const iconButton = this.scopedTag('ds-icon-button');
    const icon = this.scopedTag('ds-icon');
    const select = this.scopedTag('ds-select');
    const shapes = [
      { value: 'square', label: 'Square' },
      { value: 'rounded', label: 'Rounded' },
      { value: 'circle', label: 'Circle' },
    ];
    const aspects = (['1:1', '4:3', '16:9'] as const).map((a) => ({ value: a, label: a }));
    return html`<dialog part="dialog" aria-labelledby="title" @cancel=${this.#onCancelEvent}>
      <div class="top">
        <h2 id="title" class="title">${this.heading}</h2>
        <${iconButton} variant="subtle" .label=${this.cancelLabel} @click=${this.#cancel}>${closeIcon}</${iconButton}>
      </div>
      <div
        class="stage ${this.dragging ? 'dragging' : ''}"
        tabindex="0"
        role="img"
        aria-label=${this.previewLabel}
        @keydown=${this.#onKeydown}
        @pointerdown=${this.#onPointerDown}
        @pointermove=${this.#onPointerMove}
        @pointerup=${this.#onPointerUp}
        @pointercancel=${this.#onPointerUp}
      >
        <canvas width=${VIEW.width} height=${VIEW.height}></canvas>
        ${this.#renderFrame()}
      </div>
      <div class="controls">
        <div class="zoom">
          <label for="zoom">${this.zoomLabel}</label>
          <input
            id="zoom"
            type="range"
            min=${ZOOM.min}
            max=${ZOOM.max}
            step=${ZOOM.step}
            .value=${String(this.zoom)}
            @input=${(e: Event) => this.#setZoom(Number((e.target as HTMLInputElement).value))}
          />
          <${iconButton} variant="secondary" size="small" .label=${this.rotateLabel} @click=${this.#rotate}
            ><${icon} name="rotate"></${icon}></${iconButton}
          >
        </div>
        <${select} .label=${this.shapeLabel} .options=${shapes} .value=${this.shape}
          @ds-input=${this.#onShapeInput}></${select}>
        <${select} .label=${this.aspectLabel} .options=${aspects} .value=${this.aspect} ?disabled=${this.shape === 'circle'}
          @ds-input=${this.#onAspectInput}></${select}>
      </div>
      <div class="actions">
        <${button} variant="secondary" @click=${this.#cancel}>${this.cancelLabel}</${button}>
        <${button} variant="primary" ?disabled=${!this.image} @click=${this.#apply}>${this.applyLabel}</${button}>
      </div>
    </dialog>`;
  }
}
