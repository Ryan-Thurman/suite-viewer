// Modified from uigraph-oss/uigraph (Apache-2.0), https://github.com/uigraph-oss/uigraph
// Upstream file: viewer/src/features/diagram-portal/helpers/auto-layout.ts at commit c95782f.
// Changes: uigraph-specific expected node sizes removed; frames are 'group' nodes. See NOTICE.
import type { Edge, Node } from "@xyflow/react";
import dagre from "dagre";
import { isFrameNode } from "./frame-nodes";

const DEFAULT_NODE_WIDTH = 160;
const DEFAULT_NODE_HEIGHT = 60;

const GROUP_PAD_X = 40;
const GROUP_PAD_TOP = 60;
const GROUP_PAD_BOTTOM = 40;

const OUTER_RANKSEP = 200;
const OUTER_NODESEP = 120;
const INNER_RANKSEP = 150;
const INNER_NODESEP = 90;

const COMPONENT_GAP = 80;

function resolveNodeSize(node: Node): { width: number; height: number } {
  const width = Math.max(
    (typeof node.width === "number" && Number.isFinite(node.width) ? node.width : undefined) ??
      (typeof node.style?.width === "number" ? node.style.width : undefined) ??
      node.measured?.width ??
      DEFAULT_NODE_WIDTH,
    40,
  );

  const height = Math.max(
    (typeof node.height === "number" && Number.isFinite(node.height) ? node.height : undefined) ??
      (typeof node.style?.height === "number" ? node.style.height : undefined) ??
      node.measured?.height ??
      DEFAULT_NODE_HEIGHT,
    20,
  );

  return { width, height };
}

function getAbsoluteBounds(node: Node) {
  const { width, height } = resolveNodeSize(node);
  return {
    left: node.position.x,
    top: node.position.y,
    right: node.position.x + width,
    bottom: node.position.y + height,
  };
}

function normalizeParentIds(nodes: Node[]): Node[] {
  const groups = nodes.filter((n) => isFrameNode(n) && !n.parentId);
  if (groups.length === 0) return nodes;

  const result = [...nodes];

  for (let i = 0; i < result.length; i++) {
    const node = result[i];
    if (isFrameNode(node) || node.parentId) continue;

    const nodeBounds = getAbsoluteBounds(node);

    const containingGroup = groups
      .filter((g) => {
        const gb = getAbsoluteBounds(g);
        return (
          nodeBounds.left >= gb.left &&
          nodeBounds.right <= gb.right &&
          nodeBounds.top >= gb.top &&
          nodeBounds.bottom <= gb.bottom
        );
      })
      .sort((a, b) => {
        const sa = resolveNodeSize(a);
        const sb = resolveNodeSize(b);
        return sa.width * sa.height - sb.width * sb.height;
      })[0];

    if (!containingGroup) continue;

    result[i] = {
      ...node,
      parentId: containingGroup.id,
      position: {
        x: node.position.x - containingGroup.position.x,
        y: node.position.y - containingGroup.position.y,
      },
    };

    const groupIdx = result.findIndex((n) => n.id === containingGroup.id);
    if (groupIdx >= 0) {
      const existing = Array.isArray(result[groupIdx].data?.childNodes)
        ? (result[groupIdx].data.childNodes as string[])
        : [];
      if (!existing.includes(node.id)) {
        result[groupIdx] = {
          ...result[groupIdx],
          data: {
            ...result[groupIdx].data,
            childNodes: [...existing, node.id],
          },
        };
      }
    }
  }

  return result;
}

function layoutGroupChildren(
  group: Node,
  children: Node[],
  internalEdges: Edge[],
  direction: "LR" | "TB",
): { children: Node[]; groupWidth: number; groupHeight: number } {
  if (children.length === 0) {
    const { width, height } = resolveNodeSize(group);
    return { children: [], groupWidth: width, groupHeight: height };
  }

  if (children.length === 1) {
    const { width: cw, height: ch } = resolveNodeSize(children[0]);
    return {
      children: [
        {
          ...children[0],
          position: { x: GROUP_PAD_X, y: GROUP_PAD_TOP },
        },
      ],
      groupWidth: cw + GROUP_PAD_X * 2,
      groupHeight: ch + GROUP_PAD_TOP + GROUP_PAD_BOTTOM,
    };
  }

  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    ranksep: INNER_RANKSEP,
    nodesep: INNER_NODESEP,
  });

  for (const child of children) {
    const { width, height } = resolveNodeSize(child);
    graph.setNode(child.id, { width, height });
  }

  const childIdSet = new Set(children.map((c) => c.id));
  for (const edge of internalEdges) {
    if (childIdSet.has(edge.source) && childIdSet.has(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const positions: Record<string, { x: number; y: number }> = {};

  for (const child of children) {
    const { x, y, width, height } = graph.node(child.id);
    const lx = x - width / 2;
    const ly = y - height / 2;
    positions[child.id] = { x: lx, y: ly };
    minX = Math.min(minX, lx);
    minY = Math.min(minY, ly);
    maxX = Math.max(maxX, lx + width);
    maxY = Math.max(maxY, ly + height);
  }

  const offsetX = GROUP_PAD_X - minX;
  const offsetY = GROUP_PAD_TOP - minY;

  const laidOutChildren = children.map((child) => ({
    ...child,
    position: {
      x: positions[child.id].x + offsetX,
      y: positions[child.id].y + offsetY,
    },
  }));

  const groupWidth = maxX - minX + GROUP_PAD_X * 2;
  const groupHeight = maxY - minY + GROUP_PAD_TOP + GROUP_PAD_BOTTOM;

  return { children: laidOutChildren, groupWidth, groupHeight };
}

function findConnectedComponents(
  nodes: Node[],
  liftedEdges: Array<{ source: string; target: string }>,
): Node[][] {
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) adj.set(n.id, new Set());

  for (const e of liftedEdges) {
    if (adj.has(e.source) && adj.has(e.target)) {
      adj.get(e.source)!.add(e.target);
      adj.get(e.target)!.add(e.source);
    }
  }

  const visited = new Set<string>();
  const components: Node[][] = [];

  for (const node of nodes) {
    if (visited.has(node.id)) continue;
    const component: Node[] = [];
    const queue: string[] = [node.id];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const found = nodes.find((n) => n.id === id);
      if (found) component.push(found);
      for (const neighbor of adj.get(id) ?? []) {
        if (!visited.has(neighbor)) queue.push(neighbor);
      }
    }
    components.push(component);
  }

  return components;
}

function layoutComponent(
  nodes: Node[],
  liftedEdges: Array<{ source: string; target: string }>,
  direction: "LR" | "TB",
): { nodes: Node[]; left: number; top: number; width: number; height: number } {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    ranksep: OUTER_RANKSEP,
    nodesep: OUTER_NODESEP,
  });

  for (const node of nodes) {
    const { width, height } = resolveNodeSize(node);
    graph.setNode(node.id, { width, height });
  }

  for (const edge of liftedEdges) {
    graph.setEdge(edge.source, edge.target);
  }

  dagre.layout(graph);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  const positioned = nodes.map((node) => {
    const { x, y, width, height } = graph.node(node.id);
    const px = x - width / 2;
    const py = y - height / 2;
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px + width);
    maxY = Math.max(maxY, py + height);
    return { ...node, position: { x: px, y: py } };
  });

  return {
    nodes: positioned,
    left: minX,
    top: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function packComponents(components: ReturnType<typeof layoutComponent>[]): Node[] {
  if (components.length === 0) return [];
  if (components.length === 1) {
    const { nodes, left, top } = components[0];
    return nodes.map((n) => ({
      ...n,
      position: { x: n.position.x - left, y: n.position.y - top },
    }));
  }

  const totalArea = components.reduce((sum, c) => sum + c.width * c.height, 0);
  const maxRowWidth = Math.sqrt(totalArea) * 1.5;

  const sorted = [...components].sort((a, b) => b.height - a.height);

  const result: Node[] = [];
  let rowX = 0;
  let rowY = 0;
  let rowMaxHeight = 0;

  for (const comp of sorted) {
    if (rowX > 0 && rowX + comp.width > maxRowWidth) {
      rowX = 0;
      rowY += rowMaxHeight + COMPONENT_GAP;
      rowMaxHeight = 0;
    }

    const offsetX = rowX - comp.left;
    const offsetY = rowY - comp.top;

    for (const node of comp.nodes) {
      result.push({
        ...node,
        position: {
          x: node.position.x + offsetX,
          y: node.position.y + offsetY,
        },
      });
    }

    rowX += comp.width + COMPONENT_GAP;
    rowMaxHeight = Math.max(rowMaxHeight, comp.height);
  }

  return result;
}

export function applyAutoLayout(
  nodes: Node[],
  edges: Edge[],
  direction: "LR" | "TB" = "LR",
): Node[] {
  const normalized = normalizeParentIds(nodes);

  const topLevel = normalized.filter((n) => !n.parentId);
  const allChildren = normalized.filter((n) => Boolean(n.parentId));

  const childrenByGroup = new Map<string, Node[]>();
  for (const child of allChildren) {
    const gid = child.parentId!;
    if (!childrenByGroup.has(gid)) childrenByGroup.set(gid, []);
    childrenByGroup.get(gid)!.push(child);
  }

  const updatedChildrenMap = new Map<string, Node[]>();

  const groupsAfterInnerLayout = topLevel.map((node) => {
    if (!isFrameNode(node)) return node;

    const children = childrenByGroup.get(node.id) ?? [];
    if (children.length === 0) return node;

    const childIdSet = new Set(children.map((c) => c.id));
    const internalEdges = edges.filter((e) => childIdSet.has(e.source) && childIdSet.has(e.target));

    const {
      children: laidOut,
      groupWidth,
      groupHeight,
    } = layoutGroupChildren(node, children, internalEdges, direction);

    updatedChildrenMap.set(node.id, laidOut);

    return {
      ...node,
      style: {
        ...node.style,
        width: groupWidth,
        height: groupHeight,
      },
    };
  });

  const finalChildren: Node[] = allChildren.map((child) => {
    const updated = updatedChildrenMap.get(child.parentId!);
    return updated?.find((c) => c.id === child.id) ?? child;
  });

  const childToParent = new Map<string, string>();
  for (const child of finalChildren) {
    if (child.parentId) childToParent.set(child.id, child.parentId);
  }

  const topLevelIds = new Set(groupsAfterInnerLayout.map((n) => n.id));

  const liftedEdges: Array<{ source: string; target: string }> = [];
  for (const edge of edges) {
    const srcId = topLevelIds.has(edge.source) ? edge.source : childToParent.get(edge.source);
    const tgtId = topLevelIds.has(edge.target) ? edge.target : childToParent.get(edge.target);
    if (srcId && tgtId && srcId !== tgtId) {
      liftedEdges.push({ source: srcId, target: tgtId });
    }
  }

  const components = findConnectedComponents(groupsAfterInnerLayout, liftedEdges);

  const laidOutComponents = components.map((compNodes) => {
    const compIds = new Set(compNodes.map((n) => n.id));
    const compLiftedEdges = liftedEdges.filter(
      (e) => compIds.has(e.source) && compIds.has(e.target),
    );
    return layoutComponent(compNodes, compLiftedEdges, direction);
  });

  const repositionedTopLevel = packComponents(laidOutComponents);

  return [...repositionedTopLevel, ...finalChildren];
}
