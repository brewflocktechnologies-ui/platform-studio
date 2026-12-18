import { createEmbedKeySet, generateEmbedSigningKey, hashTenantSecret, type EmbedTenant } from '../src';

export const ISSUER = 'https://platform.test';
export const HOST = 'https://shop.acme.test';
export const OTHER_ALLOWED = 'https://help.acme.test';
export const ACME_SECRET = 'acme-secret-0123456789abcdefghijklmnopqrstuv';

export const acme: EmbedTenant = {
  tenantId: 'acme',
  systemId: 'acme',
  allowedOrigins: [HOST, OTHER_ALLOWED],
  keys: [{ id: 'acme-1', sha256: hashTenantSecret(ACME_SECRET) }],
};

export const globex: EmbedTenant = {
  tenantId: 'globex',
  systemId: 'globex',
  allowedOrigins: [HOST],
  keys: [{ id: 'globex-1', sha256: hashTenantSecret('globex-secret') }],
};

export async function keySet(kid = 'k1', additional: Awaited<ReturnType<typeof generateEmbedSigningKey>>['privateJwk'][] = []) {
  const { privateJwk } = await generateEmbedSigningKey(kid);
  return { privateJwk, keys: await createEmbedKeySet(privateJwk, additional) };
}
