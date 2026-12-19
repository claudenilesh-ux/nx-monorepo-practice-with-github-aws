import { redirect } from 'next/navigation';
import { canvasV2Path, canvasV2Rollout, type Query } from '../../ui-v2/preview-gate';

// V2.03D R3.2: under the rollout, /editor/<id> is a temporary (307) redirect to /ui-v2/editor/<id>, query kept
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Query> }) {
  if (canvasV2Rollout()) redirect(canvasV2Path((await params).projectId, await searchParams));
  return null;
}
