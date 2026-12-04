import type { FunctionComponent, HTMLAttributes } from 'react';
import type { IconName } from '@nx-learning/shared-ui';

const IconButton = 'uic-icon-button' as unknown as FunctionComponent<HTMLAttributes<HTMLElement> & { icon: IconName; label: string; pressed?: string; disabled?: boolean }>;

/** Spec 01 layout contract only. Drawing behaviour is Spec 02; the live workspace does not render this yet. */
export const DRAWING_TOOLS = [
  ['mouse-pointer-2', 'Select'], ['hand', 'Pan'], ['rectangle-horizontal', 'Rectangle'], ['square', 'Square'],
  ['circle', 'Circle'], ['ellipse', 'Ellipse'], ['diamond', 'Diamond'], ['slash', 'Line'], ['arrow-up-right', 'Arrow'],
  ['pen', 'Pen'], ['highlighter', 'Marker'], ['type', 'Text'], ['eraser', 'Eraser'],
  ['undo-2', 'Undo'], ['redo-2', 'Redo'], ['image', 'Insert image (not available yet)'],
] as const satisfies readonly (readonly [IconName, string])[];

export function DrawingToolbar({ selected, disabled }: { selected?: IconName; disabled?: boolean }) {
  return <div className="v2-toolbar" role="toolbar" aria-label="Drawing tools">
    {DRAWING_TOOLS.map(([icon, label]) => <IconButton key={icon} icon={icon} label={label} title={label}
      pressed={icon === 'undo-2' || icon === 'redo-2' || icon === 'image' ? undefined : String(icon === selected)} disabled={disabled} />)}
  </div>;
}
