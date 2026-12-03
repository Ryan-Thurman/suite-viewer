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

// Pipeline view: five lanes of invented stage and step names, for layout="lane".
const step = (id: string, title: string, lane: string, extra: Partial<VNode> = {}): VNode => ({
  id,
  kind: "step",
  title,
  subtitle: "step",
  lane,
  ...extra,
});

export const pipelineModel: ViewModel = {
  version: 1,
  id: "pipeline",
  title: "Demo pipeline",
  layout: { direction: "RIGHT" },
  lanes: [
    { id: "intake", title: "Intake", hint: "Requests arrive and are recorded." },
    { id: "validate", title: "Validate", subtitle: "rules" },
    { id: "price", title: "Price" },
    { id: "fulfil", title: "Fulfil", subtitle: "three steps folded" },
    { id: "notify", title: "Notify" },
  ],
  nodes: [
    step("receive", "Receive request", "intake"),
    step("log", "Log request", "intake"),
    step("dedupe", "Drop duplicates", "intake", { tone: "muted" }),
    step("schema", "Check schema", "validate"),
    step("rules", "Apply rules", "validate", { status: { level: "warn", label: "review" } }),
    step("quote", "Quote price", "price"),
    step("discount", "Apply discount", "price"),
    step("pick", "Pick items", "fulfil"),
    step("pack", "Pack items", "fulfil"),
    // Hidden until the "+3 more" node is clicked.
    step("label", "Print label", "fulfil"),
    step("handover", "Hand over", "fulfil"),
    step("track", "Track parcel", "fulfil"),
    {
      id: "fulfil-more",
      kind: "more",
      title: "",
      moreOf: ["label", "handover", "track"],
      lane: "fulfil",
    },
    step("email", "Send email", "notify"),
    step("close", "Close ticket", "notify", { tone: "good" }),
  ],
  edges: [
    { id: "p1", source: "receive", target: "log", style: "solid" },
    { id: "p2", source: "log", target: "schema", label: "validate", labelVisibility: "always" },
    { id: "p3", source: "dedupe", target: "schema", style: "dashed" },
    { id: "p4", source: "schema", target: "rules", arrow: "open" },
    { id: "p5", source: "rules", target: "quote", style: "dotted", tone: "info" },
    { id: "p6", source: "quote", target: "discount" },
    { id: "p7", source: "discount", target: "pick", arrow: "open", label: "priced" },
    { id: "p8", source: "pick", target: "pack" },
    { id: "p9", source: "pack", target: "label", style: "dotted" },
    { id: "p10", source: "label", target: "handover" },
    { id: "p11", source: "handover", target: "track" },
    { id: "p12", source: "track", target: "email", style: "dashed", tone: "good" },
    { id: "p13", source: "email", target: "close", arrow: "open" },
  ],
};
