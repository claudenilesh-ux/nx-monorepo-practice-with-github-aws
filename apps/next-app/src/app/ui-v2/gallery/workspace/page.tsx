import { requireV2Preview } from '../../preview-gate';
import WorkspaceFixture from './workspace-fixture';

export default async function WorkspaceFixturePage() {
  await requireV2Preview();
  return <WorkspaceFixture />;
}
