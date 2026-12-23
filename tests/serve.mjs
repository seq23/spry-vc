// A small stand-in for Cloudflare Pages, used only by the browser tests: clean URLs (a ".html" address
// redirects to the extensionless one), "/x" -> "/x/" for folders, _redirects, 404.html with a real 404,
// and the real functions/_middleware.js in front of every request. Serves the repo root.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { onRequest } from "../functions/_middleware.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 4173);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
const redirects = fs.existsSync(path.join(ROOT, "_redirects"))
  ? fs.readFileSync(path.join(ROOT, "_redirects"), "utf8").split("\n").map((l) => l.trim().split(/\s+/)).filter((p) => p.length === 3)
  : [];

function file(p) { try { return fs.statSync(p).isFile() ? p : null; } catch { return null; } }
function send(body, status, type, extra = {}) { return new Response(body, { status, headers: { "content-type": type, ...extra } }); }

function asset(pathname) {
  for (const [from, to, code] of redirects) if (pathname === from) return send("", Number(code), "text/plain", { location: to });
  if (pathname.endsWith(".html") && pathname !== "/404.html") {
    return send("", 308, "text/plain", { location: pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "") });
  }
  const clean = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const direct = file(path.join(ROOT, clean));
  if (direct) return send(fs.readFileSync(direct), 200, TYPES[path.extname(direct)] || "application/octet-stream");
  const page = file(path.join(ROOT, clean, "index.html"));
  if (page && pathname.endsWith("/")) return send(fs.readFileSync(page), 200, TYPES[".html"]);
  if (page) return send("", 308, "text/plain", { location: pathname + "/" });
  const flat = file(path.join(ROOT, clean + ".html"));
  if (flat) return send(fs.readFileSync(flat), 200, TYPES[".html"]);
  return send(fs.readFileSync(path.join(ROOT, "404.html")), 404, TYPES[".html"]);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const out = await onRequest({ request: new Request(url, { method: req.method }), next: async () => asset(decodeURIComponent(url.pathname)) });
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`serving ${ROOT} on ${PORT}`));
