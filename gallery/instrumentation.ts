// Runs once when the server starts. Hosted (Backblaze B2), it loads the published library before the first
// request; a store that is not configured stops the server here with a clear message.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { loadLibrary } = await import('./lib/library');
  await loadLibrary();
}
