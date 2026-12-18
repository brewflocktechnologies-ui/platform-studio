/** Server start-up checks (Next instrumentation); the Node-only work is in instrumentation-node.ts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') await (await import('./instrumentation-node')).checkStartup();
}
