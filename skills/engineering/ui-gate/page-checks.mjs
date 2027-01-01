/** The checks every surface gets, plus the project's render rules, run on the page as rendered. */

import { clipFindings } from "./clip.mjs";

const ERROR_HEADINGS = [
  "Oops!",
  "Application Error",
  "Unexpected Application Error!",
  "Something went wrong",
  "Error",
  "404",
  "500",
];

/**
 * Runs inside the page, so it must stay self-contained. Sets `window.uiGate`, the helpers that
 * the core checks and the project's render rules share.
 */
function installHelpers() {
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 1 &&
      rect.height > 1 &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
  };
  const ancestors = (element) =>
    element.parentElement ? [element.parentElement, ...ancestors(element.parentElement)] : [];
  const name = (element) => {
    const label = (element.getAttribute("aria-label") || element.textContent || "").trim();
    return `<${element.tagName.toLowerCase()}> "${label.slice(0, 40)}"`;
  };
  const elements = [...document.body.querySelectorAll("*")].filter(
    (element) => !element.closest("[aria-hidden=true], svg *") && isVisible(element)
  );
  window.uiGate = {
    TOLERANCE: 1,
    viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
    elements: () => elements,
    isVisible,
    ancestors,
    name,
  };
}

/** Runs inside the page. */
function inspectDocument({ tapTarget, errorHeadings }) {
  const { TOLERANCE, viewport, elements, isVisible, ancestors, name } = window.uiGate;
  const all = elements();
  const findings = [];

  // Error boundaries lay out cleanly, so they have to be recognised by their heading.
  const crashed = [...document.querySelectorAll("h1")].find((heading) =>
    errorHeadings.includes(heading.textContent.trim())
  );
  if (crashed) findings.push(`error screen: "${crashed.textContent.trim()}" instead of the page`);

  const mains = document.querySelectorAll("main").length;
  if (mains !== 1) {
    findings.push(`shell: expected one <main>, found ${mains} (screen wrapped twice?)`);
  }

  const scrollsSideways = (element) =>
    ["auto", "scroll"].includes(getComputedStyle(element).overflowX);
  const offscreen = all.filter((element) => {
    const rect = element.getBoundingClientRect();
    const outside = rect.left < -TOLERANCE || rect.right > viewport.width + TOLERANCE;
    return outside && !ancestors(element).some(scrollsSideways);
  });
  offscreen
    .filter((element) => !offscreen.includes(element.parentElement))
    .forEach((element) => findings.push(`off screen: ${name(element)}`));

  [...document.images]
    .filter((image) => image.complete && image.naturalWidth === 0 && isVisible(image))
    .forEach((image) => findings.push(`broken image: ${image.alt || image.src}`));

  // An open dialog hides the page behind it, so only its own controls can be tapped.
  const dialogs = all.filter((element) => element.matches("[role=dialog], [role=alertdialog]"));
  const controls = [
    "button, a[href], input, select, textarea, summary",
    "[role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=menuitem]",
  ].join(", ");
  // A link or disclosure that looks like plain text is sized by its text; padding it into a
  // button-sized target is not wanted.
  const isTextLink = (element) => {
    if (!element.matches("a[href], summary") || !element.textContent.trim()) return false;
    const style = getComputedStyle(element);
    // An inline link may wrap a span or an icon; a laid-out one with children is a control.
    if (element.childElementCount > 0 && style.display !== "inline") return false;
    const transparent = ["transparent", "rgba(0, 0, 0, 0)"].includes(style.backgroundColor);
    // A bottom border alone is an underline.
    const borderless = ["Top", "Right", "Left"].every(
      (side) => Number.parseFloat(style[`border${side}Width`]) === 0
    );
    return transparent && borderless && style.boxShadow === "none" && style.backgroundImage === "none";
  };
  all
    .filter((element) => element.matches(controls) && !isTextLink(element))
    .filter((element) => dialogs.length === 0 || dialogs.some((d) => d.contains(element)))
    // A link inside a sentence is sized by its text.
    .filter((element) => !element.closest("p"))
    .forEach((element) => {
      const label = element.matches("[type=checkbox], [type=radio], [role=checkbox], [role=radio]")
        ? element.closest("label")
        : null;
      const { width, height } = (label ?? element).getBoundingClientRect();
      if (width >= tapTarget - 0.5 && height >= tapTarget - 0.5) return;
      findings.push(
        `tap target: ${name(element)} is ${Math.round(width)}x${Math.round(height)}, needs ${tapTarget}x${tapTarget}`
      );
    });

  // The browser's own arrow ignores the field's padding, so a select draws its chevron itself:
  // 8 to 20px inside the end edge, with the text kept clear of it.
  const chevronFault = (select) => {
    const style = getComputedStyle(select);
    if (style.appearance !== "none") return "uses the browser's arrow; draw the chevron yourself";
    const box = select.getBoundingClientRect();
    const rtl = style.direction === "rtl";
    const padding = Number.parseFloat(rtl ? style.paddingLeft : style.paddingRight);
    const icon = [...select.parentElement.querySelectorAll("svg")]
      .map((svg) => svg.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.left < box.right && rect.right > box.left)
      .filter((rect) => (rtl ? rect.left + rect.right < box.left + box.right : rect.left + rect.right > box.left + box.right))
      .sort((a, b) => (rtl ? a.left - b.left : b.right - a.right))[0];
    if (!icon) {
      return style.backgroundImage !== "none" && padding < 32
        ? "text can run under the chevron; pad the end by 32px or more"
        : null;
    }
    const gap = rtl ? icon.left - box.left : box.right - icon.right;
    if (gap < 8 - TOLERANCE || gap > 20 + TOLERANCE) {
      return `chevron is ${Math.round(gap)}px from the edge, needs 8 to 20px`;
    }
    const reserved = rtl ? icon.right - box.left : box.right - icon.left;
    return padding < reserved + 4 - TOLERANCE ? "text can run under the chevron" : null;
  };
  all
    .filter((element) => element.matches("select:not([multiple])") && element.size <= 1)
    .forEach((select) => {
      const fault = chevronFault(select);
      if (fault) findings.push(`select chevron: ${name(select)} ${fault}`);
    });

  // iOS zooms the page when a focused field's text is under 16px.
  const untyped = ["checkbox", "radio", "range", "file", "color", "button", "submit", "reset", "image", "hidden"]
    .map((type) => `[type=${type}]`)
    .join(", ");
  if (viewport.width < 640) {
    all
      .filter((element) => element.matches("input, select, textarea") && !element.matches(untyped))
      .filter((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 16)
      .forEach((element) =>
        findings.push(`phone text: ${name(element)} is under 16px, which zooms the page on phones`)
      );
  }

  // A switch reads as a track only when it is clearly wider than tall.
  all
    .filter((element) => element.matches("[role=switch]"))
    .forEach((element) => {
      const style = getComputedStyle(element);
      const unpainted =
        ["transparent", "rgba(0, 0, 0, 0)"].includes(style.backgroundColor) &&
        Number.parseFloat(style.borderTopWidth) === 0;
      const { width, height } = element.getBoundingClientRect();
      if (unpainted || height < 16 || width / height >= 1.5) return;
      findings.push(
        `squashed switch: ${name(element)} is ${Math.round(width)}x${Math.round(height)}, needs a width of 1.5 heights or more`
      );
    });

  // A bordered box that is too small for its content lets it run over the border. Positioned,
  // transformed and pulled (negative margin) children overlap on purpose.
  const bordered = (style) =>
    ["Top", "Right", "Bottom", "Left"].every(
      (side) =>
        Number.parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none"
    );
  const placedOnPurpose = (style) =>
    ["absolute", "fixed", "sticky"].includes(style.position) ||
    style.transform !== "none" ||
    style.translate !== "none" ||
    ["Top", "Right", "Bottom", "Left"].some((side) => Number.parseFloat(style[`margin${side}`]) < 0);
  all
    .filter((element) => {
      const style = getComputedStyle(element);
      return bordered(style) && style.overflowX === "visible" && style.overflowY === "visible";
    })
    .filter((element) => !element.matches("table, fieldset, tr, td, th"))
    .forEach((element) => {
      const box = element.getBoundingClientRect();
      const spill = [...element.children]
        .filter((child) => isVisible(child) && !placedOnPurpose(getComputedStyle(child)))
        .map((child) => {
          const rect = child.getBoundingClientRect();
          return Math.max(box.left - rect.left, rect.right - box.right, box.top - rect.top, rect.bottom - box.bottom);
        })
        .reduce((most, by) => Math.max(most, by), 0);
      if (spill >= 0.5) {
        findings.push(`content spills out of ${name(element)} by ${Math.round(spill * 10) / 10}px`);
      }
    });

  // A focus ring paints outside the box, so an ancestor that clips cuts it off. The painted edge
  // is the further of the outline (rect + offset + width) and the widest non-inset shadow spread.
  const paints = (element) => {
    const style = getComputedStyle(element);
    const outline =
      style.outlineStyle === "none"
        ? 0
        : (Number.parseFloat(style.outlineWidth) || 0) +
          (Number.parseFloat(style.outlineOffset) || 0);
    const spreads = (style.boxShadow || "")
      .split(/,(?![^(]*\))/)
      .filter((shadow) => !shadow.includes("inset"))
      .map(
        (shadow) =>
          Number.parseFloat(shadow.replace(/\([^)]*\)/g, "").match(/-?[\d.]+px/g)?.[3]) || 0
      );
    return Math.max(outline, ...spreads, 0);
  };
  const clips = (element) => {
    const style = getComputedStyle(element);
    return style.overflowX !== "visible" || style.overflowY !== "visible";
  };
  const containsPaint = (element) => getComputedStyle(element).contain !== "none";
  const paddingBox = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const border = (side) => Number.parseFloat(style[`border${side}Width`]) || 0;
    return {
      left: rect.left + border("Left"),
      top: rect.top + border("Top"),
      right: rect.right - border("Right"),
      bottom: rect.bottom - border("Bottom"),
    };
  };
  const selector = (element) => {
    const id = element.id
      ? `#${element.id}`
      : [...element.classList]
          .slice(0, 2)
          .map((className) => `.${className}`)
          .join("");
    return `${element.tagName.toLowerCase()}${id}`;
  };
  // Focused one by one, because the ring only paints while the element holds focus. This pass
  // only picks candidates near a clip; the visual check that follows proves each one in pixels.
  const clipCandidates = () => {
    const restore = document.activeElement;
    const geometric = new Set();
    const candidates = [];
    all
      .filter((element) => element.matches("button, a[href], input, select, textarea, [tabindex]"))
      // Absolutely positioned boxes escape clips that sit below their containing block.
      .filter((element) => !["absolute", "fixed"].includes(getComputedStyle(element).position))
      .forEach((element) => {
        element.focus({ focusVisible: true, preventScroll: true });
        const ring = paints(element);
        if (!ring) return;
        const clippers = ancestors(element).filter(
          (ancestor) =>
            clips(ancestor) ||
            containsPaint(ancestor) ||
            getComputedStyle(ancestor).clipPath !== "none"
        );
        if (clippers.length === 0) return;
        const rect = element.getBoundingClientRect();
        const extent = {
          left: rect.left - ring,
          top: rect.top - ring,
          right: rect.right + ring,
          bottom: rect.bottom + ring,
        };
        // Overflow and paint containment cut at the padding box, so a crossing there is a cut. A
        // clip-path can sit anywhere inside the box, so anything below one counts as a candidate.
        const crosses = (ancestor) => {
          const box = paddingBox(ancestor);
          return (
            extent.left < box.left ||
            extent.top < box.top ||
            extent.right > box.right ||
            extent.bottom > box.bottom
          );
        };
        const cut = clippers.find(
          (ancestor) => (clips(ancestor) || containsPaint(ancestor)) && crosses(ancestor)
        );
        const path = clippers.find((ancestor) => getComputedStyle(ancestor).clipPath !== "none");
        if (!cut && !path) return;
        // A scrolled clip shifts all of its content when the clip is lifted, which the pixel diff
        // cannot tell from a revealed ring, so scrolled clips keep the geometric verdict of this
        // state instead of the visual one.
        if (
          clippers.some(
            (ancestor) => clips(ancestor) && (ancestor.scrollLeft || ancestor.scrollTop)
          )
        ) {
          geometric.add(`focus ring clipped by ${selector(cut ?? path)}`);
          return;
        }
        const id = String(candidates.length);
        element.setAttribute("data-ui-gate-clip", id);
        candidates.push({ id, ring, culprit: selector(cut ?? path) });
      });
    findings.push(...geometric);
    document.activeElement.blur();
    if (restore !== document.body) restore?.focus({ preventScroll: true });
    return candidates;
  };

  return { findings, candidates: clipCandidates() };
}

/** Runs inside the page: marked elements that cannot be seen without scrolling. */
function hiddenOnOpen(marker) {
  const { viewport, isVisible, name, TOLERANCE } = window.uiGate;
  const seen = (element) => {
    const rect = element.getBoundingClientRect();
    const inside =
      rect.left >= -TOLERANCE &&
      rect.top >= -TOLERANCE &&
      rect.right <= viewport.width + TOLERANCE &&
      rect.bottom <= viewport.height + TOLERANCE;
    if (!inside || !isVisible(element)) return false;
    // A sticky bar or an overlay on top of it hides it just as well as being scrolled away.
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return element.contains(top);
  };
  return (
    [...document.querySelectorAll(marker)]
      // A copy that is not laid out at this width has nothing to show.
      .filter((element) => element.getClientRects().length > 0)
      .filter((element) => !seen(element))
      .map(name)
  );
}

/** Call before any scrolling: what is marked `data-ui-gate="on-open"` must be on the first view. */
export async function onOpenFindings(page) {
  await page.evaluate(installHelpers);
  const hidden = await page.evaluate(hiddenOnOpen, '[data-ui-gate="on-open"]');
  return hidden.map((element) => `not visible on open: ${element}`);
}

async function ruleFindings(page, rule) {
  try {
    const messages = await page.evaluate(rule.check);
    return messages.map((message) => `${rule.name}: ${message}`);
  } catch (error) {
    return [`${rule.name}: the rule did not run: ${error.message.split("\n")[0]}`];
  }
}

/** Findings for the page as it is now. `surface` is a loaded surface config. */
export async function pageFindings(page, { surface, rules = [], errorHeadings = [], out }) {
  await page.evaluate(installHelpers);
  const { findings, candidates } = await page.evaluate(inspectDocument, {
    tapTarget: surface.tapTarget,
    errorHeadings: [...ERROR_HEADINGS, ...errorHeadings],
  });
  const custom = [];
  for (const rule of rules) custom.push(...(await ruleFindings(page, rule)));
  const clipped = await clipFindings(page, candidates, out);
  return [...new Set([...findings, ...custom, ...clipped])];
}
