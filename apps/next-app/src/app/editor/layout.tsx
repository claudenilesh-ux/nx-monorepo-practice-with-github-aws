import { auth } from '@clerk/nextjs/server';
import { authoringTools, canvasDocument, canvasV2Rollout } from '../ui-v2/preview-gate';
import EditorRoute from './editor-route';

export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  await auth.protect();
  // V2.03D R3.7: under the rollout the page redirects to /ui-v2/editor
  if (canvasV2Rollout()) return <>{children}</>;
  // R4.4: switch off, /editor shows the same Canvas V2 workspace (React Flow is removed); its links stay under /editor
  return <><EditorRoute canvas={canvasDocument()} authoring={authoringTools()} />{children}</>;
}
