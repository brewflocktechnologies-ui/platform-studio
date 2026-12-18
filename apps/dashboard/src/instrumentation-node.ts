/**
 * Validates the configuration when the server starts (see server/startup.ts). On any
 * problem the process exits instead of serving: Next would otherwise keep running and
 * answer every request with a 500, or worse, run an unsafe configuration.
 */
import { validateStartup } from './server/startup';

export async function checkStartup(): Promise<void> {
  try {
    await validateStartup(process.env);
  } catch (error) {
    console.error(`[startup] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
