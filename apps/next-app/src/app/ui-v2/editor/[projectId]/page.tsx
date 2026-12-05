import { requireV2Preview } from '../../preview-gate';

export default async function UiV2ProjectPage() {
  await requireV2Preview();
  return null;
}
