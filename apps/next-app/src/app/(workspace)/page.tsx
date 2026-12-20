import { redirect } from 'next/navigation';
import { canvasV2Rollout, v2Preview } from '../ui-v2/preview-gate';

// The projects workspace (the layout renders it). Signed-out visitors are sent to /sign-in by the layout.
export default function Home() {
  if (!v2Preview() && !canvasV2Rollout()) redirect('/editor');
  return null;
}
