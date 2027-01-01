// node --test gate.test.mjs
// Needs playwright and @babel/parser: from this folder's package.json, or set UI_GATE_TOOLS to a
// package.json that resolves both.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const TOOLS = resolve(process.env.UI_GATE_TOOLS ?? here("./package.json"));
const GATE = here("./gate.mjs");

const pages = new Map();
let server;
let origin;
before(async () => {
  server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/private") return response.writeHead(302, { location: "/login" }).end();
    response.writeHead(pages.has(path) ? 200 : 404, { "content-type": "text/html" });
    response.end(pages.get(path) ?? "<main></main>");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${server.address().port}`;
});
const folders = [];
after(() => {
  server.close();
  folders.forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

const DARK = "@media (prefers-color-scheme: dark){body{background:#000;color:#fff}}";
const document = (content, style = DARK) =>
  `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}main{display:flex;flex-direction:column;padding:0 16px}${style}</style><body><main>${content}</main></body>`;
const BUTTON = (size) => `<button style="width:${size}px;height:${size}px;padding:0">Go</button>`;

const SURFACE = `{ widths: [320, 390], photograph: 390, design: null }`;
const config = ({
  surface = SURFACE,
  sourceRules = "[]",
  renderRules = "[]",
  exceptions = "[]",
  errorHeadings = "[]",
  detector = `impeccable: "detector"`,
} = {}) => `export default {
  tools: { playwright: ${JSON.stringify(TOOLS)}, parser: ${JSON.stringify(TOOLS)}, ${detector} },
  ui: { include: [/^app\\/.*\\.tsx$/], exclude: [/\\.test\\.tsx$/] },
  stories: null,
  errorHeadings: ${errorHeadings},
  sourceRules: ${sourceRules},
  renderRules: ${renderRules},
  exceptions: ${exceptions},
  surfaces: { web: ${surface} },
};`;

/** A throwaway project: a git repo with a config, a context doc and a stand-in detector. */
function project({ findings = [], detectorExit, ...settings } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ui-gate-"));
  folders.push(root);
  const write = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  execFileSync("git", ["init", "-q", root]);
  write("ui-gate.config.mjs", config(settings));
  write("docs/agents/ui-gate.md", "# UI gate\n");
  const exit = detectorExit ?? (findings.length ? 2 : 0);
  write(
    "detector",
    `#!/usr/bin/env node\nconsole.log(${JSON.stringify(JSON.stringify(findings))});\nprocess.exit(${exit});\n`
  );
  chmodSync(join(root, "detector"), 0o755);
  return { root, write, picture: join(root, "shot.png"), dark: join(root, "shot-dark.png") };
}

const gate = (root, args) =>
  new Promise((done) => {
    execFile(process.execPath, [GATE, ...args], { cwd: root }, (error, stdout) =>
      done({ code: error?.code ?? 0, stdout })
    );
  });

let count = 0;
async function render(html, settings = {}, extra = []) {
  count += 1;
  const path = `/screen-${count}`;
  pages.set(path, html);
  const made = project(settings);
  const args = ["render", "--surface", "web", "--url", `${origin}${path}`, "--out", made.picture];
  return { ...made, ...(await gate(made.root, [...args, ...extra])) };
}

test("writes narrow, main and wide pictures in both schemes when a screen passes", async () => {
  const surface = `{ widths: [320, 390, 800], photograph: 390, design: null }`;
  const run = await render(document(BUTTON(44)), { surface });
  assert.equal(run.code, 0, run.stdout);
  const files = ["shot", "shot-dark", "shot-320", "shot-320-dark", "shot-800", "shot-800-dark"];
  files.forEach((file) => assert.ok(existsSync(join(run.root, `${file}.png`)), file));
});

test("writes no picture, and removes an old one, when a screen fails", async () => {
  const path = "/stale";
  pages.set(path, document(BUTTON(20)));
  const made = project();
  writeFileSync(made.picture, "old");
  const run = await gate(made.root, [
    ...["render", "--surface", "web", "--url", `${origin}${path}`, "--out", made.picture],
  ]);
  assert.equal(run.code, 1);
  assert.match(run.stdout, /\[320px light\] tap target: <button> "Go" is 20x20, needs 44x44/);
  assert.equal(existsSync(made.picture) || existsSync(made.dark), false);
});

test("fails a surface whose dark scheme renders the same as light", async () => {
  const run = await render(document("<p>Hello</p>", ""));
  assert.match(run.stdout, /dark renders the same as light/);
});

test("checks one scheme only when the surface says why", async () => {
  const surface = `{ widths: [320, 390], photograph: 390, design: null, colorSchemes: ["light"], oneSchemeReason: "The product has no dark theme yet" }`;
  const run = await render(document("<p>Hello</p>", ""), { surface });
  assert.equal(run.code, 0, run.stdout);
  assert.equal(existsSync(run.dark), false);
});

test("runs the core checks on a surface with no rules of its own", async () => {
  const broken = `<div style="width:600px;height:20px">wide</div><img src="data:image/png;base64,no" alt="Photo" style="width:64px;height:64px">`;
  const run = await render(document(`${broken}</main><main><h1>Application Error</h1>`));
  assert.match(run.stdout, /off screen/);
  assert.match(run.stdout, /broken image: Photo/);
  assert.match(run.stdout, /expected one <main>, found 2/);
  assert.match(run.stdout, /error screen: "Application Error"/);
});

test("fails a focus ring a scroller clips and saves the crop", async () => {
  const row = (padding) =>
    document(
      `<div style="overflow-x:auto;padding:${padding}px"><button style="width:100px;height:48px;box-shadow:0 0 0 3px #f60">Next</button></div>`
    );
  const clipped = await render(row(2));
  assert.match(clipped.stdout, /focus ring clipped by div/);
  const crops = readdirSync(clipped.root).filter((file) => /^shot.*\.png-clip-\d+\.png$/.test(file));
  assert.ok(crops.length > 0, "the clipped crop is saved next to the picture");
  assert.equal((await render(row(4))).code, 0);
});

test("allows content inside a sideways scroller", async () => {
  const scroller = `<div style="overflow-x:auto"><div style="width:600px;height:20px">chips</div></div>`;
  const run = await render(document(scroller));
  assert.equal(run.code, 0, run.stdout);
});

test("passes an element whose ring the lifted clip does not change", async () => {
  const row = `<div style="overflow-x:auto;padding:2px"><button style="width:100px;height:48px">Next</button></div>`;
  const run = await render(document(row));
  assert.equal(run.code, 0, run.stdout);
});

test("fails page errors, project error headings and HTTP error screens", async () => {
  const thrown = await render(document(`<script>throw new Error("boom")</script>`));
  assert.match(thrown.stdout, /page error: boom/);
  const custom = await render(document("<h1>Oh dear</h1>"), { errorHeadings: `["Oh dear"]` });
  assert.match(custom.stdout, /error screen: "Oh dear"/);
  const made = project();
  const missing = await gate(made.root, [
    ...["render", "--surface", "web", "--url", `${origin}/nowhere`, "--out", made.picture],
  ]);
  assert.match(missing.stdout, /error screen: HTTP 404/);
});

test("refuses to pass the login page a signed-out visit is redirected to", async () => {
  const made = project();
  pages.set("/login", document("<p>Sign in</p>"));
  const run = await gate(made.root, [
    ...["render", "--surface", "web", "--url", `${origin}/private`, "--out", made.picture],
  ]);
  assert.match(run.stdout, /redirected to \/login/);
  assert.equal(existsSync(made.picture), false);
});

test("reaches a state with click steps and fails a step that cannot run", async () => {
  const html = document(
    `<button style="height:48px" onclick="this.textContent='Done'">Open</button>`
  );
  const made = project();
  const steps = join(made.root, "steps.json");
  const path = "/steps";
  pages.set(path, html);
  const args = ["render", "--surface", "web", "--url", `${origin}${path}`, "--out", made.picture];
  writeFileSync(steps, JSON.stringify([{ role: "button", name: "Open" }]));
  assert.equal((await gate(made.root, [...args, "--steps", steps])).code, 0);

  writeFileSync(steps, JSON.stringify([{ role: "button", name: "Missing" }]));
  const failed = await gate(made.root, [...args, "--steps", steps]);
  assert.match(failed.stdout, /step failed: .*Missing/);
});

const marked = (text) => `<div data-ui-gate="on-open">${text}</div>`;

test("fails a marked element that needs scrolling or sits under a bar", async () => {
  const bar = `<div style="position:fixed;inset:0 0 auto;height:30px;background:red"></div>`;
  const tall = `<div style="height:2000px"></div>`;
  const run = await render(document(`${marked("Covered")}${tall}${marked("Low")}${bar}`));
  assert.match(run.stdout, /not visible on open: <div> "Covered"/);
  assert.match(run.stdout, /not visible on open: <div> "Low"/);
  const seen = await render(document(`${marked("Top")}${tall}`), {}, ["--scroll", "bottom"]);
  assert.equal(seen.code, 0, seen.stdout);
});

test("refuses a rule that names one page", async () => {
  const rules = [
    `() => location.pathname === "/orders" ? ["x"] : []`,
    `() => document.querySelector("#total") ? ["x"] : []`,
    `() => document.querySelector("[data-testid=pay]") ? ["x"] : []`,
  ];
  for (const rule of rules) {
    const made = project({
      renderRules: `[{ name: "one-page", surfaces: ["web"], check: ${rule} }]`,
    });
    const run = await gate(made.root, ["source", "--base", "HEAD"]);
    assert.match(run.stdout, /renderRules\[0\] names one page/, rule);
  }
});

test("leaves plain text links alone but sizes links that look like buttons", async () => {
  const plain = `<div><a href="#">Edit</a></div><details><summary>Data table</summary></details>`;
  const run = await render(document(plain));
  assert.equal(run.code, 0, run.stdout);
  const painted = await render(
    document(`<a href="#" style="border:1px solid">Go</a><a href="#" style="background:#ddd">Buy</a>`)
  );
  assert.match(painted.stdout, /tap target: <a> "Go"/);
  assert.match(painted.stdout, /tap target: <a> "Buy"/);
});

test("fails a select chevron that is native, crowded or under the text", async () => {
  const field = (padding, inset, appearance = "none") =>
    document(
      `<div style="position:relative"><select style="appearance:${appearance};font-size:16px;width:100%;height:48px;padding-right:${padding}px"><option>All</option></select><svg style="position:absolute;right:${inset}px;top:16px" width="16" height="16"></svg></div>`
    );
  assert.equal((await render(field(40, 12))).code, 0);
  assert.match((await render(field(40, 2))).stdout, /chevron is 2px from the edge/);
  assert.match((await render(field(20, 12))).stdout, /text can run under the chevron/);
  assert.match((await render(field(40, 12, "auto"))).stdout, /uses the browser's arrow/);
});

test("fails field text under 16px on phone widths only", async () => {
  const small = `<input style="font-size:14px;height:48px"><input type="checkbox" style="width:48px;height:48px">`;
  const run = await render(document(small));
  assert.match(run.stdout, /\[320px light\] phone text: <input>/);
  assert.equal((await render(document(small.replace("14px", "16px")))).code, 0);
  const wide = `{ widths: [320, 800], photograph: 800, design: null }`;
  assert.doesNotMatch((await render(document(small), { surface: wide })).stdout, /\[800px light\] phone text/);
});

test("fails a switch that is nearly as tall as it is wide", async () => {
  const toggle = (height) =>
    document(`<button role="switch" aria-checked="true" style="width:56px;height:${height}px;padding:0"></button>`);
  assert.match((await render(toggle(44))).stdout, /squashed switch/);
  assert.doesNotMatch((await render(toggle(32))).stdout, /squashed switch/);
});

test("fails content spilling over its box border, not deliberate overlaps", async () => {
  const stepper = (height, style = "") =>
    document(
      `<div style="box-sizing:border-box;border:1px solid;height:${height}px;display:flex"><span style="display:block;height:44px;width:44px;${style}"></span></div>`
    );
  assert.match((await render(stepper(44))).stdout, /content spills out of <div>/);
  assert.match((await render(stepper(44.5))).stdout, /spills out of <div> "" by 0\.5px/);
  assert.equal((await render(stepper(48))).code, 0);
  assert.equal((await render(stepper(44, "margin-bottom:-4px;margin-top:-4px"))).code, 0);
});

test("reads wrapped and underlined links as text, and gradients as buttons", async () => {
  const text = `<div><a href="#"><span>Privacy</span></a></div><div><a href="#" style="border-bottom:1px solid">Terms</a></div>`;
  assert.equal((await render(document(text))).code, 0);
  const pill = `<div><a href="#" style="background-image:linear-gradient(red,red)">Buy</a></div>`;
  assert.match((await render(document(pill))).stdout, /tap target: <a> "Buy"/);
});

test("accepts a switch's unpainted touch area and a select with a leading icon", async () => {
  const area = `<button role="switch" aria-checked="true" style="width:48px;height:48px;padding:0;border:0;background:none"></button>`;
  assert.equal((await render(document(area))).code, 0);
  const icon = (side, at) => `<svg style="position:absolute;${side}:${at}px;top:16px" width="16" height="16"></svg>`;
  const field = `<div style="position:relative"><select style="appearance:none;font-size:16px;width:100%;height:48px;padding:0 40px"><option>All</option></select>${icon("left", 12)}${icon("right", 12)}</div>`;
  assert.equal((await render(document(field))).code, 0);
});

test("sizes a labelled radio by its label and ignores a leading icon in a select", async () => {
  const radio = (height) =>
    document(`<label style="display:block;height:${height}px"><input type="radio" style="margin:0">Pick</label>`);
  assert.equal((await render(radio(48))).code, 0);
  assert.match((await render(radio(20))).stdout, /tap target: <input>/);
  const search = `<div style="position:relative"><svg style="position:absolute;left:12px;top:16px" width="16" height="16"></svg><select style="appearance:none;font-size:16px;width:100%;height:48px"><option>All</option></select></div>`;
  assert.equal((await render(document(search))).code, 0);
});

test("honours a lower tap target only with a reason, never under 24px", async () => {
  const surface = (size, reason = `, tapTargetReason: "Dense table used with a mouse"`) =>
    `{ widths: [320, 390], photograph: 390, design: null, tapTarget: ${size}${reason} }`;
  assert.equal((await render(document(BUTTON(32)), { surface: surface(32) })).code, 0);
  assert.match((await render(document(BUTTON(32)), { surface: surface(32, "") })).stdout, /tapTargetReason/);
  assert.match((await render(document(BUTTON(20)), { surface: surface(20) })).stdout, /cannot be below 24/);
});

test("runs the project's render rules on the surfaces they name", async () => {
  const rules = `[{ name: "banner", surfaces: ["web"], check: () =>
    window.uiGate.elements().filter((e) => e.matches("aside")).map((e) => window.uiGate.name(e) + " is not allowed") }]`;
  const run = await render(document("<aside>Sale</aside>"), { renderRules: rules });
  assert.match(run.stdout, /banner: <aside> "Sale" is not allowed/);
  const throwing = `[{ name: "bad", surfaces: ["web"], check: () => { throw new Error("oops") } }]`;
  assert.match((await render(document("x"), { renderRules: throwing })).stdout, /bad: the rule did not run/);
});

const FINDING = { antipattern: "low-contrast", snippet: "text #ffffff on #ff6600", selector: "a" };

test("fails detector findings, accepting only a reasoned exception", async () => {
  const failed = await render(document("x"), { findings: [FINDING] });
  assert.match(failed.stdout, /impeccable low-contrast/);
  const exceptions = `[{ antipattern: "low-contrast", snippet: "text #ffffff on #ff6600", reason: "Brand choice approved by the owner" }]`;
  assert.equal((await render(document("x"), { findings: [FINDING], exceptions })).code, 0);
});

const REAL_DETECTOR =
  process.env.IMPECCABLE ?? join(homedir(), ".claude/skills/impeccable/scripts/impeccable");

test(
  "reports low contrast that exists only in dark mode, with the real detector",
  { skip: !existsSync(REAL_DETECTOR) && "impeccable is not installed" },
  async () => {
    const faint = `body{background:#fff;color:#111}@media (prefers-color-scheme: dark){body{background:#111;color:#444}}`;
    const run = await render(document("<p>Opening hours</p>", faint), { detector: "" });
    assert.match(run.stdout, /\[390px dark\] impeccable low-contrast/);
    assert.doesNotMatch(run.stdout, /\[390px light\] impeccable low-contrast/);
  }
);

test("fails closed when the detector does not run", async () => {
  const run = await render(document("x"), { detectorExit: 1 });
  assert.match(run.stdout, /impeccable did not run/);
});

test("does not run with a missing or incomplete setup", async () => {
  const made = project({
    surface: `{ widths: [390, 400], photograph: 500, design: "DESIGN.md", tapTaget: 44 }`,
    exceptions: `[{ antipattern: "low-contrast", snippet: "text", reason: "" }]`,
  });
  const invalid = await gate(made.root, ["source", "--base", "HEAD"]);
  assert.equal(invalid.code, 1);
  assert.match(invalid.stdout, /tapTaget is not a setting/);
  assert.match(invalid.stdout, /snippet needs 12 characters/);
  assert.match(invalid.stdout, /reason must say why/);

  rmSync(join(made.root, "docs/agents/ui-gate.md"));
  const noDoc = await gate(made.root, ["source", "--base", "HEAD"]);
  assert.match(noDoc.stdout, /missing docs\/agents\/ui-gate\.md: run \/setup-ui-gate/);
});

test("runs source rules over changed and new UI files only", async () => {
  const rules = `[{ name: "physical", files: /^app\\//, node: (node) =>
    node.type === "StringLiteral" && /(^| )pl-/.test(node.value) ? "use logical classes" : undefined }]`;
  const made = project({ sourceRules: rules });
  const commit = ["-c", "user.name=t", "-c", "user.email=t@t.test", "commit", "-qm", "base"];
  execFileSync("git", ["-C", made.root, "add", "ui-gate.config.mjs"]);
  execFileSync("git", ["-C", made.root, ...commit]);
  const screen = `export const Screen = (): unknown => <div className="pl-4" />;`;
  made.write("app/screen.tsx", screen);
  made.write("app/screen.test.tsx", screen);
  made.write("server/other.tsx", screen);

  const run = await gate(made.root, ["source", "--base", "HEAD"]);
  assert.equal(run.code, 1);
  assert.match(run.stdout, /UI changed, render its screens: app\/screen\.tsx/);
  assert.match(run.stdout, /FAIL app\/screen\.tsx:1 physical: use logical classes/);
  assert.doesNotMatch(run.stdout, /screen\.test\.tsx|other\.tsx/);
});
