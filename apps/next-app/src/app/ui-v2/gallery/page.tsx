import { requireV2Preview } from '../preview-gate';
import Gallery from './gallery';

export default async function GalleryPage() {
  await requireV2Preview();
  return <Gallery />;
}
