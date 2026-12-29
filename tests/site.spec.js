// The customer walk, in a real browser, at phone and desktop widths: every page, every link, the footer
// disclosure, the gate form, 404s, SEO tags. Never submits anything real (the site has no real form).
import { test, expect } from "@playwright/test";

const SITE = "https://spryvc.com";
const PAGES = ["/", "/ventures/", "/strategies/", "/labs/", "/contact/", "/portal/",
  "/legal/privacy", "/legal/terms", "/legal/disclosures"];
const WIDTHS = [{ name: "320", width: 320, height: 640 }, { name: "390", width: 390, height: 780 }, { name: "desktop", width: 1280, height: 800 }];

for (const vp of WIDTHS) {
  test.describe(`at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const p of PAGES) {
      test(`${p}: loads, no sideways scroll, one h1, canonical is its own address`, async ({ page }) => {
        const res = await page.goto(p);
        expect(res.status()).toBe(200);
        expect(await page.locator("h1").count()).toBe(1);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
        const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
        expect(canonical).toBe(SITE + p);
        expect(await page.title()).toMatch(/SPRY/);
        expect(await page.locator('meta[name="description"]').getAttribute("content")).toBeTruthy();
      });

      test(`${p}: the broker-dealer disclosure is on the page, readable, and its links work`, async ({ page }) => {
        await page.goto(p);
        const box = page.locator(".site-footer .disclosure");
        await expect(box).toContainText("Rainmaker Securities, LLC");
        await expect(box).toContainText("RMS is not an affiliate of Spry Ventures");
        await expect(box).toContainText("All securities transactions conducted by Sequoia Taylor will be conducted via RMS");
        await expect(box.locator('a[href="https://brokercheck.finra.org/"]')).toHaveCount(1);
        // Readable: real size and contrast, never faded by opacity (it was 9px at 40% x 32% opacity).
        const look = await box.evaluate((el) => {
          const parse = (c) => c.match(/[\d.]+/g).map(Number);
          const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
          let opacity = 1;
          for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
          const [r, g, b, a = 1] = parse(getComputedStyle(el).color);
          const bg = parse(getComputedStyle(el.closest(".site-footer")).backgroundColor);
          const k = a * opacity;
          const mix = [r, g, b].map((v, i) => v * k + bg[i] * (1 - k));
          const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x);
          return { size: parseFloat(getComputedStyle(el).fontSize), opacity, contrast: (l1 + 0.05) / (l2 + 0.05) };
        });
        expect(look.size).toBeGreaterThanOrEqual(12);
        expect(look.opacity).toBe(1);
        expect(look.contrast).toBeGreaterThanOrEqual(4.5);
      });

      test(`${p}: every on-site link answers 200 on the first request`, async ({ page, request }) => {
        await page.goto(p);
        const hrefs = await page.locator("a[href^='/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
        expect(hrefs.length).toBeGreaterThan(0);
        for (const h of hrefs) {
          const r = await request.get(h, { maxRedirects: 0 });
          expect(r.status(), `${p} links to ${h}`).toBe(200);
        }
      });
    }

    test("nav, footer and form controls are big enough to tap", async ({ page }) => {
      test.skip(vp.width > 600, "tap size is a phone check");
      for (const p of ["/", "/ventures/", "/contact/"]) {
        await page.goto(p);
        const small = await page.locator(".topnav a, .footer-links a, .gate-form input, .gate-form button").evaluateAll((els) =>
          els.map((e) => ({ t: (e.textContent || e.name || "").trim(), h: e.getBoundingClientRect().height })).filter((x) => x.h < 43));
        expect(small, `${p} has small tap targets`).toEqual([]);
      }
    });
  });
}

test("the client-access form tells the person what happened and stays on the page", async ({ page }) => {
  for (const p of ["/ventures/", "/strategies/"]) {
    await page.goto(p);
    const input = page.getByLabel("Password");
    await page.getByRole("button", { name: "Enter" }).click();
    await expect(page.locator("[data-gate-message]")).toHaveText("Enter the password.");
    await input.fill("not-the-password");
    await page.getByRole("button", { name: "Enter" }).click();
    await expect(page.locator("[data-gate-message]")).toHaveText("Incorrect password.");
    expect(new URL(page.url()).pathname).toBe(p);
  }
});

test("the gate form is styled for the dark page (not a white browser default)", async ({ page }) => {
  await page.goto("/ventures/");
  const bg = await page.locator(".gate-form input").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toBe("rgb(255, 255, 255)");
});

test("the sitemap lists exactly the indexable pages, by the address that answers 200", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs.length).toBeGreaterThan(0);
  for (const loc of locs) {
    expect(loc.startsWith(SITE)).toBe(true);
    const r = await request.get(loc.slice(SITE.length), { maxRedirects: 0 });
    expect(r.status(), loc).toBe(200);
  }
  const indexable = PAGES.filter((p) => p !== "/portal/").map((p) => SITE + p).sort();
  expect(locs.slice().sort()).toEqual(indexable);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
});

test("the placeholder client area is kept out of search", async ({ page }) => {
  await page.goto("/portal/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("an address that does not exist is a real 404 that points home, never the home page", async ({ page, request }) => {
  const res = await page.goto("/nope");
  expect(res.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText("That page is not here.");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("link", { name: "home page" })).toHaveAttribute("href", "/");
  expect((await request.get("/legal/nope.html", { maxRedirects: 0 })).status()).toBe(308);
});

test("search and sharing basics: favicon, social tags, organisation data on the home page", async ({ page, request }) => {
  for (const p of PAGES) {
    await page.goto(p);
    const icon = await page.locator('link[rel="icon"]').getAttribute("href");
    expect((await request.get(icon)).status(), `${p} favicon`).toBe(200);
    for (const prop of ["og:title", "og:description", "og:url", "og:image"]) {
      expect(await page.locator(`meta[property="${prop}"]`).getAttribute("content"), `${p} ${prop}`).toBeTruthy();
    }
    expect(await page.locator('meta[property="og:url"]').getAttribute("content")).toBe(SITE + p);
  }
  await page.goto("/");
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
  expect(ld["@type"]).toBe("Organization");
  expect(ld.url).toBe(SITE + "/");
  await expect(page.locator(".tagline")).toContainText("private markets platform");
});

test("security.txt is at the standard address and the old one points to it", async ({ request }) => {
  const r = await request.get("/.well-known/security.txt");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("text/plain");
  expect(await r.text()).toContain("Contact: mailto:info@spryvc.com");
  const old = await request.get("/security.txt", { maxRedirects: 0 });
  expect([301, 308]).toContain(old.status());
  expect(old.headers().location).toBe("/.well-known/security.txt");
});

test("labs links go to current homes, not expired or re-pointed domains", async ({ page }) => {
  await page.goto("/labs/");
  const hrefs = await page.locator(".experiment-item").evaluateAll((as) => as.map((a) => a.href));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const bad of ["https://industryguides.com", "https://heygetonmylevel.com", "https://spryexecutiveos.com"]) {
    expect(hrefs.some((h) => h.startsWith(bad)), bad).toBe(false);
  }
  expect(hrefs).toContain("https://theindustryguides.com/");
  expect(hrefs).toContain("https://billionairehighperformancecoach.com/");
  expect(hrefs).toContain("https://levels.time-2-read.com/");
});

test("the contact page gives a seller somewhere to go: one working email link", async ({ page }) => {
  await page.goto("/contact/");
  await expect(page.locator("main a[href='mailto:info@spryvc.com']")).toHaveCount(1);
});
