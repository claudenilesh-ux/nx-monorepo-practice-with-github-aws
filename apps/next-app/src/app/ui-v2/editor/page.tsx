import { requireV2Preview } from '../preview-gate';

export default async function UiV2EditorPage() {
  await requireV2Preview();
  return null;
}
