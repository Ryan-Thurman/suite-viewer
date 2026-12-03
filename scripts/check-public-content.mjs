#!/usr/bin/env node
// Public-content guard: this repo is public, so nothing private may enter it.
//
// Fails on, for every tracked or untracked-but-not-ignored text file:
//   - absolute home-directory paths (macOS and Linux style)
//   - private-key blocks and common credential token shapes
//   - any entry of a denylist of private names
//   - tracked credential-like files (.env, keys, certificates, logs, databases)
//
// The denylist is NOT stored in the repo. It comes from
//   1. the PUBLIC_CONTENT_DENYLIST environment variable (newline-separated; set it
//      as a CI secret), and
//   2. an optional local file `.public-content-denylist` (listed in .gitignore).
// Lines starting with `#` and blank lines are ignored. Matching is case-insensitive
// and whole-word on the alphanumeric edges of an entry. Findings never print a
// denylist entry or the offending line, because CI logs of a public repo are public.
//
// Usage: node scripts/check-public-content.mjs [root] [--require-denylist]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Patterns are assembled from pieces so this file does not match itself.
const HOME = String.raw`(?<![\w.-])/(?:Users|home)/[^\s/]`;
const RULES = [
  { id: "home-path", re: new RegExp(HOME) },
  { id: "windows-home-path", re: /[A-Za-z]:\\Users\\[^\s\\]/ },
  { id: "private-key", re: new RegExp(`-----BEGIN [A-Z ]*PRIVATE ${"KEY"}-----`) },
  { id: "github-token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { id: "aws-access-key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: "slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { id: "npm-token", re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { id: "api-key", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/ },
];

const PRIVATE_FILE =
  /\.(?:pem|key|p12|pfx|log|sqlite3?|db)$|(^|\/)id_(?:rsa|ed25519|ecdsa)$|(^|\/)\.(?:aws|ssh|auth)(\/|$)/;
const isEnvFile = (path) => {
  const base = path.split("/").pop() ?? "";
  return /^\.env(\.|$)/.test(base) && !/\.(example|template)$/.test(base);
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function parseDenylist(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

export function loadDenylist(root, env = process.env) {
  const entries = parseDenylist(env.PUBLIC_CONTENT_DENYLIST ?? "");
  const local = join(root, ".public-content-denylist");
  if (existsSync(local)) entries.push(...parseDenylist(readFileSync(local, "utf8")));
  return [...new Set(entries)];
}

function denyRegex(entry) {
  const left = /^[A-Za-z0-9]/.test(entry) ? "(?<![A-Za-z0-9])" : "";
  const right = /[A-Za-z0-9]$/.test(entry) ? "(?![A-Za-z0-9])" : "";
  return new RegExp(left + escapeRe(entry) + right, "i");
}

/** Scans one file's path and text. Returns findings with no secret material in them. */
export function scanFile(path, text, denylist = []) {
  const findings = [];
  if (PRIVATE_FILE.test(path) || isEnvFile(path))
    findings.push({ path, line: 0, rule: "private-file" });
  const deny = denylist.map(denyRegex);
  deny.forEach((re, i) => {
    if (re.test(path)) findings.push({ path, line: 0, rule: `denylist #${i + 1} (path)` });
  });
  const lines = text.split("\n");
  lines.forEach((line, idx) => {
    for (const { id, re } of RULES)
      if (re.test(line)) findings.push({ path, line: idx + 1, rule: id });
    deny.forEach((re, i) => {
      if (re.test(line)) findings.push({ path, line: idx + 1, rule: `denylist #${i + 1}` });
    });
  });
  return findings;
}

function listFiles(root) {
  const r = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error || r.status !== 0) throw new Error("Cannot list files with git.");
  return r.stdout.split("\0").filter(Boolean);
}

export function scanRepo(root, denylist) {
  const findings = [];
  for (const rel of listFiles(root)) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue; // deleted but still indexed
    const buf = readFileSync(abs);
    const text = buf.includes(0) ? "" : buf.toString("utf8"); // skip binaries, still check the path
    findings.push(...scanFile(rel, text, denylist));
  }
  return findings;
}

function main() {
  const args = process.argv.slice(2);
  const requireDenylist =
    args.includes("--require-denylist") || process.env.PUBLIC_CONTENT_REQUIRE_DENYLIST === "1";
  const root = resolve(
    args.find((a) => !a.startsWith("--")) ?? join(fileURLToPath(import.meta.url), "../.."),
  );
  const denylist = loadDenylist(root);
  if (denylist.length === 0) {
    const msg =
      "No denylist loaded (set PUBLIC_CONTENT_DENYLIST or create .public-content-denylist).";
    if (requireDenylist) {
      console.error(`FAIL: ${msg}`);
      process.exitCode = 1;
      return;
    }
    console.warn(`WARN: ${msg} Only the built-in checks ran.`);
  }
  const findings = scanRepo(root, denylist);
  if (findings.length) {
    console.error("Public content check FAILED:");
    for (const f of findings) console.error(`  ${f.path}${f.line ? `:${f.line}` : ""}  ${f.rule}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Public content check passed (${denylist.length} denylist entries).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
