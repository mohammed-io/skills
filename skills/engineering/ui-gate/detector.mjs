/** impeccable's detector on the page as shown, signed in and after the steps. Fails closed. */

import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const DEFAULT_DETECTOR = ".claude/skills/impeccable/scripts/impeccable";

const isAccepted = (exceptions, surface, { antipattern, snippet }) =>
  exceptions.some(
    (item) =>
      item.antipattern === antipattern &&
      String(snippet).includes(item.snippet) &&
      (!item.surfaces || item.surfaces.includes(surface))
  );

export async function detectorFindings({ root, config, surface, port, url }) {
  const { tools, exceptions, surfaces } = config;
  const { design } = surfaces[surface];
  const detector = tools.impeccable
    ? resolve(root, tools.impeccable)
    : (process.env.IMPECCABLE ?? join(homedir(), DEFAULT_DETECTOR));
  const args = ["detect", "--json", "--no-inline-ignores", "--cdp", String(port)];
  args.push("--target", url.pathname);
  if (!design) args.push("--no-design-system");
  // Run from the design doc's folder, so the detector reads that doc.
  const cwd = design ? join(root, dirname(design)) : root;

  const scan = () =>
    new Promise((done) => {
      execFile(detector, args, { cwd }, (error, stdout, stderr) =>
        done({ status: error ? error.code : 0, stdout, stderr: stderr || error?.message || "" })
      );
    });
  // 0 is clean and 2 is "has findings". Anything else means it did not scan.
  const scanned = ({ status }) => [0, 2].includes(status);
  const first = await scan();
  // Its browser connection drops now and then. Retry a crash once; never retry a finding.
  const run = scanned(first) ? first : await scan();
  if (!scanned(run)) return [`impeccable did not run: ${run.stderr.trim()}`];

  let reported;
  try {
    reported = JSON.parse(run.stdout || "[]");
  } catch {
    return [`impeccable did not run: unreadable output "${run.stdout.slice(0, 80)}"`];
  }
  return reported
    .filter((finding) => !finding.advisory && !isAccepted(exceptions, surface, finding))
    .map(({ antipattern, snippet, selector }) => `impeccable ${antipattern}: ${snippet} (${selector})`);
}
