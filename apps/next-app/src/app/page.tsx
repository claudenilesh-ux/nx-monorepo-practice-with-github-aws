import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { canvasV2Rollout, v2Preview } from './ui-v2/preview-gate';

// C1 (D-9): with the V2 preview on, a signed-in user lands in the creator Studio; /editor stays reachable for recovery.
// V2.03D R3.1: also under the Canvas V2 rollout (then /editor itself redirects to V2).
export default async function Home() {
  const { userId } = await auth();
  return redirect(!userId ? '/sign-in' : v2Preview() || canvasV2Rollout() ? '/ui-v2/editor' : '/editor');
}
