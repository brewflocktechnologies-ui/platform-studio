// Custom Elements Manifest (`pnpm --filter @ds/lit build` → dist/custom-elements.json),
// for IDEs, docs and Storybook (its Controls and autodocs are generated from it).
// Tag names come from each class's `@tagname` JSDoc.

/** Every `path` / `module` in the manifest, rewritten from a TS source to the JS module the package ships. */
function toShippedModule(node) {
  if (Array.isArray(node)) return node.forEach(toShippedModule);
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if ((key === 'path' || key === 'module') && typeof value === 'string') {
      node[key] = value.replace(/^\/?src\//, 'dist/').replace(/\.ts$/, '.js');
    } else {
      toShippedModule(value);
    }
  }
}

/**
 * Only a component's public API: no static fields (`scopedElements`, `styles`), no private or
 * protected members, no `#private` ones, and no read-only getters (`form`, `validity`). Otherwise
 * Storybook offers controls for internals that change nothing.
 */
function isPublicMember(member) {
  if (member.static || member.privacy === 'private' || member.privacy === 'protected') return false;
  if (member.name.startsWith('#')) return false;
  if (member.kind === 'field' && member.readonly) return false;
  return true;
}

/** `type Placement = 'top' | 'bottom'`: string-literal unions by name, collected from the sources. */
const literalUnions = new Map();

/** `Placement | ''` → `'top' | 'bottom' | ''`, so tools see the allowed values, not just a type name. */
function expandTypeText(text) {
  if (!text) return text;
  return text
    .split('|')
    .map((part) => part.trim())
    .map((part) => literalUnions.get(part) ?? part)
    .join(' | ');
}

function expandTypes(node) {
  if (Array.isArray(node)) return node.forEach(expandTypes);
  if (!node || typeof node !== 'object') return;
  if (node.type && typeof node.type.text === 'string') node.type.text = expandTypeText(node.type.text);
  for (const value of Object.values(node)) if (value && typeof value === 'object') expandTypes(value);
}

export default {
  globs: ['src/**/*.ts'],
  exclude: ['src/**/*.d.ts', 'src/**/*.stories.ts'],
  outdir: 'dist',
  litelement: true,
  plugins: [
    {
      name: 'ds-literal-unions',
      analyzePhase({ ts, node }) {
        if (!ts.isTypeAliasDeclaration(node) || !ts.isUnionTypeNode(node.type)) return;
        const literals = node.type.types.filter((t) => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal));
        if (literals.length !== node.type.types.length) return;
        literalUnions.set(node.name.text, literals.map((t) => `'${t.literal.text}'`).join(' | '));
      },
    },
    {
      name: 'ds-public-api',
      packageLinkPhase({ customElementsManifest }) {
        for (const mod of customElementsManifest.modules) {
          // The analyzer reports the fallback alias class in scoped-elements.ts
          // (`customElements.define(tag, class extends …)`) as an element named "tag".
          mod.declarations = mod.declarations?.filter((d) => !d.name.startsWith('anonymous_'));
          for (const declaration of mod.declarations ?? []) {
            if (declaration.members) declaration.members = declaration.members.filter(isPublicMember);
          }
        }
        expandTypes(customElementsManifest.modules);
      },
    },
    {
      name: 'ds-shipped-module-paths',
      packageLinkPhase({ customElementsManifest }) {
        toShippedModule(customElementsManifest.modules);
      },
    },
  ],
};
