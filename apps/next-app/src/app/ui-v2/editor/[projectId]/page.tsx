import { redirect } from 'next/navigation';
import { canvasV2Path, requireCanvasV2, type Query } from '../../preview-gate';

// The old address of a project: a temporary (307) redirect to /p/<projectId>, query kept.
export default async function UiV2ProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Query> }) {
  await requireCanvasV2();
  redirect(canvasV2Path((await params).projectId, await searchParams));
}
