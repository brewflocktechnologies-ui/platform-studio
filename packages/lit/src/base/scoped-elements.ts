/**
 * ScopedElementsMixin: a component's internal elements can't collide with a
 * host page's (or another embed's, or another version's) elements of the same
 * tag name.
 *
 *   class DsChatLauncher extends ScopedElementsMixin(DsElement) {
 *     static scopedElements = { 'ds-icon-button': DsIconButton };
 *     render() {
 *       const button = this.scopedTag('ds-icon-button');
 *       return html`<${button} label="Chat"></${button}>`; // html from lit/static-html.js
 *     }
 *   }
 *
 * Native scoped registries: internal elements are defined in a per-component
 * CustomElementRegistry passed to `attachShadow({ customElementRegistry })`,
 * and Lit clones templates with `document.importNode(…, { customElementRegistry })`.
 *
 * Without them (pre-2026 browsers), each internal class is defined once in the
 * global registry under an alias with an unpredictable per-page suffix
 * (`ds-icon-button-k3x9q2`), so a page can't pre-define or target it. No
 * polyfill is installed: patching a host page's DOM globals is not ours to do.
 *
 * Either way templates (and CSS) must not hard-code internal tag names: render
 * `scopedTag(name)` and style by class or part.
 */
import { adoptStyles, type LitElement } from 'lit';
import { unsafeStatic, type StaticValue } from 'lit/static-html.js';
import { hasNativeScopedRegistries } from './scoped-registry.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mixin constructors must accept any arguments
type Constructor<T> = abstract new (...args: any[]) => T;
type LitConstructor = Constructor<LitElement>;

interface Scope {
  /** Native: the component's own registry. Fallback: undefined (aliases live in the global registry). */
  registry?: CustomElementRegistry;
  tags: Map<string, StaticValue>;
}

/** One scope per component class, shared by all of its shadow roots. */
const scopes = new WeakMap<object, Scope>();
/** Fallback: the global alias each internal class was defined under. */
const aliases = new WeakMap<CustomElementConstructor, string>();
let suffix: string | undefined;

/** Lowercase letters and digits, unpredictable, fixed for the page. */
function pageSuffix(): string {
  if (!suffix) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    suffix = Array.from(bytes, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  }
  return suffix;
}

function globalAlias(name: string, element: CustomElementConstructor): string {
  let tag = aliases.get(element);
  if (!tag) {
    tag = `${name}-${pageSuffix()}`;
    // A subclass: the class itself may already be defined globally (e.g. by `@ds/lit/define`).
    customElements.define(tag, class extends (element as typeof HTMLElement) {});
    aliases.set(element, tag);
  }
  return tag;
}

function scopeOf(ctor: { scopedElements: Readonly<Record<string, CustomElementConstructor>> }): Scope {
  let scope = scopes.get(ctor);
  if (!scope) {
    const registry = hasNativeScopedRegistries() ? new CustomElementRegistry() : undefined;
    const tags = new Map<string, StaticValue>();
    for (const [name, element] of Object.entries(ctor.scopedElements)) {
      if (registry) registry.define(name, element);
      tags.set(name, unsafeStatic(registry ? name : globalAlias(name, element)));
    }
    scope = { registry, tags };
    scopes.set(ctor, scope);
  }
  return scope;
}

/**
 * What the mixin adds, declared separately so `.d.ts` emit can name it (the
 * mixin's own class is anonymous and has protected members, which a declaration
 * file cannot describe).
 */
export declare abstract class ScopedElementsHostInterface {
  /** The tag to render for an internal element (use with `html` from `lit/static-html.js`). */
  protected scopedTag(name: string): StaticValue;
}

/** Internal elements by tag name, never defined globally under that name. */
type ScopedElements = Readonly<Record<string, CustomElementConstructor>>;

export function ScopedElementsMixin<T extends LitConstructor>(
  Base: T,
): T & Constructor<ScopedElementsHostInterface> & { scopedElements: ScopedElements } {
  abstract class ScopedElementsHost extends Base {
    static readonly scopedElements: ScopedElements = {};

    /** The tag to render for an internal element (use with `html` from `lit/static-html.js`). */
    protected scopedTag(name: string): StaticValue {
      const tag = scopeOf(this.constructor as typeof ScopedElementsHost).tags.get(name);
      if (!tag) throw new Error(`<${this.localName}> has no scoped element "${name}"`);
      return tag;
    }

    /** Lit's own render-root setup, with the scoped registry on the shadow root. */
    protected override createRenderRoot(): HTMLElement | DocumentFragment {
      const ctor = this.constructor as typeof ScopedElementsHost & typeof LitElement;
      const { registry } = scopeOf(ctor);
      const root = this.attachShadow(registry ? { ...ctor.shadowRootOptions, customElementRegistry: registry } : ctor.shadowRootOptions);
      if (registry) {
        this.renderOptions.creationScope = {
          importNode: (node, deep) => document.importNode(node, { selfOnly: !deep, customElementRegistry: registry }),
        };
      }
      adoptStyles(root, ctor.elementStyles);
      this.renderOptions.renderBefore ??= root.firstChild;
      return root;
    }
  }
  return ScopedElementsHost as unknown as T & Constructor<ScopedElementsHostInterface> & { scopedElements: ScopedElements };
}
