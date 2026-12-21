import { redirect } from 'next/navigation';
import { canvasV2Rollout, v2Preview } from '../../../ui-v2/preview-gate';

// One project in the workspace (the layout renders it).
export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  if (!v2Preview() && !canvasV2Rollout()) redirect(`/editor/${encodeURIComponent((await params).projectId)}`);
  return null;
}
