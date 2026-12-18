/** React bindings for the token engine (`@ds/engine/react`). */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  colorModeList,
  type CanonicalTokenMap,
  type ColorMode,
  type ColorModeMeta,
  type ColorModePreference,
  type DesignSystem,
} from '@brewflocktechnologies-ui/design-tokens';
import {
  applySelection,
  applyTokens,
  getSystemMode,
  readSelection,
  resolveMode,
  resolveTokens,
  watchSystemMode,
  writeSelection,
} from '@brewflocktechnologies-ui/design-tokens/runtime';
import { serializeModeCookie } from './next';

export interface DesignSystemContextValue {
  /** The selected design system (data: manifest + tokens). */
  system: DesignSystem;
  /** The mode actually rendered (system preference resolved). */
  mode: ColorMode;
  /** What the user chose: light, dark or system. */
  modePreference: ColorModePreference;
  /**
   * Selects a design system. Pass an updater (`(current) => next`) when the next id
   * depends on the current one: it sees updates made earlier in the same tick,
   * before React re-renders, so composed changes never read a stale id.
   */
  setSystem: (next: string | ((current: string) => string)) => void;
  setModePreference: (mode: ColorModePreference) => void;
  /** Resolved canonical tokens for the current system and mode. */
  tokens: CanonicalTokenMap;
  systems: DesignSystem[];
  modes: ColorModeMeta[];
}

const DesignSystemContext = createContext<DesignSystemContextValue | null>(null);

export interface DesignSystemProviderProps {
  /** Initial (uncontrolled) or current (controlled) design-system id. Defaults to `default`. */
  system?: string;
  /** Initial (uncontrolled) or current (controlled) colour-mode preference. Defaults to `system`. */
  mode?: ColorModePreference;
  onSystemChange?: (id: string) => void;
  onModeChange?: (mode: ColorModePreference) => void;
  /** Design systems that can be selected (e.g. `builtInSystems` from `@ds/tokens/catalog`, or loaded from the store). */
  systems: DesignSystem[];
  /**
   * `document`: attributes go on <html>; the page's tokens.css supplies values (apps).
   * `local`: attributes and inline tokens go on a wrapping <div class="ds-root"> (Storybook, previews).
   */
  scope?: 'document' | 'local';
  /** Write tokens inline on the target. Defaults to true for `local`, false for `document`. */
  inlineTokens?: boolean;
  /**
   * Persist `{ system, mode }` to localStorage under this key (document scope, client-rendered apps).
   * Server-rendered apps pass `system`/`mode` from the request (cookie) instead.
   */
  storageKey?: string;
  children: ReactNode;
}

/**
 * Tracks the OS colour scheme live, so `system` follows changes without reload.
 * The server snapshot is `light`; React reconciles after hydration without a mismatch.
 */
export function useSystemColorMode(): ColorMode {
  return useSyncExternalStore(watchSystemMode, getSystemMode, () => 'light');
}

export function DesignSystemProvider({
  system: systemProp,
  mode: modeProp,
  onSystemChange,
  onModeChange,
  systems,
  scope = 'document',
  inlineTokens = scope === 'local',
  storageKey,
  children,
}: Readonly<DesignSystemProviderProps>) {
  const byId = useMemo(() => new Map(systems.map((s) => [s.manifest.id, s])), [systems]);
  const stored = useMemo(() => (storageKey ? readSelection(storageKey, (id) => byId.has(id)) : {}), [storageKey, byId]);
  const [systemState, setSystemState] = useState<string>(systemProp ?? stored.system ?? 'default');
  const [modeState, setModeState] = useState<ColorModePreference>(modeProp ?? stored.mode ?? 'system');
  const systemMode = useSystemColorMode();

  // Controlled props win when supplied.
  const systemId = systemProp ?? systemState;
  const modePreference = modeProp ?? modeState;
  const mode = resolveMode(modePreference, systemMode);
  const system = byId.get(systemId) ?? byId.get('default') ?? systems[0];
  if (!system) throw new Error('DesignSystemProvider needs at least one design system');
  useEffect(() => {
    if (system.manifest.id !== systemId) console.warn(`[ds] unknown design system "${systemId}"; showing "${system.manifest.id}"`);
  }, [system, systemId]);

  // The latest requested id: synced after each commit and updated synchronously by
  // setSystem, so updaters called twice in one tick compose instead of racing.
  const latestSystemId = useRef(systemId);
  useLayoutEffect(() => {
    latestSystemId.current = systemId;
  }, [systemId]);

  const setSystem = useCallback(
    (next: string | ((current: string) => string)) => {
      const id = typeof next === 'function' ? next(latestSystemId.current) : next;
      latestSystemId.current = id;
      setSystemState(id);
      onSystemChange?.(id);
    },
    [onSystemChange],
  );
  const setModePreference = useCallback(
    (next: ColorModePreference) => {
      setModeState(next);
      onModeChange?.(next);
    },
    [onModeChange],
  );

  const tokens = useMemo(() => resolveTokens(system, mode), [system, mode]);
  const localRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = scope === 'document' ? document.documentElement : localRef.current;
    if (!target) return;
    applySelection(target, system.manifest.id, mode);
    if (inlineTokens) applyTokens(target, tokens);
  }, [scope, inlineTokens, system, mode, tokens]);

  useLayoutEffect(() => {
    if (storageKey && scope === 'document') writeSelection(storageKey, { system: system.manifest.id, mode: modePreference });
  }, [storageKey, scope, system, modePreference]);

  const value = useMemo<DesignSystemContextValue>(
    () => ({ system, mode, modePreference, setSystem, setModePreference, tokens, systems, modes: colorModeList }),
    [system, mode, modePreference, setSystem, setModePreference, tokens, systems],
  );

  return (
    <DesignSystemContext.Provider value={value}>
      {scope === 'local' ? (
        <div ref={localRef} className="ds-root">
          {children}
        </div>
      ) : (
        children
      )}
    </DesignSystemContext.Provider>
  );
}

export function useDesignSystem(): DesignSystemContextValue {
  const ctx = useContext(DesignSystemContext);
  if (!ctx) throw new Error('useDesignSystem must be used inside <DesignSystemProvider>');
  return ctx;
}

// ---------------------------------------------------------------------------
// Cookie-backed colour mode (server-rendered apps)
// ---------------------------------------------------------------------------

export interface ColorModeContextValue {
  /** What the user chose: light, dark or system. */
  preference: ColorModePreference;
  setPreference: (preference: ColorModePreference) => void;
}

const ColorModeContext = createContext<ColorModeContextValue | null>(null);

export interface ColorModeProviderProps {
  /** The design system the server rendered on <html> (`data-ds-system`). */
  systemId: string;
  /** The preference the server read from the mode cookie (`modeFromCookie`). */
  initialPreference: ColorModePreference;
  children: ReactNode;
}

/**
 * Colour mode for server-rendered apps. The server already rendered the cookie's
 * mode on <html> (and `systemModeScript()` resolved `system` before paint), so this
 * only reacts: it flips `data-ds-mode` / `color-scheme` in a layout effect (before
 * the next paint: no stale frame, no reload), persists the choice in the mode
 * cookie, and follows the OS live while the preference is `system`.
 * The OS scheme is read inside the effect, never from a server snapshot, so
 * hydration can't apply a wrong mode for a frame. Mode only: the design system
 * stays whatever the server selected.
 */
export function ColorModeProvider({ systemId, initialPreference, children }: Readonly<ColorModeProviderProps>) {
  const [preference, setPreference] = useState(initialPreference);

  useLayoutEffect(() => {
    const apply = (osMode: ColorMode = getSystemMode()) =>
      applySelection(document.documentElement, systemId, resolveMode(preference, osMode));
    apply();
    return preference === 'system' ? watchSystemMode(apply) : undefined;
  }, [systemId, preference]);

  const changePreference = useCallback((next: ColorModePreference) => {
    document.cookie = serializeModeCookie(next, { secure: window.location.protocol === 'https:' });
    setPreference(next);
  }, []);

  const value = useMemo(() => ({ preference, setPreference: changePreference }), [preference, changePreference]);
  return <ColorModeContext.Provider value={value}>{children}</ColorModeContext.Provider>;
}

export function useColorMode(): ColorModeContextValue {
  const ctx = useContext(ColorModeContext);
  if (!ctx) throw new Error('useColorMode must be used inside <ColorModeProvider>');
  return ctx;
}
