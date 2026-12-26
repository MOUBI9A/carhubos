/** Runs one time when the server starts: the short texts of every language go into its memory. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./i18n/dict-server')).fillTexts();
}
