import type { NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import { NodeHandles } from "./NodeHandles";
import type { CardData } from "./toFlow";
import { useReleaseOnUnmount } from "./useReleaseOnUnmount";

/** Default node renderer: color bar, eyebrow, title, summary and a footer of metrics and status. */
export function CardNode({ id, data, selected }: NodeProps) {
  useReleaseOnUnmount(id);
  const { node, color, vertical, handles } = data as CardData;
  const style = color ? ({ "--vw-node-accent": color } as CSSProperties) : undefined;
  return (
    <div
      className="vw-card"
      data-kind={node.kind}
      data-tone={node.tone}
      data-selected={selected}
      style={style}
    >
      <NodeHandles vertical={vertical} handles={handles} />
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
    </div>
  );
}
