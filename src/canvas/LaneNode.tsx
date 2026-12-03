import type { NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import type { LaneData } from "./toFlow";

/** Lane background with a header: title, muted step count, optional subtitle and a tooltip hint. */
export function LaneNode({ data }: NodeProps) {
  const { lane, count, direction, index, headerSize } = data as LaneData;
  const style = { "--vw-lane-header": `${headerSize}px` } as CSSProperties;
  return (
    <div
      className="vw-lane"
      data-direction={direction}
      data-alt={index % 2 === 1}
      data-lane={lane.id}
      style={style}
    >
      <div className="vw-lane-head" title={lane.hint}>
        <div className="vw-lane-title">
          <span>{lane.title}</span>
          <span className="vw-lane-count">{count}</span>
        </div>
        {lane.subtitle && <div className="vw-lane-subtitle">{lane.subtitle}</div>}
      </div>
    </div>
  );
}
