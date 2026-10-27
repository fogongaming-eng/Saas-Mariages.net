export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startBackgroundDaemon } = await import('./lib/workers/background-daemon');
    startBackgroundDaemon();
  }
}
