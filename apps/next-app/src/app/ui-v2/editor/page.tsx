import { redirect } from 'next/navigation';
import { canvasV2Path, requireCanvasV2, type Query } from '../preview-gate';

// The old address of the projects workspace: a temporary (307) redirect to /, query kept.
export default async function UiV2EditorPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireCanvasV2();
  redirect(canvasV2Path(undefined, await searchParams));
}
