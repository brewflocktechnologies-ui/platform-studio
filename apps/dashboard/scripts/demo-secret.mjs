/**
 * A new secret for the demo tenant: writes its SHA-256 into demo-data (commit that file) and prints the secret, alone,
 * to stdout, to be piped into the host's environment:
 *   node apps/dashboard/scripts/demo-secret.mjs | npx vercel env add DEMO_TENANT_SECRET production
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../demo-data/studio/embed/google.json', import.meta.url);
const secret = randomBytes(32).toString('base64url');
const settings = JSON.parse(readFileSync(file, 'utf8'));
settings.keys = [{ id: 'demo-key', sha256: createHash('sha256').update(secret, 'utf8').digest('base64url'), createdAt: new Date().toISOString() }];
writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
console.error('Demo key hash saved to demo-data/studio/embed/google.json. Commit and push that file.');
process.stdout.write(secret);
