/** The project's source rules, run over the UI files a branch changes. */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

export const isUiFile = ({ include, exclude }, file) =>
  include.some((pattern) => pattern.test(file)) && !exclude.some((pattern) => pattern.test(file));

/** Every syntax node under `node`, parents before children. */
function nodesOf(node) {
  if (Array.isArray(node)) return node.flatMap(nodesOf);
  if (typeof node?.type !== "string") return [];
  return [node, ...Object.values(node).filter((value) => typeof value === "object").flatMap(nodesOf)];
}

/** Findings in one file. `parser` is the project's `@babel/parser`. */
export function fileFindings(parser, rules, file, source) {
  const applicable = rules.filter((rule) => rule.files.test(file));
  if (applicable.length === 0) return [];
  const plugins = /\.[cm]?tsx?$/.test(file) ? ["typescript", "jsx"] : ["jsx"];
  let tree;
  try {
    tree = parser.parse(source, { sourceType: "module", plugins });
  } catch (error) {
    return [`${file} cannot be parsed, so it was not checked: ${error.message}`];
  }
  const context = { file, text: (node) => source.slice(node.start, node.end) };
  return nodesOf(tree.program).flatMap((node) =>
    applicable.flatMap((rule) => {
      const message = rule.node(node, context);
      return message ? [`${file}:${node.loc.start.line} ${rule.name}: ${message}`] : [];
    })
  );
}

const git = (root, ...args) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).split("\n").filter(Boolean);

/** Compares with the working tree, so uncommitted edits and new files are checked too. */
export function checkSource(root, config, base) {
  const changed = [
    ...git(root, "diff", "--name-only", "--diff-filter=d", base),
    ...git(root, "ls-files", "--others", "--exclude-standard"),
  ].filter((file) => isUiFile(config.ui, file));
  if (config.sourceRules.length === 0) return { changed, findings: [] };

  const require = createRequire(resolve(root, config.tools.parser));
  const parser = require("@babel/parser");
  const findings = changed.flatMap((file) =>
    fileFindings(parser, config.sourceRules, file, readFileSync(join(root, file), "utf8"))
  );
  return { changed, findings };
}
