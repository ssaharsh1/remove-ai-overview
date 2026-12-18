// Builds the store packages from an explicit list of runtime files, so tests,
// dev scripts, docs, and Chrome's generated _metadata/ never ship.
//
//   npm run package            dist/chrome/, dist/firefox/ and their .zip files
//   node scripts/package.js --no-zip    folders only (used by npm run test:e2e)
//
// The Chrome zip is also the Edge Add-ons package.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const args = new Set(process.argv.slice(2));

const RUNTIME_FILES = [
  "manifest.json",
  "background.js",
  "popup.html",
  "popup.js",
  "welcome.html",
  "welcome.js",
  "ui.css",
  "content-scripts/searchPage.js",
  "lib/config.js",
  "lib/urlTransform.js",
  "lib/settingsSync.js",
  "rules/rules.json",
  "rules/instantAnswers.json",
  "rules/searchMatches.json",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png",
  "_locales",
];

const FIREFOX_ID = "turn-off-ai-overviews@web-results-only";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function copyRuntimeFiles(targetDir) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  for (const rel of RUNTIME_FILES) {
    const from = path.join(ROOT, rel);
    if (!fs.existsSync(from)) throw new Error(`Missing runtime file: ${rel}`);
    fs.cpSync(from, path.join(targetDir, rel), { recursive: true });
  }
}

// Firefox has no background service worker; it loads the same files as an
// event page instead. It also needs an add-on id and, for new AMO listings,
// a data-collection declaration.
function toFirefoxManifest(manifest) {
  const firefox = structuredClone(manifest);
  firefox.background = {
    scripts: ["lib/config.js", "lib/urlTransform.js", "lib/settingsSync.js", "background.js"],
  };
  delete firefox.minimum_chrome_version;
  firefox.browser_specific_settings = {
    gecko: {
      id: FIREFOX_ID,
      strict_min_version: "140.0",
      data_collection_permissions: { required: ["none"] },
    },
  };
  return firefox;
}

// Every file the manifest points at must be in the package.
function referencedFiles(manifest) {
  const files = new Set([
    ...Object.values(manifest.icons || {}),
    ...Object.values((manifest.action && manifest.action.default_icon) || {}),
    manifest.action && manifest.action.default_popup,
    manifest.background.service_worker,
    ...(manifest.background.scripts || []),
    ...(manifest.content_scripts || []).flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
    ...manifest.declarative_net_request.rule_resources.map((r) => r.path),
    manifest.default_locale && `_locales/${manifest.default_locale}/messages.json`,
  ]);
  files.delete(undefined);
  return [...files];
}

function verify(dir) {
  const manifest = readJson(path.join(dir, "manifest.json"));
  const missing = referencedFiles(manifest).filter((f) => !fs.existsSync(path.join(dir, f)));
  if (missing.length > 0) throw new Error(`${path.basename(dir)}: manifest references missing files: ${missing.join(", ")}`);
  if (fs.existsSync(path.join(dir, "_metadata"))) throw new Error(`${path.basename(dir)}: contains _metadata/`);
}

function zip(dir, zipPath) {
  fs.rmSync(zipPath, { force: true });
  execFileSync("zip", ["-qrX", zipPath, "."], { cwd: dir });
}

async function checkUninstallUrl() {
  const source = fs.readFileSync(path.join(ROOT, "lib", "config.js"), "utf8");
  const match = source.match(/UNINSTALL_URL:\s*"([^"]*)"/);
  if (!match || !match[1]) return;
  try {
    const response = await fetch(match[1], { method: "HEAD", redirect: "follow" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (err) {
    console.warn(
      `\n⚠️  UNINSTALL_URL (${match[1]}) isn't reachable: ${err.message}.\n` +
        `   Publish docs/ with GitHub Pages before uploading, or people who uninstall will see an error page.\n`
    );
  }
}

async function main() {
  const pkg = readJson(path.join(ROOT, "package.json"));
  const manifest = readJson(path.join(ROOT, "manifest.json"));
  if (manifest.version !== pkg.version) {
    throw new Error(`manifest.json version ${manifest.version} != package.json ${pkg.version}. Run npm run generate.`);
  }

  const chromeDir = path.join(DIST, "chrome");
  const firefoxDir = path.join(DIST, "firefox");
  copyRuntimeFiles(chromeDir);
  copyRuntimeFiles(firefoxDir);
  fs.writeFileSync(
    path.join(firefoxDir, "manifest.json"),
    `${JSON.stringify(toFirefoxManifest(manifest), null, 2)}\n`
  );
  verify(chromeDir);
  verify(firefoxDir);

  if (args.has("--no-zip")) {
    console.log(`Built dist/chrome and dist/firefox (v${pkg.version}).`);
    return;
  }

  const base = `turn-off-ai-overviews-${pkg.version}`;
  zip(chromeDir, path.join(DIST, `${base}-chrome.zip`));
  zip(firefoxDir, path.join(DIST, `${base}-firefox.zip`));
  console.log(`dist/${base}-chrome.zip   Chrome Web Store and Edge Add-ons`);
  console.log(`dist/${base}-firefox.zip  addons.mozilla.org`);
  await checkUninstallUrl();
}

module.exports = { toFirefoxManifest, referencedFiles, RUNTIME_FILES };

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
