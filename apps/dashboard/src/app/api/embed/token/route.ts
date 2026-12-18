import { embedApi } from '../../../../server/embed/platform';

/** Tenant backend → embed JWT (server to server, `Authorization: Bearer <tenant secret>`). Not behind the Studio gate. */
export const POST = async (request: Request) => (await embedApi()).token(request);
