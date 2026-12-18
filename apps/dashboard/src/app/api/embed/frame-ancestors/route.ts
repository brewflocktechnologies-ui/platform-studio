import { respondFrameAncestors } from '../../../../server/embed/frame-ancestors';
import { embedApi } from '../../../../server/embed/platform';

/** Who may frame a system's chat panel: read by the widget's CDN Worker. See server/embed/frame-ancestors.ts. */
export const dynamic = 'force-dynamic';

export const GET = async (request: Request) => respondFrameAncestors(request, async (system) => (await embedApi()).panelFrameAncestors(system));
