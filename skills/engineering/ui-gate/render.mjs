/** Opens one screen at every width and colour scheme, and writes pictures only when it passes. */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { detectorFindings } from "./detector.mjs";
import { onOpenFindings, pageFindings } from "./page-checks.mjs";
import { applyRules, requestRules, trackRequests } from "./states.mjs";

const STEP_TIMEOUT = 10_000;
const SETTLE_MS = 400;

const isStoryUrl = (url) => url.pathname.endsWith("/iframe.html");

/** A story counts as evidence only when it is committed and unchanged. */
async function storyFindings(root, stories, url) {
  if (!stories) return ["source: this project declares no stories, render the running app"];
  const id = url.searchParams.get("id");
  const index = await (await fetch(new URL("/index.json", url))).json();
  const entry = index.entries[id];
  if (!entry) return [`source: no story "${id}"`];
  const file = join(stories.dir, entry.importPath);
  const git = (...args) => ["-C", root, ...args];
  const committed =
    existsSync(join(root, file)) &&
    spawnSync("git", git("ls-files", "--error-unmatch", file)).status === 0 &&
    execFileSync("git", git("status", "--porcelain", "--", file), { encoding: "utf8" }) === "";
  return committed ? [] : [`source: ${file} is not committed. Throwaway fixtures are not evidence`];
}

/** Steps that reach a state on a running app. They replay for every render, so never submit. */
async function perform(page, steps) {
  for (const step of steps) {
    const { role, name, label, value } = step;
    const target = label ? page.getByLabel(label) : page.getByRole(role, { name, exact: true });
    const options = { timeout: STEP_TIMEOUT };
    // Custom radios are often visually hidden behind their label, so choose from the keyboard.
    const act = () => {
      if (value !== undefined) return target.fill(value, options);
      return role === "radio" ? target.press("Space", options) : target.click(options);
    };
    try {
      await act();
    } catch (error) {
      return [`step failed: ${JSON.stringify(step)}: ${error.message.split("\n")[0]}`];
    }
    await page.waitForTimeout(SETTLE_MS);
  }
  // A phone has no pointer left hovering over whatever appeared under the last tap.
  await page.mouse.move(0, 0);
  return [];
}

async function openStory(page) {
  const phase = await page
    .waitForFunction(() => {
      const current = window.__STORYBOOK_PREVIEW__?.currentRender?.phase;
      return ["finished", "errored", "aborted"].includes(current) && current;
    })
    .then((handle) => handle.jsonValue());
  // Storybook reports a story whose play function threw as "finished", so ask for both.
  const threw = await page.evaluate(() =>
    Boolean(window.__STORYBOOK_ADDONS_CHANNEL__.last("playFunctionThrewException"))
  );
  const crashed = await page.locator(".sb-show-errordisplay").isVisible();
  return phase === "finished" && !threw && !crashed ? [] : ["story: render or play failed"];
}

/** `quiet` replaces the network-idle wait for runs with request rules that need it. */
async function open(page, url, steps, quiet) {
  const response = await page.goto(url.href, { waitUntil: quiet ? "load" : "networkidle" });
  await quiet?.();
  if (isStoryUrl(url)) return openStory(page);
  // A signed-out session lands on the login page, which would otherwise pass.
  const landed = new URL(page.url()).pathname;
  if (landed !== url.pathname) {
    return [`redirected to ${landed}: pass --cookie or --storage-state to sign in`];
  }
  const failed = response && response.status() >= 400;
  if (failed) return [`error screen: HTTP ${response.status()} instead of the page`];
  return perform(page, steps);
}

/** A free local port for the browser's DevTools, which the detector attaches to. */
const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** The widths a person needs to judge a screen: narrowest, main and widest. */
const picturedWidths = ({ widths, photograph }) =>
  [...new Set([Math.min(...widths), photograph, Math.max(...widths)])].sort((a, b) => a - b);

/** `shot.png` is the main width, first scheme; others add `-<width>` and `-dark`. */
function picturePath(out, surface, width, schemeIndex) {
  const size = width === surface.photograph ? "" : `-${width}`;
  const scheme = schemeIndex === 0 ? "" : "-dark";
  return out.replace(/\.png$/, `${size}${scheme}.png`);
}

function removeEarlierPictures(out, surface) {
  // Every width, not only the pictured ones: a clipped ring leaves a crop named after its width.
  const pictures = surface.widths.flatMap((width) =>
    [0, 1].map((scheme) => picturePath(out, surface, width, scheme))
  );
  pictures.forEach((picture) => {
    rmSync(picture, { force: true });
    if (!existsSync(dirname(picture))) return;
    // Crops of clipped rings sit next to the picture; a rerun must not leave the last run's behind.
    readdirSync(dirname(picture))
      .filter((file) => file.startsWith(`${basename(picture)}-clip-`))
      .forEach((file) => rmSync(join(dirname(picture), file), { force: true }));
  });
}

/** One browser per colour scheme, so the schemes run side by side and the detector sees one page. */
async function launchBrowser(root, config) {
  const { chromium } = createRequire(resolve(root, config.tools.playwright))("playwright");
  const port = await freePort();
  const launch = { args: [`--remote-debugging-port=${port}`] };
  const browser = await chromium
    .launch(launch)
    .catch(() => chromium.launch({ ...launch, channel: "chrome" }));
  return { browser, port };
}

async function screenshot(page, fullPage) {
  if (fullPage) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: page.viewportSize().width, height });
  }
  return page.screenshot({ animations: "disabled", fullPage });
}

/** One colour scheme: every width checked, the pictured ones captured, one scanned. */
async function renderScheme({ scheme, schemeIndex, run }) {
  const { root, config, surfaceName, url, options, steps } = run;
  const surface = config.surfaces[surfaceName];
  const rules = config.renderRules.filter((rule) => rule.surfaces.includes(surfaceName));
  const pictured = picturedWidths(surface);
  const findings = [];
  const pictures = [];
  const { browser, port } = await launchBrowser(root, config);

  try {
    // A saved browser state carries sign-ins that need more than one cookie.
    const context = await browser.newContext({
      storageState: options["storage-state"],
      colorScheme: scheme,
      // A service worker would answer before the request rules see anything.
      serviceWorkers: run.rules.length ? "block" : "allow",
    });
    const requests = await applyRules(context, run.rules);
    if (options.cookie) {
      const [name, ...value] = options.cookie.split("=");
      await context.addCookies([{ name, value: value.join("="), url: url.origin }]);
    }
    const page = await context.newPage();
    page.on("pageerror", (error) => findings.push(`[${scheme}] page error: ${error.message}`));
    const quiet = await trackRequests(page, run.rules, requests.held);
    for (const width of surface.widths) {
      await page.setViewportSize({ width, height: surface.height });
      const opened = await open(page, url, steps, quiet);
      // Entry animations move sheets; measure once they have settled.
      await page.waitForTimeout(SETTLE_MS);
      opened.push(...(await onOpenFindings(page)));
      if (options.scroll === "bottom") {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(SETTLE_MS);
      }
      const file = picturePath(options.out, surface, width, schemeIndex);
      const found = await pageFindings(page, {
        surface,
        rules,
        errorHeadings: config.errorHeadings,
        out: file,
      });
      findings.push(...[...opened, ...found].map((item) => `[${width}px ${scheme}] ${item}`));
      if (pictured.includes(width)) {
        pictures.push({ width, file, png: await screenshot(page, options["full-page"]) });
      }
      if (width === surface.photograph) {
        const detected = await detectorFindings({ root, config, surface: surfaceName, port, url });
        findings.push(...detected.map((item) => `[${width}px ${scheme}] ${item}`));
      }
    }
    findings.push(...requests.unmatched().map((item) => `[${scheme}] ${item}`));
  } finally {
    await browser.close();
  }
  return { findings, pictures };
}

export async function checkRender({ root, config, options }) {
  const { surface: surfaceName, url: href, out } = options;
  const surface = config.surfaces[surfaceName];
  const known = Object.keys(config.surfaces).join("|");
  if (!surface || !href || !out?.endsWith(".png")) {
    throw new Error(`render needs --surface ${known}, --url and --out <name>.png`);
  }
  removeEarlierPictures(out, surface);

  const url = new URL(href);
  const steps = options.steps ? JSON.parse(readFileSync(options.steps, "utf8")) : [];
  const story = isStoryUrl(url) ? await storyFindings(root, config.stories, url) : [];
  const run = { root, config, surfaceName, url, options, steps, rules: requestRules(options) };
  const results = await Promise.all(
    surface.colorSchemes.map((scheme, schemeIndex) => renderScheme({ scheme, schemeIndex, run }))
  );
  const findings = [...story, ...results.flatMap((result) => result.findings)];
  const pictures = results.flatMap((result) => result.pictures);

  const [first, second] = results.map((result) =>
    result.pictures.find((picture) => picture.width === surface.photograph)
  );
  if (second && first.png.equals(second.png)) {
    findings.push(
      "colour scheme: dark renders the same as light; fix it, or declare one scheme with its reason"
    );
  }
  if (findings.length === 0) pictures.forEach(({ file, png }) => writeFileSync(file, png));
  return { findings, written: findings.length === 0 ? pictures.map(({ file }) => file) : [] };
}
