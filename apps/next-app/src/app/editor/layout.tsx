import { auth } from '@clerk/nextjs/server';
import { canvasV2Rollout } from '../ui-v2/preview-gate';
import EditorRoute from './editor-route';

export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  await auth.protect();
  // V2.03D R3.7: under the rollout the page redirects; the V1 editor (React Flow) is never rendered
  if (canvasV2Rollout()) return <>{children}</>;
  return <><EditorRoute />{children}</>;
}
