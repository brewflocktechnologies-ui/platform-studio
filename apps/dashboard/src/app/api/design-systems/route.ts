import { catalogApi } from '../../../server/design-systems';

/**
 * The all-tenants catalogue for the lab and Storybook dev servers (server to server). Needs
 * `Authorization: Bearer <DS_CATALOG_TOKEN>`; 404 when no token is configured; no CORS headers.
 * See server/catalog-api.ts.
 */
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => catalogApi(request);
