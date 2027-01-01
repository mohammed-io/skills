/** Proves in pixels that a focus ring near a clipping ancestor is really cut off. */

import { writeFileSync } from "node:fs";

const CLIP_PAD = 8; // crop margin around the focused element, px
const CLIP_CHANNEL = 8; // per-channel drift a pixel may show before it counts as changed
const CLIP_PIXELS = 2; // changed pixels in the ring's band that prove a cut ring

/** Runs inside the page: brings one candidate into view and measures the crop and the masks. */
async function prepareClipShot({ id, pad, ring }) {
  const element = document.querySelector(`[data-ui-gate-clip="${id}"]`);
  if (!element) return null;
  element.focus({ focusVisible: true, preventScroll: true });
  const scrollable = (node) => {
    const style = getComputedStyle(node);
    return ["auto", "scroll", "hidden"].some((value) =>
      [style.overflowX, style.overflowY].includes(value)
    );
  };
  // The scrollIntoView below moves every scroller above the element; remember them to undo it.
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (scrollable(node)) {
      node.setAttribute(
        "data-ui-gate-scroll",
        JSON.stringify({ left: node.scrollLeft, top: node.scrollTop })
      );
    }
  }
  document.documentElement.setAttribute(
    "data-ui-gate-window",
    JSON.stringify({ left: window.scrollX, top: window.scrollY })
  );
  // Reveal-scrolling a clip would resolve the very cut being judged, so the check falls back to
  // the geometry the pre-filter measured when the element can only be reached through a clip.
  const clipsAbove = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      clipsAbove.push([node, node.scrollLeft, node.scrollTop]);
    }
  }
  element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  if (
    clipsAbove.some(([node, left, top]) => node.scrollLeft !== left || node.scrollTop !== top)
  ) {
    return { fallback: true };
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const rect = element.getBoundingClientRect();
  const margin = Math.max(pad, ring + 2);
  const left = Math.max(0, Math.floor(rect.left - margin));
  const top = Math.max(0, Math.floor(rect.top - margin));
  const region = {
    x: left,
    y: top,
    width: Math.min(document.documentElement.clientWidth, Math.ceil(rect.right + margin)) - left,
    height: Math.min(window.innerHeight, Math.ceil(rect.bottom + margin)) - top,
  };
  if (region.width <= 0 || region.height <= 0) return null;
  // Pixels inside an ancestor can shuffle when its clip is lifted (a scrollbar going away, for
  // one), so they are masked out. Only the band the ring can paint into, just beyond the clip
  // edge, proves the ring; content revealed further out belongs to other boxes, not to it.
  const band = {
    x: Math.floor(rect.left - ring - 1) - region.x,
    y: Math.floor(rect.top - ring - 1) - region.y,
    width: Math.ceil(rect.right + ring + 1) - Math.floor(rect.left - ring - 1),
    height: Math.ceil(rect.bottom + ring + 1) - Math.floor(rect.top - ring - 1),
  };
  const masks = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const clipsContent =
      style.overflowX !== "visible" || style.overflowY !== "visible" || style.contain !== "none";
    if (!clipsContent) continue;
    const box = node.getBoundingClientRect();
    const border = (side) => Number.parseFloat(style[`border${side}Width`]) || 0;
    const boxLeft = Math.round(box.left + border("Left"));
    const boxTop = Math.round(box.top + border("Top"));
    masks.push({
      x: boxLeft - region.x,
      y: boxTop - region.y,
      width: Math.round(box.right - border("Right")) - boxLeft,
      height: Math.round(box.bottom - border("Bottom")) - boxTop,
    });
  }
  return { region, band, masks };
}

/** Runs inside the page: lifts every clip above the candidate, saving the original styles on it. */
function unclipCandidate({ id }) {
  const element = document.querySelector(`[data-ui-gate-clip="${id}"]`);
  if (!element) return false;
  const toggle = (node, property, value) => {
    const saved = JSON.parse(node.getAttribute("data-ui-gate-unclip") || "{}");
    saved[property] = node.style[property];
    node.style[property] = value;
    node.setAttribute("data-ui-gate-unclip", JSON.stringify(saved));
  };
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      toggle(node, "overflowX", "visible");
      toggle(node, "overflowY", "visible");
    }
    if (style.clipPath !== "none") toggle(node, "clipPath", "none");
    if (style.contain !== "none") toggle(node, "contain", "none");
  }
  // A caret blinks on its own clock, so an input's pixels would drift between the two shots.
  toggle(element, "caretColor", "transparent");
  return true;
}

/** Runs inside the page: decodes both crops and counts pixels that differ in the ring's band. */
async function countChangedPixels({ first, second, band, masks, channel }) {
  const pixels = async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };
  const [before, after] = await Promise.all([pixels(first), pixels(second)]);
  const width = Math.min(before.width, after.width);
  const height = Math.min(before.height, after.height);
  const masked = (x, y) =>
    masks.some((box) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height);
  const inBand = (x, y) =>
    x >= band.x && x < band.x + band.width && y >= band.y && y < band.y + band.height;
  const drifts = (x, y) => {
    const at = (image) => (y * image.width + x) * 4;
    const beforeAt = at(before);
    const afterAt = at(after);
    return [0, 1, 2, 3].some(
      (shift) => Math.abs(before.data[beforeAt + shift] - after.data[afterAt + shift]) > channel
    );
  };
  let changed = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (inBand(x, y) && !masked(x, y) && drifts(x, y)) changed += 1;
    }
  }
  return changed;
}

/** Runs inside the page: puts back the styles, scrolls and focus that the clip check borrowed. */
function restoreAfterClipShot() {
  document.querySelectorAll("[data-ui-gate-unclip]").forEach((node) => {
    const saved = JSON.parse(node.getAttribute("data-ui-gate-unclip"));
    for (const [property, value] of Object.entries(saved)) node.style[property] = value;
    node.removeAttribute("data-ui-gate-unclip");
  });
  document.querySelectorAll("[data-ui-gate-scroll]").forEach((node) => {
    const { left, top } = JSON.parse(node.getAttribute("data-ui-gate-scroll"));
    node.scrollTo({ left, top, behavior: "instant" });
    node.removeAttribute("data-ui-gate-scroll");
  });
  const saved = JSON.parse(document.documentElement.getAttribute("data-ui-gate-window") || "null");
  if (saved) scrollTo({ left: saved.left, top: saved.top, behavior: "instant" });
  document.documentElement.removeAttribute("data-ui-gate-window");
  const active = document.activeElement;
  if (active && active !== document.body) active.blur();
}

/** Runs inside the page once per render: hands focus back and strips the marks from the DOM. */
function finishClipCheck() {
  const focused = document.querySelector("[data-ui-gate-focus]");
  if (focused) focused.focus({ preventScroll: true });
  document.querySelectorAll("[data-ui-gate-clip], [data-ui-gate-focus]").forEach((node) => {
    node.removeAttribute("data-ui-gate-clip");
    node.removeAttribute("data-ui-gate-focus");
  });
}

let clipCrops = 0; // crops are numbered across one render, so every finding gets its own file

/** Proves each candidate with two crops: as rendered, and with every clip above it lifted. */
export async function clipFindings(page, candidates, out) {
  if (candidates.length === 0) return [];
  const findings = [];
  const reported = new Set();
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active && active !== document.body) active.setAttribute("data-ui-gate-focus", "");
  });
  for (const candidate of candidates) {
    try {
      const prepared = await page.evaluate(prepareClipShot, {
        id: candidate.id,
        pad: CLIP_PAD,
        ring: candidate.ring,
      });
      if (!prepared) continue;
      if (prepared.fallback) {
        findings.push(`focus ring clipped by ${candidate.culprit}`);
        continue;
      }
      const clipped = await page.screenshot({ clip: prepared.region, animations: "disabled" });
      if (!(await page.evaluate(unclipCandidate, { id: candidate.id }))) continue;
      const lifted = await page.screenshot({ clip: prepared.region, animations: "disabled" });
      const changed = await page.evaluate(countChangedPixels, {
        first: clipped.toString("base64"),
        second: lifted.toString("base64"),
        band: prepared.band,
        masks: prepared.masks,
        channel: CLIP_CHANNEL,
      });
      if (changed <= CLIP_PIXELS || reported.has(candidate.culprit)) continue;
      reported.add(candidate.culprit);
      findings.push(`focus ring clipped by ${candidate.culprit}`);
      clipCrops += 1;
      if (out) writeFileSync(`${out}-clip-${clipCrops}.png`, clipped);
    } catch {
      // The element may have re-rendered away between the passes; the next width looks again.
    } finally {
      await page.evaluate(restoreAfterClipShot).catch(() => {});
    }
  }
  await page.evaluate(finishClipCheck);
  return findings;
}
