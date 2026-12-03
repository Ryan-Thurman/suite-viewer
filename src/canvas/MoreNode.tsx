import { Handle, type NodeProps, Position } from "@xyflow/react";
import type { CardData } from "./toFlow";

/** Renderer for "+N more" pseudo-nodes (kind "more"): a compact dashed card, expanded by a click. */
export function MoreNode({ data }: NodeProps) {
  const { node, vertical } = data as CardData;
  const label = node.title || `+${node.moreOf?.length ?? 0} more`;
  return (
    <div className="vw-more" data-kind="more">
      <Handle
        type="target"
        position={vertical ? Position.Top : Position.Left}
        isConnectable={false}
      />
      {label}
      <Handle
        type="source"
        position={vertical ? Position.Bottom : Position.Right}
        isConnectable={false}
      />
    </div>
  );
}
