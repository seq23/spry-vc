// This site is served straight from the repo root, so every file in the repo is a public URL unless
// something says otherwise. On 23 Dec 2026 https://spryvc.com/ was serving AGENTS.md, README.md and
// .gitignore to anyone who asked. Repo-internal files answer 404 here, on every host, before the asset
// is read. tests/middleware.check.mjs pins the list both ways (internal files 404, every page and
// asset the site uses still passes through).
const INTERNAL = [
  /^\/(scripts|tests|functions|node_modules|\.github|\.wrangler)(\/|$)/i,
  /\.(md|patch|diff|mjs|log)$/i,
  /^\/(package|package-lock)\.json$/i,
  /^\/playwright\.config\.js$/i,
  /^\/\.[^/]*$/, // dotfiles at the root (.gitignore, .env*); /.well-known/ is a folder and stays public
];

export function isInternalPath(pathname) {
  let p = pathname;
  try { p = decodeURIComponent(pathname); } catch { /* keep the raw path */ }
  return INTERNAL.some((re) => re.test(p));
}

// The *.pages.dev preview host serves the same pages as spryvc.com. The pages carry a canonical to
// spryvc.com; this adds the header-level defense so the preview URL is never indexed as a competing
// copy. Scoped to *.pages.dev by hostname: it must never appear on the custom domain.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (isInternalPath(url.pathname)) {
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const response = await context.next();
  if (!url.hostname.endsWith(".pages.dev")) return response;
  const tagged = new Response(response.body, response);
  tagged.headers.set("X-Robots-Tag", "noindex, nofollow");
  return tagged;
}
