/**
 * Supabase has two doors to the same database.
 * Door 5432 keeps one connection per client, 15 in all: with a few servers awake at the same time, the
 * next visitor gets an error ("max clients reached in session mode"). Door 6543 shares the connections,
 * and is the one made for servers that come and go. The address is changed as plain text, so the
 * password in it stays exactly as it was written.
 */
const SESSION_DOOR = /^(postgres(?:ql)?:\/\/.+@[^/@]+\.pooler\.supabase\.com):5432(\/[^?]*)?(?:\?(.*))?$/;

/** Enough for one server, and many servers still fit. */
const CONNECTIONS_PER_SERVER = 5;

export function sharedConnections(url: string | undefined): string | undefined {
  const parts = url?.trim().match(SESSION_DOOR);
  if (!parts) return url;
  const [, start, path = '/postgres', query = ''] = parts;
  const options = new URLSearchParams(query);
  options.set('pgbouncer', 'true'); // Prisma must not count on finding the same connection again.
  if (!options.has('connection_limit')) options.set('connection_limit', String(CONNECTIONS_PER_SERVER));
  if (!options.has('pool_timeout')) options.set('pool_timeout', '20');
  return `${start}:6543${path}?${options}`;
}
