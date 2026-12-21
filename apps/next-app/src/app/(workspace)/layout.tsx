import { auth } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import EditorRoute from '../editor/editor-route';
import { authoringTools, canvasDocument, canvasV2Rollout, v2Preview } from '../ui-v2/preview-gate';
import { V2Theme } from '../ui-v2/theme';
import { THEME_COOKIE, readTheme } from '../ui-v2/theme-cookie';
import '../ui-v2/theme.scss';
import '../ui-v2/v2.css';

// Simple routes: the workspace lives at / (projects) and /p/<projectId> (one project). One layout for both, so the
// workspace stays mounted when a project opens or closes. With Canvas V2 off, the pages send people to /editor.
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  await auth.protect();
  if (!v2Preview() && !canvasV2Rollout()) return <>{children}</>;
  return (
    <V2Theme initial={readTheme((await cookies()).get(THEME_COOKIE)?.value)}>
      <EditorRoute ui="v2" canvas={canvasDocument()} authoring={authoringTools()} />
      {children}
    </V2Theme>
  );
}
