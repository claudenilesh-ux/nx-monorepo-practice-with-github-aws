import { requireCanvasV2 } from '../../preview-gate';

export default async function UiV2ProjectPage() {
  await requireCanvasV2();
  return null;
}
