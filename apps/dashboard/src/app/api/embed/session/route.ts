import { embedApi } from '../../../../server/embed/platform';

/** Panel → session (our origin only, `Authorization: Bearer <JWT>`). Not behind the Studio gate. */
export const POST = async (request: Request) => (await embedApi()).session(request);
