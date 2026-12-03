import type { NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import type { FrameData } from "./toFlow";

/** Group frame: title, child count and a collapse toggle. */
export function FrameNode({ id, data }: NodeProps) {
  const { node, childCount, collapsed, color, onToggle } = data as FrameData;
  const style = color ? ({ "--vw-node-accent": color } as CSSProperties) : undefined;
  return (
    <div className="vw-frame" data-tone={node.tone} data-collapsed={collapsed} style={style}>
      <div className="vw-frame-head">
        <span>{node.title}</span>
        <span className="vw-frame-count">{childCount}</span>
        {onToggle && (
          <button
            type="button"
            className="vw-frame-toggle nodrag"
            aria-expanded={!collapsed}
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${node.title}`}
            onClick={() => onToggle(id)}
          >
            {collapsed ? "+" : "−"}
          </button>
        )}
      </div>
    </div>
  );
}
