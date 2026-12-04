import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';

/**
 * V2 preview gate, called by the layout and by every page: authenticate, then require the server-only flag.
 * Only the exact value `enabled` turns the routes on. This is availability, not authorization:
 * project access stays enforced by the services.
 */
export async function requireV2Preview(): Promise<void> {
  await auth.protect();
  if (process.env.ARCHLOOM_UI_V2_PREVIEW !== 'enabled') notFound();
}
