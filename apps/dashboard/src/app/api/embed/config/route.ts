import { createWidgetConfigApi } from '../../../../server/embed/widget-config';
import { repository, tenantRegistry } from '../../../../server/storage';

/**
 * The chat widget settings of one design system (`?system=<id>`), read by the loader on every page load. Public:
 * no tenant secret is involved, and the Studio's saved settings are the only source. See server/embed/widget-config.ts.
 */
export const dynamic = 'force-dynamic';

const api = createWidgetConfigApi({ tenants: tenantRegistry, repository });

export const GET = (request: Request) => api.respond(request);
