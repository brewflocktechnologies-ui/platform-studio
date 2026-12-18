/**
 * Storybook Controls for the Lit components, generated from the Custom Elements Manifest.
 *
 * The web-components framework infers one control per manifest entry. On its own that gives
 * object editors for everything it cannot type (string-literal unions, events, CSS parts),
 * duplicate rows for an attribute and its property (`send-label` and `sendLabel`), and no
 * starting values ("Set string", "Set object"). This module fixes all three:
 *
 * - `enhanceArgTypes` keeps one row per property, gives unions a radio or select of their
 *   values, numbers a number field, booleans a toggle, and objects and arrays a JSON editor;
 *   events, slots and CSS parts stay documented in the table but get no control.
 * - `defaultArgs` starts every property control at the component's own default value.
 *
 * Stories apply the args with `props(args)` (props.ts), so every control changes the component.
 */
import type { WebComponentsRenderer } from '@storybook/web-components-vite';
import type { ArgTypesEnhancer, ArgsEnhancer, InputType } from 'storybook/internal/types';
import manifest from '../dist/custom-elements.json';

interface ManifestAttribute {
  name: string;
  fieldName?: string;
}
interface ManifestDeclaration {
  tagName?: string;
  attributes?: ManifestAttribute[];
}

const declarations = new Map<string, ManifestDeclaration>();
for (const mod of (manifest as { modules: { declarations?: ManifestDeclaration[] }[] }).modules) {
  for (const declaration of mod.declarations ?? []) if (declaration.tagName) declarations.set(declaration.tagName, declaration);
}

/** Table categories that document a component but are not inputs. */
const documentationOnly = new Set(['events', 'slots', 'css shadow parts', 'css custom properties', 'css properties', 'css states']);

/** The type as the manifest wrote it (`'top' | 'bottom'`, `boolean`, `SelectOption[]`). */
function typeText(argType: InputType): string {
  const { type } = argType;
  return argType.table?.type?.summary ?? (typeof type === 'string' ? type : type?.name) ?? '';
}

/** The control type a story or the framework already chose, if any. */
function controlType(argType: InputType): string | undefined {
  const { control } = argType;
  if (typeof control === 'string') return control;
  return control ? control.type : undefined;
}

/** `'a' | 'b' | undefined` → `['a', 'b']`; undefined when the type is not a union of string literals. */
function literalOptions(text: string): string[] | undefined {
  const parts = text.split('|').map((p) => p.trim()).filter((p) => p && p !== 'undefined' && p !== 'null');
  if (parts.length < 2 && !(parts.length === 1 && /^'.*'$/.test(parts[0]))) return undefined;
  if (!parts.every((p) => /^'[^']*'$/.test(p))) return undefined;
  return parts.map((p) => p.slice(1, -1));
}

/**
 * The control a property's type calls for (only replaces the framework's catch-all guesses).
 * Generic, so a strict arg type (with its required `name`) stays one.
 */
function controlFor<T extends InputType>(argType: T): T {
  const current = controlType(argType);
  if (current && current !== 'object' && current !== 'text') return argType; // set by the story
  const text = typeText(argType);
  const options = literalOptions(text);
  if (options) {
    const labels = Object.fromEntries(options.map((o) => [o, o === '' ? '(none)' : o]));
    return { ...argType, options, control: { type: options.length <= 4 ? 'inline-radio' : 'select', labels } };
  }
  const plain = text.replace(/\s*\|\s*(undefined|null)\b/g, '').trim();
  if (plain === 'boolean') return { ...argType, control: { type: 'boolean' } };
  if (plain === 'number') return { ...argType, control: { type: 'number' } };
  if (plain === 'string' || /^AutoFill\b/.test(plain)) return { ...argType, control: { type: 'text' } };
  return { ...argType, control: { type: 'object' } };
}

export const enhanceArgTypes: ArgTypesEnhancer<WebComponentsRenderer> = ({ argTypes, component }) => {
  const declaration = typeof component === 'string' ? declarations.get(component) : undefined;
  const fieldOf = new Map((declaration?.attributes ?? []).map((a) => [a.name, a.fieldName ?? a.name]));
  const result: typeof argTypes = {};
  for (const [name, argType] of Object.entries(argTypes)) {
    const category = argType.table?.category;
    // An attribute whose property has another name (`send-label` / `sendLabel`): the property row covers it.
    const field = fieldOf.get(name);
    if (category === 'attributes' && field && field !== name && argTypes[field]) continue;
    // `onDsSend`-style handler args the actions addon adds: the Actions panel shows them.
    if (!category && /^on[A-Z]/.test(name)) {
      result[name] = { ...argType, control: false, table: { ...argType.table, disable: true } };
    } else if (category && documentationOnly.has(category)) {
      result[name] = { ...argType, control: false };
    } else if (category === 'attributes' || category === 'properties') {
      result[name] = controlFor(argType);
    } else {
      result[name] = argType;
    }
  }
  return result;
};

/** A value safe to show and edit in a control: primitives, arrays and plain objects. */
function isEditable(value: unknown): boolean {
  if (value === undefined || value === null || typeof value === 'function') return false;
  if (typeof value !== 'object') return true;
  return Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype;
}

export const defaultArgs: ArgsEnhancer<WebComponentsRenderer> = ({ component, argTypes, initialArgs }) => {
  if (typeof component !== 'string' || !customElements.get(component)) return {};
  const element = document.createElement(component) as unknown as Record<string, unknown>;
  const defaults: Record<string, unknown> = {};
  for (const [name, argType] of Object.entries(argTypes)) {
    const category = argType.table?.category;
    if ((category !== 'properties' && category !== 'attributes') || name in initialArgs || !(name in element)) continue;
    const value = element[name];
    if (!isEditable(value)) continue;
    // A copy: editing the control must not change the component's shared default.
    defaults[name] = typeof value === 'object' ? structuredClone(value) : value;
  }
  return defaults;
};
