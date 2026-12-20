// Runs once when the server starts: a store that is not configured stops the server here with a clear message.
// The library is not loaded here. No request is being handled yet, so Vercel's shared cache cannot be reached: every
// new process would download library.json, and would have nothing to show while Backblaze refuses reads.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { readStoreSource } = await import('./lib/store-source');
  readStoreSource();
}
