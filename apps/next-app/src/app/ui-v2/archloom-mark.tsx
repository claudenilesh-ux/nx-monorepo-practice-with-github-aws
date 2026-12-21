// The ARCHLOOM mark (option A "Arch Weft", UI-23 V02, developer decision 2026-12-20), drawn from design-tokens' mark.
import { tokens } from "@nx-learning/design-tokens";

export function ArchloomMark({ size = 32, className }: { size?: number; className?: string }) {
  const m = tokens.mark;
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${m.box} ${m.box}`} aria-hidden="true" focusable="false">
      <rect width={m.box} height={m.box} rx={m.tileRadius} fill={m.ink} />
      <g fill="none" strokeLinejoin="round">
        <path d={m.arch} stroke={m.warp} strokeWidth={m.width} strokeLinecap="round" />
        <path d={m.gap} stroke={m.ink} strokeWidth={m.gapWidth} />
        {m.weftPaths.map((d) => <path key={d} d={d} stroke={m.weft} strokeWidth={m.width} strokeLinecap="round" />)}
      </g>
    </svg>
  );
}
