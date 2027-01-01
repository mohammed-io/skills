/** Opens one screen at every width and colour scheme, and writes pictures only when it passes. */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { detectorFindings } from "./detector.mjs";
import { pageFindings } from "./page-checks.mjs";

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

async function open(page, url, steps) {
  const response = await page.goto(url.href, { waitUntil: "networkidle" });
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

function removeEarlierPictures(pictures) {
  pictures.forEach((picture) => {
    rmSync(picture, { force: true });
    if (!existsSync(dirname(picture))) return;
    // Crops of clipped rings sit next to the picture; a rerun must not leave the last run's behind.
    readdirSync(dirname(picture))
      .filter((file) => file.startsWith(`${basename(picture)}-clip-`))
      .forEach((file) => rmSync(join(dirname(picture), file), { force: true }));
  });
}

/** One colour scheme: every width checked, one width photographed and scanned. */
async function renderScheme({ browser, scheme, run, out }) {
  const { root, config, surfaceName, url, options, port } = run;
  const surface = config.surfaces[surfaceName];
  const rules = config.renderRules.filter((rule) => rule.surfaces.includes(surfaceName));
  const photographed = Number(options.width ?? surface.photograph);
  const findings = [];
  let picture;

  // A saved browser state carries sign-ins that need more than one cookie.
  const context = await browser.newContext({
    storageState: options["storage-state"],
    colorScheme: scheme,
  });
  if (options.cookie) {
    const [name, ...value] = options.cookie.split("=");
    await context.addCookies([{ name, value: value.join("="), url: url.origin }]);
  }
  const page = await context.newPage();
  page.on("pageerror", (error) => findings.push(`[${scheme}] page error: ${error.message}`));
  try {
    for (const width of surface.widths) {
      await page.setViewportSize({ width, height: surface.height });
      const opened = await open(page, url, run.steps);
      if (options.scroll === "bottom") {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      }
      // Entry animations move sheets; measure once they have settled.
      await page.waitForTimeout(SETTLE_MS);
      const found = await pageFindings(page, {
        surface,
        rules,
        errorHeadings: config.errorHeadings,
        mustSee: options["must-see"],
        out,
      });
      findings.push(...[...opened, ...found].map((item) => `[${width}px ${scheme}] ${item}`));
      if (width === photographed) {
        if (options["full-page"]) {
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({ width, height });
        }
        picture = await page.screenshot({
          animations: "disabled",
          fullPage: options["full-page"],
        });
      }
      if (width === surface.photograph) {
        const detected = await detectorFindings({ root, config, surface: surfaceName, port, url });
        findings.push(...detected.map((item) => `[${width}px ${scheme}] ${item}`));
      }
    }
  } finally {
    await context.close();
  }
  return { findings, picture };
}

export async function checkRender({ root, config, options }) {
  const { surface: surfaceName, url: href, out } = options;
  const surface = config.surfaces[surfaceName];
  const known = Object.keys(config.surfaces).join("|");
  if (!surface || !href || !out?.endsWith(".png")) {
    throw new Error(`render needs --surface ${known}, --url and --out <name>.png`);
  }
  if (options.width && !surface.widths.includes(Number(options.width))) {
    throw new Error(`--width must be one of ${surface.widths.join(", ")}`);
  }
  const darkOut = out.replace(/\.png$/, "-dark.png");
  removeEarlierPictures([out, darkOut]);
  const pictureFor = (scheme, index) => (index === 0 ? out : darkOut);

  const url = new URL(href);
  const steps = options.steps ? JSON.parse(readFileSync(options.steps, "utf8")) : [];
  const findings = isStoryUrl(url) ? await storyFindings(root, config.stories, url) : [];
  const { chromium } = createRequire(resolve(root, config.tools.playwright))("playwright");
  const port = await freePort();
  const launch = { args: [`--remote-debugging-port=${port}`] };
  const browser = await chromium
    .launch(launch)
    .catch(() => chromium.launch({ ...launch, channel: "chrome" }));
  const run = { root, config, surfaceName, url, options, port, steps };

  const pictures = [];
  try {
    for (const [index, scheme] of surface.colorSchemes.entries()) {
      const file = pictureFor(scheme, index);
      const result = await renderScheme({ browser, scheme, run, out: file });
      findings.push(...result.findings);
      pictures.push({ file, png: result.picture });
    }
  } finally {
    await browser.close();
  }

  const [first, second] = pictures;
  if (second && first.png.equals(second.png)) {
    findings.push(
      "colour scheme: dark renders the same as light; fix it, or declare one scheme with its reason"
    );
  }
  if (findings.length === 0) pictures.forEach(({ file, png }) => writeFileSync(file, png));
  return { findings, written: findings.length === 0 ? pictures.map(({ file }) => file) : [] };
}
