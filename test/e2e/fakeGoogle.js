// A local HTTPS stand-in for Google Search, so the end-to-end tests are
// deterministic and never hit Google's bot checks. Chromium is pointed at it
// with --host-resolver-rules, so the URL in the address bar (and the one the
// DNR rules see) is still https://www.google.com/search?...
//
// It copies only what the extension depends on: /search with the view tabs
// (All has no udm, Images is udm=2, News is tbm=nws, Web is udm=14), a search
// box that keeps the current udm like Google's does, and an "AI Overview"
// heading that only the unfiltered view shows.
const https = require("https");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

function selfSignedCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiob-fake-google-"));
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-keyout", key, "-out", cert, "-subj", "/CN=www.google.com",
  ], { stdio: "ignore" });
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), dir };
}

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function searchPage(url) {
  const q = url.searchParams.get("q") || "";
  const udm = url.searchParams.get("udm");
  const tbm = url.searchParams.get("tbm");
  const link = (params) => `/search?${new URLSearchParams({ q, ...params })}`;
  const view = udm === "14" ? "Web results" : tbm === "nws" ? "News results" : udm ? `View ${udm}` : "AI Overview";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(q)} - Fake Google Search</title></head>
<body>
  <form action="/search" role="search">
    <input type="search" name="q" value="${escapeHtml(q)}" aria-label="Search">
    ${udm ? `<input type="hidden" name="udm" value="${escapeHtml(udm)}">` : ""}
  </form>
  <nav>
    <a href="${link({ udm: "50" })}">AI Mode</a>
    <a href="${link({ sca_esv: "fake", source: "lnms" })}">All</a>
    <a href="${link({ udm: "2" })}">Images</a>
    <a href="${link({ tbm: "nws" })}">News</a>
    ${udm === "14" ? "<span>Web</span>" : `<a href="${link({ udm: "14" })}">Web</a>`}
  </nav>
  <h2>${view}</h2>
  <p>Result for ${escapeHtml(q)}</p>
  <div style="height: 2000px"></div>
</body></html>`;
}

// Resolves to { port, close() }.
function startFakeGoogle() {
  const { key, cert, dir } = selfSignedCert();
  const server = https.createServer({ key, cert }, (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host}`);
    if (url.pathname === "/search") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(searchPage(url));
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        close: () =>
          new Promise((done) => {
            server.close(done);
            fs.rmSync(dir, { recursive: true, force: true });
          }),
      });
    });
  });
}

module.exports = { startFakeGoogle };
