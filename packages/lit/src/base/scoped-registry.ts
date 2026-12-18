/**
 * Scoped custom element registry support detection (dependency-free).
 *
 * Native scoped registries (`new CustomElementRegistry()`, `attachShadow({
 * customElementRegistry })`, `registry.initialize()`) are Baseline since
 * Oct 2026: Chrome 146, Safari 26, Firefox 159. Older browsers get unique,
 * unpredictable global aliases instead (see `ScopedElementsMixin`); no polyfill
 * is installed on host pages.
 *
 * Detection constructs a registry: some engines expose `initialize` while the
 * constructor still throws ("Illegal constructor").
 */
let supported: boolean | undefined;

export function hasNativeScopedRegistries(): boolean {
  if (typeof CustomElementRegistry !== 'function' || !('initialize' in CustomElementRegistry.prototype)) return false;
  if (supported === undefined) {
    try {
      new CustomElementRegistry();
      supported = true;
    } catch {
      supported = false;
    }
  }
  return supported;
}
