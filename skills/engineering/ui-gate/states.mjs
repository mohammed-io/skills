/**
 * Reaches loading, failed, empty, refused and long-content states in the running app by holding,
 * dropping or answering the page's own requests. Given per run on the command line.
 */

import { readFileSync } from "node:fs";

const QUIET_MS = 500;
const QUIET_TIMEOUT = 15_000;
// Data libraries retry a failure after growing delays; the page's clock is wound past them.
const RETRY_SKIP_MS = 10_000;
const RETRY_ROUNDS = 5;

const STUB = /^(.+)=([1-5]\d\d)(?:,(.+))?$/;

function stubOf(value) {
  const [, pattern, status, file] = value.match(STUB) ?? [];
  if (!pattern) throw new Error(`--stub takes <url glob>=<status>[,<body file>], not "${value}"`);
  const body = file ? readFileSync(file) : "";
  const contentType = !file || file.endsWith(".json") ? "application/json" : "text/plain";
  const answer = (route) => route.fulfill({ status: Number(status), contentType, body });
  return { flag: `--stub ${value}`, pattern, answer, errs: Number(status) >= 400 };
}

/** The request rules of one run, from `--hold`, `--fail` and `--stub`. */
export function requestRules({ hold = [], fail = [], stub = [] }) {
  return [
    // Never answered, so the screen stays in its loading state.
    ...hold.map((pattern) => ({ flag: `--hold ${pattern}`, pattern, answer: () => {}, holds: true })),
    ...fail.map((pattern) => ({
      flag: `--fail ${pattern}`,
      pattern,
      answer: (route) => route.abort("failed"),
      errs: true,
    })),
    ...stub.map(stubOf),
  ];
}

/** Applies the rules to a browser context. The page itself is always loaded from the app. */
export async function applyRules(context, rules) {
  const matched = new Set();
  const held = new Set();
  for (const rule of rules) {
    await context.route(rule.pattern, (route) => {
      if (route.request().isNavigationRequest()) return route.fallback();
      matched.add(rule.flag);
      if (rule.holds) held.add(route.request());
      return rule.answer(route);
    });
  }
  /** A rule that touched nothing means the picture would not show the state it claims. */
  const unmatched = () =>
    rules
      .filter((rule) => !matched.has(rule.flag))
      .map((rule) => `${rule.flag} matched no request, so the state was not reached`);
  return { held, unmatched };
}

/**
 * A wait for the page to finish, for the runs where "network idle" is not enough: a held request
 * keeps the network busy for good, and a failure is retried before it shows. `undefined` otherwise.
 */
export async function trackRequests(page, rules, held) {
  const errs = rules.some((rule) => rule.errs);
  if (!errs && !rules.some((rule) => rule.holds)) return undefined;
  if (errs) await page.clock.install();
  const pending = new Set();
  let changed = Date.now();
  const settle = (request, add) => {
    changed = Date.now();
    if (add) return pending.add(request);
    return pending.delete(request);
  };
  page.on("request", (request) => settle(request, true));
  page.on("requestfinished", (request) => settle(request, false));
  page.on("requestfailed", (request) => settle(request, false));

  const idle = async () => {
    const deadline = Date.now() + QUIET_TIMEOUT;
    const busy = () =>
      [...pending].some((request) => !held.has(request)) || Date.now() - changed < QUIET_MS;
    while (busy() && Date.now() < deadline) await page.waitForTimeout(50);
  };
  return async () => {
    await idle();
    if (!errs) return;
    // Wind past each retry delay until a round asks for nothing new.
    for (let round = 0; round < RETRY_ROUNDS; round += 1) {
      const before = changed;
      await page.clock.runFor(RETRY_SKIP_MS);
      // A retry's request event arrives a moment after the clock moved.
      await page.waitForTimeout(QUIET_MS);
      if (changed === before) return;
      await idle();
    }
  };
}
