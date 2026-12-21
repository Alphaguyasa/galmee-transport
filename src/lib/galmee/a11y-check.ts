/**
 * axe-core check for server-rendered markup, for tests that run under
 * `// @vitest-environment jsdom`. Renders `html` inside <main>, opens every
 * <dialog> (sheets call showModal() after hydration), and returns one line per
 * WCAG 2.1 A/AA violation, `"<rule>: <selectors>"`. Colour contrast is off here:
 * no stylesheet is loaded, and the tokens are checked by contrast.test.ts.
 */
import axe from "axe-core";

let canvasStubbed = false;

export async function axeViolations(html: string, lang: string): Promise<string[]> {
  if (!canvasStubbed && typeof HTMLCanvasElement !== "undefined") {
    // jsdom has no canvas; axe only uses it to spot icon-font ligatures, which Galmee does not use.
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    canvasStubbed = true;
  }
  document.documentElement.lang = lang;
  document.body.innerHTML = `<main>${html}</main>`;
  for (const d of document.querySelectorAll("dialog")) d.setAttribute("open", "");
  const res = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}
