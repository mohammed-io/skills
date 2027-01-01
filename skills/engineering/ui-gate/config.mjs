/** Loads the project's `ui-gate.config.mjs` and refuses anything missing, unknown or too loose. */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const CONFIG_FILE = "ui-gate.config.mjs";
export const CONTEXT_FILE = "docs/agents/ui-gate.md";

const SCHEMES = ["light", "dark"];
const DEFAULT_TAP_TARGET = 44; // WCAG 2.5.5 (AAA) and Apple's guidelines
const MINIMUM_TAP_TARGET = 24; // WCAG 2.5.8 (AA)
const REFLOW_WIDTH = 320; // WCAG 1.4.10
const DEFAULT_HEIGHT = 844;
const REASON_LENGTH = 15;
const SNIPPET_LENGTH = 12; // shorter than this matches whole families of findings

// What ties a rule to one page: where it is, or an identifier only that page has.
const PAGE_SPECIFIC =
  /\blocation\b|https?:\/\/|data-testid|getElementById|(querySelector(All)?|matches|closest)\(\s*["'`][^"'`]*#[\w-]/;

const anyScreenProblems = (where, code) =>
  PAGE_SPECIFIC.test(String(code))
    ? [`${where} names one page (a URL, location, test id or element id): rules hold on any screen`]
    : [];

const isObject =(value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isReason = (value) => isText(value) && value.trim().length >= REASON_LENGTH;
const isPattern = (value) => value instanceof RegExp && !/[gy]/.test(value.flags);
const isPatternList = (value) => Array.isArray(value) && value.every(isPattern);
const isNamedList = (names, known) =>
  Array.isArray(names) && names.length > 0 && names.every((name) => known.includes(name));

/** Problems with the keys of one object: something required is absent, or something is unknown. */
function keyProblems(where, value, required, optional = []) {
  if (!isObject(value)) return [`${where} must be an object`];
  const missing = required.filter((key) => !(key in value));
  const unknown = Object.keys(value).filter((key) => ![...required, ...optional].includes(key));
  return [
    ...missing.map((key) => `${where}.${key} is missing`),
    ...unknown.map((key) => `${where}.${key} is not a setting`),
  ];
}

const check = (ok, message) => (ok ? [] : [message]);

function surfaceProblems(name, surface) {
  const where = `surfaces.${name}`;
  const keys = keyProblems(
    where,
    surface,
    ["widths", "photograph", "design"],
    ["height", "tapTarget", "tapTargetReason", "colorSchemes", "oneSchemeReason"]
  );
  if (keys.length) return keys;

  const { widths, photograph, design, height, tapTarget, colorSchemes } = surface;
  const validWidths =
    Array.isArray(widths) && widths.length >= 2 && widths.every(Number.isInteger);
  return [
    ...check(validWidths, `${where}.widths needs at least two whole numbers`),
    ...check(
      !validWidths || Math.min(...widths) <= REFLOW_WIDTH,
      `${where}.widths must include ${REFLOW_WIDTH} or narrower`
    ),
    ...check(!validWidths || widths.includes(photograph), `${where}.photograph must be in widths`),
    ...check(design === null || isText(design), `${where}.design must be a file path or null`),
    ...check(height === undefined || Number.isInteger(height), `${where}.height must be a number`),
    ...check(
      tapTarget === undefined || (Number.isFinite(tapTarget) && tapTarget >= MINIMUM_TAP_TARGET),
      `${where}.tapTarget cannot be below ${MINIMUM_TAP_TARGET}`
    ),
    ...check(
      !(tapTarget < DEFAULT_TAP_TARGET) || isReason(surface.tapTargetReason),
      `${where}.tapTargetReason must say why targets are under ${DEFAULT_TAP_TARGET}px`
    ),
    ...check(
      colorSchemes === undefined || isNamedList(colorSchemes, SCHEMES),
      `${where}.colorSchemes may only list light and dark`
    ),
    ...check(
      !(colorSchemes && new Set(colorSchemes).size < 2) || isReason(surface.oneSchemeReason),
      `${where}.oneSchemeReason must say why the surface has one colour scheme`
    ),
  ];
}

function sourceRuleProblems(rule, index) {
  const where = `sourceRules[${index}]`;
  const keys = keyProblems(where, rule, ["name", "files", "node"]);
  if (keys.length) return keys;
  return [
    ...check(isText(rule.name), `${where}.name must be text`),
    ...check(isPattern(rule.files), `${where}.files must be a RegExp without g or y`),
    ...check(typeof rule.node === "function", `${where}.node must be a function`),
    ...anyScreenProblems(where, rule.node),
  ];
}

function renderRuleProblems(rule, index, surfaces) {
  const where = `renderRules[${index}]`;
  const keys = keyProblems(where, rule, ["name", "surfaces", "check"]);
  if (keys.length) return keys;
  return [
    ...check(isText(rule.name), `${where}.name must be text`),
    ...check(isNamedList(rule.surfaces, surfaces), `${where}.surfaces must name known surfaces`),
    ...check(typeof rule.check === "function", `${where}.check must be a function`),
    ...anyScreenProblems(where, rule.check),
  ];
}

function exceptionProblems(exception, index, surfaces) {
  const where = `exceptions[${index}]`;
  const keys = keyProblems(where, exception, ["antipattern", "snippet", "reason"], ["surfaces"]);
  if (keys.length) return keys;
  return [
    ...check(isText(exception.antipattern), `${where}.antipattern must be a detector rule id`),
    ...check(
      isText(exception.snippet) && exception.snippet.length >= SNIPPET_LENGTH,
      `${where}.snippet needs ${SNIPPET_LENGTH} characters or more of the finding it accepts`
    ),
    ...check(isReason(exception.reason), `${where}.reason must say why it is accepted`),
    ...check(
      exception.surfaces === undefined || isNamedList(exception.surfaces, surfaces),
      `${where}.surfaces must name known surfaces`
    ),
  ];
}

export function configProblems(config) {
  const lists = ["errorHeadings", "sourceRules", "renderRules", "exceptions"];
  const top = keyProblems("config", config, ["tools", "ui", "stories", "surfaces", ...lists]);
  if (top.length) return top;
  const notLists = lists.filter((key) => !Array.isArray(config[key]));
  if (notLists.length) return notLists.map((key) => `${key} must be a list, empty if unused`);

  const { tools, ui, stories, surfaces, errorHeadings, sourceRules, renderRules } = config;
  const uiKeys = keyProblems("ui", ui, ["include", "exclude"]);
  const toolKeys = keyProblems("tools", tools, ["playwright"], ["parser", "impeccable"]);
  if (!isObject(surfaces) || Object.keys(surfaces).length === 0) {
    return ["surfaces needs at least one surface"];
  }
  const names = Object.keys(surfaces);
  return [
    ...toolKeys,
    ...check(
      sourceRules.length === 0 || isText(tools?.parser),
      "tools.parser is needed to run sourceRules"
    ),
    ...uiKeys,
    ...check(
      uiKeys.length > 0 || (isPatternList(ui.include) && ui.include.length > 0),
      "ui.include needs at least one RegExp without g or y"
    ),
    ...check(uiKeys.length > 0 || isPatternList(ui.exclude), "ui.exclude must be a RegExp list"),
    ...check(stories === null || isText(stories?.dir), "stories must be null or { dir }"),
    ...check(errorHeadings.every(isText), "errorHeadings must be a list of text"),
    ...names.flatMap((name) => surfaceProblems(name, surfaces[name])),
    ...sourceRules.flatMap(sourceRuleProblems),
    ...renderRules.flatMap((rule, index) => renderRuleProblems(rule, index, names)),
    ...config.exceptions.flatMap((item, index) => exceptionProblems(item, index, names)),
  ];
}

const withDefaults = (surface) => ({
  height: DEFAULT_HEIGHT,
  tapTarget: DEFAULT_TAP_TARGET,
  ...surface,
  colorSchemes: SCHEMES.filter((scheme) => (surface.colorSchemes ?? SCHEMES).includes(scheme)),
});

/** The validated config of the project at `root`, with defaults filled in. */
export async function loadConfig(root) {
  const absent = [CONFIG_FILE, CONTEXT_FILE].filter((file) => !existsSync(join(root, file)));
  if (absent.length) throw new Error(`missing ${absent.join(" and ")}: run /setup-ui-gate`);

  const { default: config } = await import(pathToFileURL(join(root, CONFIG_FILE)).href);
  const problems = configProblems(config);
  const missingDesigns = problems.length
    ? []
    : Object.values(config.surfaces)
        .map((surface) => surface.design)
        .filter((design) => design && !existsSync(join(root, design)))
        .map((design) => `design doc ${design} does not exist`);
  const all = [...problems, ...missingDesigns];
  if (all.length) throw new Error(`${CONFIG_FILE}:\n  ${all.join("\n  ")}`);

  const surfaces = Object.fromEntries(
    Object.entries(config.surfaces).map(([name, surface]) => [name, withDefaults(surface)])
  );
  return { ...config, surfaces };
}
