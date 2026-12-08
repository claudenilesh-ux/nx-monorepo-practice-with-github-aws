/** Plain HTTP is accepted only to loopback, and only for the exact internal path (no credentials, query or fragment). */
export function assertLoopbackUrl(value: string, path: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password ||
      url.pathname !== path || value.includes('?') || value.includes('#')) throw new Error('Invalid access endpoint');
  return url;
}

// The same shape @clerk/shared's isPublishableKey accepts; its subpath has no types under this module resolution.
export const isPublishableKey = (value: string) => /^pk_(test|live)_[A-Za-z0-9+/=]+$/.test(value) && Buffer.from(value.slice(8), 'base64').toString().endsWith('$');
