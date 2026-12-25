/** Plain HTTP is accepted only to loopback, and only for the exact internal path (no credentials, query or fragment). */
export function assertLoopbackUrl(value: string, path: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password ||
      url.pathname !== path || value.includes('?') || value.includes('#')) throw new Error('Invalid access endpoint');
  return url;
}

// The same shape @clerk/shared's isPublishableKey accepts; its subpath has no types under this module resolution.
export const isPublishableKey = (value: string) => /^pk_(test|live)_[A-Za-z0-9+/=]+$/.test(value) && Buffer.from(value.slice(8), 'base64').toString().endsWith('$');

/**
 * The public one-server release: ARCHLOOM_RELEASE=live, set only by `tools/dev-archloom.cjs --live`. Every service still
 * listens on loopback behind one web server, so the loopback, database and Kafka guards stay as they are; what changes is
 * who may sign in and from where. Live needs production Clerk keys, one public https origin and NODE_ENV=production.
 * Unset: false, and each service keeps its own local rules. Any other value stops startup. Errors never echo a value.
 */
export function liveRelease(env: NodeJS.ProcessEnv, clerk: { publishableKey: string; secretKey: string; origin: string }): boolean {
  if (!env.ARCHLOOM_RELEASE) return false;
  if (env.ARCHLOOM_RELEASE !== 'live') throw new Error('Invalid ARCHLOOM_RELEASE');
  if (env.NODE_ENV !== 'production' || env.RUN_DATABASE_TESTS !== undefined) throw new Error('A live release needs NODE_ENV=production and no test mode');
  if (!clerk.publishableKey.startsWith('pk_live_') || !clerk.secretKey.startsWith('sk_live_')) throw new Error('A live release needs Clerk production keys');
  if (!isPublicOrigin(clerk.origin)) throw new Error('A live release needs a public https origin');
  return true;
}
/** Exactly `https://name.tld`: no port, path, loopback name or bare IP address. */
export const isPublicOrigin = (value: string) => /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(value) && !/\.(?:localhost|local|test|internal)$/.test(value);
