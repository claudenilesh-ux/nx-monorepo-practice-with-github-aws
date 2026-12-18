import { redirect } from 'next/navigation';
import { canvasV2Path, canvasV2Rollout, type Query } from '../ui-v2/preview-gate';

// V2.03D R3.2: under the rollout, /editor is a temporary (307) redirect to Canvas V2, query kept
export default async function EditorPage({ searchParams }: { searchParams: Promise<Query> }) {
  if (canvasV2Rollout()) redirect(canvasV2Path(undefined, await searchParams));
  return null;
}
