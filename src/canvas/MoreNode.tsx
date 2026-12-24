import type { NodeProps } from "@xyflow/react";
import { NodeHandles } from "./NodeHandles";
import { type CardData, moreLabel } from "./toFlow";
import { useReleaseOnUnmount } from "./useReleaseOnUnmount";

/** Renderer for "+N more" pseudo-nodes (kind "more"): a compact dashed card, expanded by a click. */
export function MoreNode({ id, data }: NodeProps) {
  useReleaseOnUnmount(id);
  const { node, vertical, handles } = data as CardData;
  const label = moreLabel(node);
  return (
    <div className="vw-more" data-kind="more">
      <NodeHandles vertical={vertical} handles={handles} />
      {label}
    </div>
  );
}
