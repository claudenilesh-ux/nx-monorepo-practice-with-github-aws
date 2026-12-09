import EditorRoute from '../../editor/editor-route';
import { canvasDocument, requireV2Preview } from '../preview-gate';

export default async function UiV2EditorLayout({ children }: { children: React.ReactNode }) {
  await requireV2Preview();
  return <><EditorRoute ui="v2" canvas={canvasDocument()} />{children}</>;
}
