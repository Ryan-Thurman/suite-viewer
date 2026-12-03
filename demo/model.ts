import type { ViewModel, VNode } from "../src";

// Synthetic data only.
const svc = (id: string, title: string, extra: Partial<VNode> = {}): VNode => ({
  id,
  kind: "service",
  title,
  subtitle: "service",
  ...extra,
});

export const demoModel: ViewModel = {
  version: 1,
  id: "demo",
  title: "Demo shop",
  layout: { direction: "DOWN" },
  nodes: [
    svc("web", "Web app", { tags: ["frontend"], summary: "Browser client." }),
    svc("gateway", "Gateway", { tags: ["edge"], status: { level: "good", label: "healthy" } }),
    { id: "core", kind: "group", title: "Core services", tags: ["backend"] },
    svc("orders", "Orders", {
      parent: "core",
      tags: ["backend"],
      metrics: [{ key: "ep", label: "endpoints", value: 12 }],
    }),
    svc("catalog", "Catalog", { parent: "core", tags: ["backend"] }),
    svc("payments", "Payments", {
      parent: "core",
      tags: ["backend"],
      tone: "warn",
      status: { level: "warn", label: "degraded" },
    }),
    { id: "data", kind: "group", title: "Data stores", collapsed: true },
    svc("pg", "Postgres", { parent: "data", kind: "db" }),
    svc("cache", "Cache", { parent: "data", kind: "db" }),
    svc("mail", "Mailer", { tags: ["external"], tone: "muted", summary: "Third-party provider." }),
  ],
  edges: [
    { id: "e1", source: "web", target: "gateway", label: "https" },
    { id: "e2", source: "gateway", target: "orders", label: "rpc" },
    { id: "e3", source: "gateway", target: "catalog", label: "rpc" },
    { id: "e4", source: "orders", target: "payments", label: "calls", weight: 5 },
    { id: "e5", source: "orders", target: "pg", label: "sql" },
    { id: "e6", source: "catalog", target: "cache", label: "get", style: "dashed" },
    { id: "e7", source: "payments", target: "mail", label: "notify", tone: "bad", style: "dotted" },
  ],
};

export const tagColors: Record<string, string> = {
  frontend: "var(--vw-tone-info)",
  backend: "var(--vw-tone-good)",
  edge: "var(--vw-accent)",
};
