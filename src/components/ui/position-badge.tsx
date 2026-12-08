import { Position } from "@/lib/types";
import { positionBadgeClasses, positionLabel } from "@/lib/format";

export function PositionBadge({
  position,
  compact = false,
}: {
  position: Position;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded border font-semibold tracking-wide ${positionBadgeClasses(
        position
      )} ${compact ? "px-1.5 py-0.5 text-[10px] leading-none" : "px-2 py-0.5 text-[11px] leading-none"}`}
    >
      {positionLabel(position)}
    </span>
  );
}
