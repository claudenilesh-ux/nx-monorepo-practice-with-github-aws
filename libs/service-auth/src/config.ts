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
 * ARCHLOOM_RELEASE=trial (`--trial`) is the same release for a few invited people before there is an own domain: every rule
 * holds, but the keys must be Clerk development keys, because Clerk gives production keys only to a domain you own.
 * Unset: false, and each service keeps its own local rules. Any other value stops startup. Errors never echo a value.
 */
export function liveRelease(env: NodeJS.ProcessEnv, clerk: { publishableKey: string; secretKey: string; origin: string }): boolean {
  if (!env.ARCHLOOM_RELEASE) return false;
  if (env.ARCHLOOM_RELEASE !== 'live' && env.ARCHLOOM_RELEASE !== 'trial') throw new Error('Invalid ARCHLOOM_RELEASE');
  if (env.NODE_ENV !== 'production' || env.RUN_DATABASE_TESTS !== undefined) throw new Error('A live release needs NODE_ENV=production and no test mode');
  const [kind, name] = env.ARCHLOOM_RELEASE === 'live' ? ['live', 'production'] : ['test', 'development'];
  if (!clerk.publishableKey.startsWith(`pk_${kind}_`) || !clerk.secretKey.startsWith(`sk_${kind}_`)) throw new Error(`A ${env.ARCHLOOM_RELEASE} release needs Clerk ${name} keys`);
  if (!isPublicOrigin(clerk.origin)) throw new Error('A live release needs a public https origin');
  return true;
}
/** Exactly `https://name.tld`: no port, path, loopback name or bare IP address. */
export const isPublicOrigin = (value: string) => /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(value) && !/\.(?:localhost|local|test|internal)$/.test(value);
