import { Handle, type NodeProps, Position } from "@xyflow/react";
import type { CSSProperties } from "react";
import type { CardData } from "./toFlow";

/** Default node renderer: color bar, eyebrow, title, summary and a footer of metrics and status. */
export function CardNode({ data, selected }: NodeProps) {
  const { node, color, vertical } = data as CardData;
  const style = color ? ({ "--vw-node-accent": color } as CSSProperties) : undefined;
  return (
    <div
      className="vw-card"
      data-kind={node.kind}
      data-tone={node.tone}
      data-selected={selected}
      style={style}
    >
      <Handle
        type="target"
        position={vertical ? Position.Top : Position.Left}
        isConnectable={false}
      />
      {node.subtitle && <div className="vw-card-eyebrow">{node.subtitle}</div>}
      <div className="vw-card-title">{node.title}</div>
      {node.summary && <div className="vw-card-summary">{node.summary}</div>}
      <div className="vw-card-foot">
        {node.status && (
          <span className="vw-pill" data-level={node.status.level}>
            {node.status.label ?? node.status.level}
          </span>
        )}
        {node.metrics?.map((m) => (
          <span key={m.key}>
            {m.label} {m.value}
            {m.unit ?? ""}
          </span>
        ))}
      </div>
      <Handle
        type="source"
        position={vertical ? Position.Bottom : Position.Right}
        isConnectable={false}
      />
    </div>
  );
}
