const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { toFirefoxManifest, referencedFiles, RUNTIME_FILES } = require("../scripts/package.js");

const ROOT = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

test("every file the manifest references is in the package list", () => {
  const covered = (file) => RUNTIME_FILES.some((entry) => file === entry || file.startsWith(`${entry}/`));
  const missing = referencedFiles(manifest).filter((f) => !covered(f));
  assert.deepEqual(missing, []);
});

test("every page's scripts and styles are in the package list", () => {
  for (const page of ["popup.html", "welcome.html"]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    for (const [, src] of html.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|png))"/g)) {
      assert.ok(RUNTIME_FILES.includes(src), `${page} uses ${src}`);
    }
  }
});

test("dev-only files never ship", () => {
  for (const devOnly of ["lib/tldList.js", "scripts", "test", "docs", "store", "_metadata", "package.json"]) {
    assert.equal(RUNTIME_FILES.some((f) => f === devOnly || f.startsWith(`${devOnly}/`)), false, devOnly);
  }
});

test("the Firefox manifest uses an event page and declares no data collection", () => {
  const firefox = toFirefoxManifest(manifest);
  assert.equal(firefox.background.service_worker, undefined);
  assert.deepEqual(firefox.background.scripts.slice(-1), ["background.js"]);
  assert.ok(firefox.browser_specific_settings.gecko.id);
  assert.deepEqual(firefox.browser_specific_settings.gecko.data_collection_permissions, { required: ["none"] });
  assert.equal(firefox.minimum_chrome_version, undefined);
  // The Chrome manifest itself is untouched.
  assert.equal(manifest.background.service_worker, "background.js");
});
