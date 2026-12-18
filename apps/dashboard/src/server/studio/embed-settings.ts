/**
 * A tenant's embed settings, managed in its Studio: the exact origins its chat may
 * run on, and the secrets its backend mints embed tokens with. A secret is shown
 * once, when it is issued; only its SHA-256 is stored. Several keys can be active,
 * so a tenant rotates by issuing a new key, deploying it, then revoking the old one.
 * Every change is a locked, atomic read-modify-write in the Studio repository.
 */
import { randomBytes } from 'node:crypto';
import { embedAttributes, type EmbedWidget } from '@ds/embed/config';
import { isValidOrigin } from '@ds/embed/origin';
import { generateTenantSecret, hashTenantSecret } from '@ds/embed-auth';
import { isVariantOf, type Tenant } from '../../tenants';
import type { EmbedSettings, StudioRepository } from './repository';
import { StudioError } from './studio';

export const MAX_EMBED_ORIGINS = 20;
export const MAX_EMBED_KEYS = 5;

/** Whether `systemId` is the tenant's own (default) design system, not one of its variants. */
export const isOwnSystem = (tenant: Tenant, systemId: string): boolean => systemId === tenant.id || systemId === tenant.systemId;

/** The variant whose widget settings `systemId` names, or undefined for the tenant's own (default) system. */
const variantOf = (tenant: Tenant, systemId: string): string | undefined => (isOwnSystem(tenant, systemId) ? undefined : systemId);

/**
 * The chat widget settings of one of the tenant's design systems: a variant's own once saved (`own`), else the
 * default system's, which a variant starts from (`own` false: inherited until the variant is saved on its own).
 */
export function systemWidget(settings: EmbedSettings, tenant: Tenant, systemId: string): { widget?: EmbedWidget; own: boolean } {
  const variant = variantOf(tenant, systemId);
  if (!variant) return { widget: settings.widget, own: true };
  const widget = settings.systemWidgets?.[variant];
  return widget ? { widget, own: true } : { widget: settings.widget, own: false };
}

/** `systemWidgets` without `variant`'s entry (and without the map once it is empty). */
function withoutSystemWidget(current: EmbedSettings, variant: string): EmbedSettings {
  const { systemWidgets, ...rest } = current;
  const others = Object.entries(systemWidgets ?? {}).filter(([id]) => id !== variant);
  return others.length ? { ...rest, systemWidgets: Object.fromEntries(others) } : rest;
}

export interface EmbedSettingsServiceOptions {
  repository: Pick<StudioRepository, 'getEmbedSettings' | 'updateEmbedSettings'>;
  /** Accept http://localhost origins (development and e2e only). */
  allowLocalhost: boolean;
  now?: () => Date;
  generateSecret?: () => string;
}

export function createEmbedSettingsService({ repository, allowLocalhost, now = () => new Date(), generateSecret = generateTenantSecret }: EmbedSettingsServiceOptions) {
  const update = (tenant: Tenant, change: (current: EmbedSettings) => EmbedSettings) => repository.updateEmbedSettings(tenant.id, change);
  /** The default system's widget customisation dropped; origins, keys and the variants' own customisations are kept. */
  const withoutWidget = (current: EmbedSettings): EmbedSettings => {
    const next = { ...current };
    delete next.widget;
    return next;
  };
  /** The variant `systemId` names (a published one of the tenant's), or undefined for the tenant's own system. */
  const widgetVariant = (tenant: Tenant, systemId: string): string | undefined => {
    const variant = variantOf(tenant, systemId);
    if (variant && !(isVariantOf(tenant.id, variant) && tenant.systems.includes(variant))) {
      throw new StudioError(`${variant} is not a published design system of ${tenant.name}: publish it first, then customise its chat widget.`);
    }
    return variant;
  };

  return {
    get: (tenant: Tenant) => repository.getEmbedSettings(tenant.id),

    async addOrigin(tenant: Tenant, origin: string): Promise<void> {
      if (!isValidOrigin(origin, { allowLocalhost })) {
        throw new StudioError(`${origin} is not an exact origin such as https://shop.example.com${allowLocalhost ? ' (or http://localhost:<port> in development)' : ''}.`);
      }
      await update(tenant, (current) => {
        if (current.allowedOrigins.includes(origin)) throw new StudioError(`${origin} is already allowed.`);
        if (current.allowedOrigins.length >= MAX_EMBED_ORIGINS) throw new StudioError(`At most ${MAX_EMBED_ORIGINS} origins can be allowed.`);
        return { ...current, allowedOrigins: [...current.allowedOrigins, origin] };
      });
    },

    async removeOrigin(tenant: Tenant, origin: string): Promise<void> {
      await update(tenant, (current) => {
        if (!current.allowedOrigins.includes(origin)) throw new StudioError(`${origin} is not an allowed origin.`);
        return { ...current, allowedOrigins: current.allowedOrigins.filter((o) => o !== origin) };
      });
    },

    /** A new secret: returned once, never stored (only its hash is). */
    async issueKey(tenant: Tenant): Promise<{ id: string; secret: string }> {
      const at = now();
      const id = `key-${at.toISOString().slice(0, 10).replaceAll('-', '')}-${randomBytes(4).toString('hex')}`;
      const secret = generateSecret();
      await update(tenant, (current) => {
        if (current.keys.length >= MAX_EMBED_KEYS) throw new StudioError(`At most ${MAX_EMBED_KEYS} keys can be active. Revoke one first.`);
        return { ...current, keys: [...current.keys, { id, sha256: hashTenantSecret(secret), createdAt: at.toISOString() }] };
      });
      return { id, secret };
    },

    /**
     * Stores the chat widget's customisation of one design system (default: the tenant's own). The default's settings
     * equal to the built-in defaults are stored as none; a variant's are always stored, so they stop following the default's.
     */
    async saveWidget(tenant: Tenant, widget: EmbedWidget, systemId = tenant.systemId): Promise<void> {
      const variant = widgetVariant(tenant, systemId);
      await update(tenant, (current) => {
        if (variant) return { ...current, systemWidgets: { ...current.systemWidgets, [variant]: widget }, widgetSaved: true };
        return { ...(embedAttributes(widget).length ? { ...withoutWidget(current), widget } : withoutWidget(current)), widgetSaved: true };
      });
    },

    /**
     * The tenant's own system back to the built-in defaults, or a variant back to following the default's settings.
     * Origins, keys and the other systems' customisations are kept.
     */
    async resetWidget(tenant: Tenant, systemId = tenant.systemId): Promise<void> {
      const variant = variantOf(tenant, systemId);
      await update(tenant, (current) => ({ ...(variant ? withoutSystemWidget(current, variant) : withoutWidget(current)), widgetSaved: true }));
    },

    async revokeKey(tenant: Tenant, keyId: string): Promise<void> {
      await update(tenant, (current) => {
        if (!current.keys.some((k) => k.id === keyId)) throw new StudioError(`There is no active key ${keyId}.`);
        return { ...current, keys: current.keys.filter((k) => k.id !== keyId) };
      });
    },
  };
}

export type EmbedSettingsService = ReturnType<typeof createEmbedSettingsService>;
