import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseDenylist, scanFile } from "./check-public-content.mjs";

// Fixtures are assembled at runtime so this file itself stays clean.
const slash = "/";
const homePath = `${slash}Users${slash}someone${slash}project`;
const linuxHome = `see ${slash}home${slash}runner${slash}x`;
const keyBlock = `-----BEGIN RSA PRIVATE ${"KEY"}-----`;
const ghToken = `ghp_${"a".repeat(36)}`;

const rules = (path, text, deny = []) => scanFile(path, text, deny).map((f) => f.rule);

test("flags absolute home paths", () => {
  assert.deepEqual(rules("a.md", `cd ${homePath}`), ["home-path"]);
  assert.deepEqual(rules("a.md", linuxHome), ["home-path"]);
});

test("does not flag URL segments or words that merely contain the names", () => {
  assert.deepEqual(rules("a.md", "https://example.com/home/page and /homebrew/bin"), []);
  assert.deepEqual(rules("a.md", "the users/ folder"), []);
});

test("flags private keys and tokens", () => {
  assert.deepEqual(rules("k.txt", keyBlock), ["private-key"]);
  assert.deepEqual(rules("t.txt", `token=${ghToken}`), ["github-token"]);
  assert.deepEqual(rules("t.txt", `AKIA${"A".repeat(16)}`), ["aws-access-key"]);
});

test("flags credential-like file names but allows .env.example", () => {
  assert.deepEqual(rules(".env", ""), ["private-file"]);
  assert.deepEqual(rules("keys/server.pem", ""), ["private-file"]);
  assert.deepEqual(rules(".env.example", ""), []);
});

test("denylist: case-insensitive whole-word, never echoes the entry", () => {
  const deny = parseDenylist("# comment\n\nSecretProj\n/team/priv\n");
  assert.deepEqual(deny, ["SecretProj", "/team/priv"]);
  const f = scanFile("a.md", "uses secretproj here", deny);
  assert.equal(f.length, 1);
  assert.equal(f[0].rule, "denylist #1");
  assert.deepEqual(rules("a.md", "NotSecretProjects"), []);
  assert.deepEqual(rules("a.md", "path /team/priv/x", deny).length, 1);
  assert.deepEqual(rules("secretproj/readme.md", "clean", deny), ["denylist #1 (path)"]);
  assert.ok(!JSON.stringify(f).includes("SecretProj"));
});

test("CLI: fails on a tracked leak, passes when clean, honors --require-denylist", () => {
  const script = fileURLToPath(new URL("./check-public-content.mjs", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const run = (args = [], env = {}) =>
    spawnSync("node", [script, dir, ...args], {
      encoding: "utf8",
      env: { ...process.env, PUBLIC_CONTENT_DENYLIST: "", ...env },
    });
  spawnSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "ok.md"), "hello\n");
  assert.equal(run().status, 0);
  assert.equal(run(["--require-denylist"]).status, 1);
  assert.equal(run(["--require-denylist"], { PUBLIC_CONTENT_DENYLIST: "nothing-here" }).status, 0);
  writeFileSync(join(dir, "leak.md"), `${homePath}\n`);
  const bad = run();
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /leak\.md:1/);
  assert.ok(!bad.stderr.includes("someone"));
  writeFileSync(join(dir, ".public-content-denylist"), "hello\n");
  assert.match(run().stderr, /ok\.md:1 {2}denylist #1/);
});
