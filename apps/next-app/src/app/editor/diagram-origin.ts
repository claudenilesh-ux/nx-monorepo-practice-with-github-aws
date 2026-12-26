const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The Diagram Service origin, or null when persistence is off. Off unless NEXT_PUBLIC_DIAGRAM_PERSISTENCE names a profile,
 * with Clerk development keys and loopback http origins only. isolated-test: never the development ports 3001 and 3003.
 * local-development (13.07, set only by the launcher after its preflight): exactly the development pair 3001 and 3003.
 * live (the public release, set at build time by deploy/build.sh): Clerk production keys and one public https origin for
 * everything, because the web server in front sends each path to its service.
 * trial: the same with Clerk development keys, for the small trial before there is an own domain.
 * This only avoids accidents; the services enforce the real boundary.
 */
export function diagramOrigin(): string | null {
  const mode = process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
  if (mode === 'live' || mode === 'trial') {
    const origin = process.env.NEXT_PUBLIC_DIAGRAM_API_URL ?? '';
    return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin) && origin === process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith(mode === 'live' ? 'pk_live_' : 'pk_test_') ? origin : null;
  }
  if (mode !== 'isolated-test' && mode !== 'local-development') return null;
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')) return null;
  const diagram = process.env.NEXT_PUBLIC_DIAGRAM_API_URL ?? '';
  const bound = (origin: string, developmentPort: string) => {
    try {
      const url = new URL(origin);
      return url.protocol === 'http:' && LOOPBACK.includes(url.hostname) && url.origin === origin && (mode === 'local-development') === (url.port === developmentPort);
    } catch { return false; }
  };
  return bound(diagram, '3003') && bound(process.env.NEXT_PUBLIC_API_URL ?? '', '3001') && diagram !== process.env.NEXT_PUBLIC_API_URL ? diagram : null;
}
