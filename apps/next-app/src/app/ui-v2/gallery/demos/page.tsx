import { requireV2Preview } from '../../preview-gate';
import Demos from './demos';

export default async function DemosPage() {
  await requireV2Preview();
  return <Demos />;
}
