import { Handle, Position } from "@xyflow/react";
import type { CardData } from "./toFlow";

/**
 * Connection points of a card. Without `handles` (every layout but the lane ones) it renders the
 * default pair that follows the flow axis. Lane layouts list the handles their edges need, each
 * with a stable id (`source-bottom`, `target-top`, ...; see `positionToHandleId`).
 */
export function NodeHandles({ vertical, handles }: Pick<CardData, "vertical" | "handles">) {
  if (!handles)
    return (
      <>
        <Handle
          type="target"
          position={vertical ? Position.Top : Position.Left}
          isConnectable={false}
        />
        <Handle
          type="source"
          position={vertical ? Position.Bottom : Position.Right}
          isConnectable={false}
        />
      </>
    );
  return (
    <>
      {handles.map((h) => (
        <Handle key={h.id} id={h.id} type={h.type} position={h.position} isConnectable={false} />
      ))}
    </>
  );
}
