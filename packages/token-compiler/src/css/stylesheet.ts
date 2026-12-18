/**
 * Reads the top-level style rules of a stylesheet and their custom-property
 * declarations. At-rules (`@import`, `@theme`, `@layer`, …), nested rules and
 * regular properties are skipped and reported, never interpreted.
 */
import { serialize, tokenize, type CssToken } from './tokenizer';

export interface Declaration {
  /** Custom property name, e.g. `--primary`. */
  name: string;
  /** Value tokens without surrounding whitespace or comments. */
  value: CssToken[];
}

export interface StyleRule {
  /** Selector text with whitespace collapsed. */
  selector: string;
  declarations: Declaration[];
}

export interface Stylesheet {
  rules: StyleRule[];
  /** What was skipped, for import warnings. */
  skipped: string[];
}

const isBlank = (t: CssToken) => t.type === 'whitespace' || t.type === 'comment';

/** Index just past the `}` matching the `{` at `open`. */
function blockEnd(tokens: CssToken[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i].type === '{') depth++;
    if (tokens[i].type === '}' && --depth === 0) return i + 1;
  }
  return tokens.length;
}

function trim(tokens: CssToken[]): CssToken[] {
  let [start, end] = [0, tokens.length];
  while (start < end && isBlank(tokens[start])) start++;
  while (end > start && isBlank(tokens[end - 1])) end--;
  return tokens.slice(start, end);
}

function readDeclarations(block: CssToken[], selector: string, skipped: string[]): Declaration[] {
  const declarations: Declaration[] = [];
  let i = 0;
  while (i < block.length) {
    // A declaration runs to the next top-level `;`; a nested `{…}` is a nested rule, skipped whole.
    let end = i;
    while (end < block.length && block[end].type !== ';' && block[end].type !== '{') end++;
    if (block[end]?.type === '{') {
      const close = blockEnd(block, end);
      skipped.push(`nested rule "${serialize(trim(block.slice(i, end)))}" in ${selector}`);
      i = close;
      continue;
    }
    const decl = trim(block.slice(i, end));
    i = end + 1;
    if (decl.length === 0) continue;
    const [name] = decl;
    const colon = decl.findIndex((t) => t.type === ':');
    if (name.type !== 'ident' || colon === -1) {
      skipped.push(`malformed declaration "${serialize(decl)}" in ${selector}`);
    } else if (!name.value.startsWith('--')) {
      skipped.push(`property ${name.value} in ${selector}`);
    } else {
      declarations.push({ name: name.value, value: trim(decl.slice(colon + 1)) });
    }
  }
  return declarations;
}

export function parseStylesheet(css: string): Stylesheet {
  const tokens = tokenize(css);
  const rules: StyleRule[] = [];
  const skipped: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (isBlank(tokens[i])) {
      i++;
      continue;
    }
    let end = i;
    while (end < tokens.length && tokens[end].type !== '{' && tokens[end].type !== ';') end++;
    const prelude = trim(tokens.slice(i, end));
    const close = tokens[end]?.type === '{' ? blockEnd(tokens, end) : end + 1;
    const head = tokens[i];
    if (head.type === 'at-keyword') {
      skipped.push(`@${head.value}`);
    } else if (tokens[end]?.type === '{') {
      const selector = serialize(prelude).replace(/\s+/g, ' ');
      // An unclosed final block runs to the end of the input: there is no `}` to leave out.
      const bodyEnd = tokens[close - 1]?.type === '}' ? close - 1 : close;
      rules.push({ selector, declarations: readDeclarations(tokens.slice(end + 1, bodyEnd), selector, skipped) });
    } else {
      skipped.push(`stray "${serialize(prelude)}"`);
    }
    i = close;
  }
  return { rules, skipped };
}
