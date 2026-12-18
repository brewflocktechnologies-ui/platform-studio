/**
 * `import '@ds/lit/define'`: registers every public tag in the global registry
 * (apps, Storybook, the embed panel's own document). Tags someone else already
 * defined are left alone.
 */
import { elements } from './elements.ts';

for (const [tag, element] of Object.entries(elements)) {
  if (!customElements.get(tag)) customElements.define(tag, element);
}
