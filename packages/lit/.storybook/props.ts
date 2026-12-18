/**
 * Story helpers for the Lit Storybook.
 *
 * `props(args)` (in an element position: `<ds-x ${props(args)}>`) sets each arg that is a
 * property of the element, so every control in the Controls panel changes the component, not
 * only the few a template binds by hand. Args that are not properties (slot text, layout
 * choices) are left to the template; undefined (a cleared control) keeps the component's own value.
 *
 * `showcase` is for stories that show fixed combinations (variants, sizes, a whole thread):
 * their Controls panel is off, since nothing on them is meant to change.
 */
import { nothing } from 'lit';
import { Directive, directive, PartType, type ElementPart, type PartInfo } from 'lit/directive.js';

class PropsDirective extends Directive {
  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error('props() goes in an element position: <ds-x ${props(args)}>');
  }

  override render(_values: object): typeof nothing {
    return nothing;
  }

  override update(part: ElementPart, [values]: [object]): typeof nothing {
    const element = part.element as unknown as Record<string, unknown>;
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined || !(name in element) || element[name] === value) continue;
      try {
        element[name] = value;
      } catch {
        // A read-only property: nothing to set.
      }
    }
    return nothing;
  }
}

export const props = directive(PropsDirective);

/** `parameters` for a story of fixed combinations: no Controls panel. */
export const showcase = { controls: { disable: true } } as const;
