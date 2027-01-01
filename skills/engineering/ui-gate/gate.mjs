#!/usr/bin/env node
/**
 * ui-gate source --base <ref>
 * ui-gate render --surface <name> --url <url> --out <file.png> [--must-see <selector>]...
 *   [--scroll bottom] [--width <px>] [--full-page]
 *   [--cookie name=value | --storage-state state.json] [--steps steps.json]   (running app only)
 *
 * Run from the worktree that serves the URL. Exit 0 only when there is no finding.
 */
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { checkRender } from "./render.mjs";
import { checkSource } from "./source.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: "string" },
    surface: { type: "string" },
    url: { type: "string" },
    out: { type: "string" },
    scroll: { type: "string" },
    "full-page": { type: "boolean", default: false },
    width: { type: "string" },
    "must-see": { type: "string", multiple: true, default: [] },
    cookie: { type: "string" },
    "storage-state": { type: "string" },
    steps: { type: "string" },
  },
});

const commands = {
  source: (root, config) => {
    if (!values.base) throw new Error("source needs --base <parent ref>");
    const { changed, findings } = checkSource(root, config, values.base);
    changed.forEach((file) => console.log(`UI changed, render its screens: ${file}`));
    return findings;
  },
  render: async (root, config) => {
    const { findings, written } = await checkRender({ root, config, options: values });
    written.forEach((file) => console.log(`picture: ${file}`));
    return findings;
  },
};

async function main() {
  const command = commands[positionals[0]];
  if (!command) throw new Error("usage: gate.mjs source|render");
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  return command(root, await loadConfig(root));
}

try {
  const findings = await main();
  findings.forEach((finding) => console.log(`FAIL ${finding}`));
  console.log(findings.length ? `ui-gate: ${findings.length} finding(s)` : "ui-gate: PASS");
  process.exitCode = findings.length ? 1 : 0;
} catch (error) {
  console.log(`FAIL ${error.message}`);
  console.log("ui-gate: did not run");
  process.exitCode = 1;
}
