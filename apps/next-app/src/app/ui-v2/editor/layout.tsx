import EditorRoute from '../../editor/editor-route';
import { authoringTools, canvasDocument, requireCanvasV2 } from '../preview-gate';

export default async function UiV2EditorLayout({ children }: { children: React.ReactNode }) {
  await requireCanvasV2();
  return <><EditorRoute ui="v2" canvas={canvasDocument()} authoring={authoringTools()} />{children}</>;
}
