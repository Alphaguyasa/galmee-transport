// Screenshots of every screen at 360 and 1280 px in Amharic and English (the frontend guidelines step 3).
// Usage: npm run build && npx next start -p 3123 &  then  npm run screenshots
// Logged-in screens need SHOT_EMAIL and SHOT_PASSWORD (a demo account; never commit them).
// Needs Playwright with Chromium (`npx playwright install chromium` on a new machine).
// Every screen is also run through axe-core (WCAG 2.1 A/AA, colour contrast included, since the real
// stylesheet is loaded here); violations are listed with the other problems. SHOTS=0 skips the PNGs.
// Each screen is checked in the light and the dark theme (THEMES=light,dark,system to choose; "system" runs
// with the browser set to dark). PNGs of the dark theme get a -dark suffix.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, Playwright resolves via require
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3123";
const OUT = "docs/screenshots";
const PUBLIC = ["/login", "/signup", "/offline"];
const PRIVATE = ["/", "/parcels", "/cash", "/reports", "/setup"];
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 1280, height: 800 },
];
const LOCALES = ["am", "en"];

const AXE = require.resolve("axe-core/axe.min.js");
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const SHOTS = process.env.SHOTS !== "0";
const THEMES = (process.env.THEMES ?? "light,dark").split(",").map((t) => t.trim()).filter(Boolean);

const slug = (path) => (path === "/" ? "home" : path.slice(1).replaceAll("/", "-"));
const problems = [];

async function main() {
const browser = await chromium.launch();
for (const theme of THEMES) {
for (const locale of LOCALES) {
  for (const viewport of VIEWPORTS) {
    const tag = `${theme} ${locale} ${viewport.width}`;
    const context = await browser.newContext({ viewport, colorScheme: theme === "light" ? "light" : "dark" });
    await context.addCookies([
      { name: "galmee_locale", value: locale, url: BASE },
      { name: "galmee-theme", value: theme, url: BASE },
    ]);
    const page = await context.newPage();
    page.on("console", (m) => m.type() === "error" && problems.push(`${tag} ${page.url()}: ${m.text()}`));

    let paths = PUBLIC;
    if (process.env.SHOT_EMAIL && process.env.SHOT_PASSWORD) {
      await page.goto(`${BASE}/login`);
      await page.fill("#email", process.env.SHOT_EMAIL);
      await page.fill("#password", process.env.SHOT_PASSWORD);
      await Promise.all([page.waitForURL(`${BASE}/`), page.click("button[type=submit]")]);
      paths = [...PRIVATE, "/offline"];
    }

    for (const path of paths) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (overflow) problems.push(`${tag} ${path}: horizontal scroll`);
      await page.addScriptTag({ path: AXE });
      const violations = await page.evaluate(async (tags) => {
        const res = await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
        return res.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
      }, AXE_TAGS);
      for (const v of violations) problems.push(`${tag} ${path}: axe ${v}`);
      if (SHOTS) await page.screenshot({ path: `${OUT}/${slug(path)}-${locale}-${viewport.width}${theme === "light" ? "" : `-${theme}`}.png`, fullPage: true });
    }
    await context.close();
  }
}
}
await browser.close();

if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${SHOTS ? "Screenshots saved, n" : "N"}o console errors, no horizontal scroll, no axe violations.`);
}
}

main();
