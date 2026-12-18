/**
 * Helpers for the `play` functions of the Lit stories (Interactions panel).
 *
 * Testing Library's `within(canvasElement)` queries stop at shadow roots, and every ds-* control lives in one (often
 * nested: a native button in ds-icon-button in ds-chat-composer). `findByRole` walks the composed tree instead, so
 * a story finds a control the way the component tests do: by role and accessible name, never by an internal tag
 * (scoped tags are random per page).
 *
 * `spyOn(element, type)` records a component event's `detail` in a `fn()` spy, so a play function asserts the event
 * contract (`expect(spy).toHaveBeenCalledWith({ text: 'Hi' })`) while the Actions panel logs the same events.
 */
import { fn, waitFor } from 'storybook/test';
import type { LitElement } from 'lit';

export interface RoleQuery {
  /** The accessible name: exact text (whitespace collapsed) or a pattern. */
  name?: string | RegExp;
  /** Only elements whose `aria-expanded` matches. */
  expanded?: boolean;
}

/** Every element below `root`, light DOM and shadow DOM alike, in document order. */
function* composedElements(root: ParentNode): Generator<HTMLElement> {
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    yield el;
    if (el.shadowRoot) yield* composedElements(el.shadowRoot);
  }
}

const textboxTypes = new Set(['', 'text', 'email', 'search', 'tel', 'url']);

function implicitRole(el: HTMLElement): string {
  const tag = el.localName;
  if (tag === 'button') return 'button';
  if (tag === 'textarea') return 'textbox';
  if (tag === 'select') return 'combobox';
  if (tag === 'dialog') return 'dialog';
  if (tag === 'form') return 'form';
  if (/^h[1-6]$/.test(tag)) return 'heading';
  if (tag === 'a' && el.hasAttribute('href')) return 'link';
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (textboxTypes.has(type)) return 'textbox';
    if (type === 'button' || type === 'submit' || type === 'reset') return 'button';
  }
  return '';
}

const roleOf = (el: HTMLElement) => el.getAttribute('role') ?? implicitRole(el);

/** Text as rendered: slots resolved to what is assigned to them, shadow trees instead of light children, hidden parts skipped. */
function renderedText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement || node instanceof SVGElement)) return '';
  if (node.getAttribute('aria-hidden') === 'true' || (node instanceof HTMLElement && node.hidden)) return '';
  if (node.localName === 'style' || node.localName === 'script') return '';
  const label = node.getAttribute('aria-label');
  if (label) return label;
  if (node instanceof HTMLSlotElement) {
    const assigned = node.assignedNodes({ flatten: true });
    return (assigned.length ? assigned : [...node.childNodes]).map(renderedText).join(' ');
  }
  const children = node instanceof HTMLElement && node.shadowRoot ? node.shadowRoot.childNodes : node.childNodes;
  return [...children].map(renderedText).join(' ');
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A pragmatic accessible name: aria-label, aria-labelledby, a label for the control, else the rendered text. */
export function accessibleName(el: HTMLElement): string {
  const label = el.getAttribute('aria-label');
  if (label) return collapse(label);
  const root = el.getRootNode() as Document | ShadowRoot;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    return collapse(
      labelledBy
        .split(/\s+/)
        .map((id) => root.getElementById(id))
        .map((ref) => (ref ? renderedText(ref) : ''))
        .join(' '),
    );
  }
  if (el.id && 'querySelector' in root) {
    const forLabel = root.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`);
    if (forLabel) return collapse(renderedText(forLabel));
  }
  const wrapping = el.closest('label');
  if (wrapping) return collapse(renderedText(wrapping));
  return ['textbox', 'combobox'].includes(roleOf(el)) ? '' : collapse(renderedText(el));
}

function matches(el: HTMLElement, role: string, { name, expanded }: RoleQuery): boolean {
  if (roleOf(el) !== role) return false;
  if (expanded !== undefined && el.getAttribute('aria-expanded') !== String(expanded)) return false;
  if (name === undefined) return true;
  const actual = accessibleName(el);
  return typeof name === 'string' ? actual === name : name.test(actual);
}

/** Every element with this role (and name) below `root`, through shadow roots. */
export function queryAllByRole(root: ParentNode, role: string, query: RoleQuery = {}): HTMLElement[] {
  return [...composedElements(root)].filter((el) => matches(el, role, query));
}

/** The first element with this role (and name) below `root`, through shadow roots, or null. */
export function queryByRole(root: ParentNode, role: string, query: RoleQuery = {}): HTMLElement | null {
  return queryAllByRole(root, role, query)[0] ?? null;
}

/** Waits (up to `timeout` ms) for an element with this role and name below `root`, through shadow roots. */
export function findByRole(root: ParentNode, role: string, query: RoleQuery = {}, timeout = 2000): Promise<HTMLElement> {
  return waitFor(
    () => {
      const found = queryByRole(root, role, query);
      if (!found) throw new Error(`No ${role}${query.name === undefined ? '' : ` named ${String(query.name)}`} in the story`);
      return found;
    },
    { timeout },
  );
}

/** The focused element, inside every open shadow root on the way. */
export function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/** The first `ds-*` (or other) element matching `selector` in the story's light DOM. */
export function host<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`No ${selector} in the story`);
  return el;
}

/** A `fn()` spy named after the event that records each event's `detail` (or the event itself when it has none). */
export function spyOn(target: EventTarget, type: string) {
  const spy = fn().mockName(type);
  target.addEventListener(type, (event) => spy(event instanceof CustomEvent ? event.detail : event));
  return spy;
}

/** Resolves once every Lit element below `root` (through shadow roots) has finished updating. */
export async function settled(root: ParentNode): Promise<void> {
  const elements = [...composedElements(root)].filter((el): el is HTMLElement & LitElement => 'updateComplete' in el);
  await Promise.all(elements.map((el) => el.updateComplete));
}
