/**
 * Pre-paint bootstrap (no imports: safe to load from vite.config or a server).
 *
 * Returns a tiny script to inline in <head>. Before first paint it reads the
 * stored `{ system, mode }`, resolves "system" via prefers-color-scheme, and sets
 * data-ds-system / data-ds-mode + color-scheme on <html>. Paired with the
 * design system's tokens.css, the first frame already has the right tokens.
 *
 * `knownSystems` (optional) guards against a stale stored id that no longer exists.
 */
const DEFAULT_COLOR_MODE = { system: 'default', mode: 'system' };

export function colorModeInitScript(
  storageKey: string,
  defaults: { system: string; mode: string } = DEFAULT_COLOR_MODE,
  knownSystems?: string[],
): string {
  const key = JSON.stringify(storageKey);
  const d = JSON.stringify(defaults);
  const known = JSON.stringify(knownSystems ?? null);
  return `(function(){try{var d=${d},k=${known},s={};try{s=JSON.parse(localStorage.getItem(${key})||'{}')||{}}catch(e){}
var id=typeof s.system==='string'&&(!k||k.indexOf(s.system)>-1)?s.system:d.system;
var p=s.mode==='light'||s.mode==='dark'||s.mode==='system'?s.mode:d.mode,m=p==='system'?(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p;
var h=document.documentElement;h.setAttribute('data-ds-system',id);h.setAttribute('data-ds-mode',m);h.style.colorScheme=m;}catch(e){}})();`;
}
