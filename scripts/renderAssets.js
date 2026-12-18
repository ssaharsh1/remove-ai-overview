// Renders the toolbar icons and the store graphics from the sources in
// store/assets/src/, using Playwright's Chromium. Run with
// `npm run render-assets` after changing any of them.
//
//   icons/icon{16,32,48,128}.png         from icon-small.svg / icon.svg
//   store/assets/build/popup.png         the real popup, captured from the built extension
//   store/assets/*.jpg                   store screenshots, promo tile, marquee
//
// Store images are JPEG because the Chrome Web Store rejects PNGs with an
// alpha channel for screenshots and promo tiles.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("@playwright/test");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "store", "assets", "src");
const OUT = path.join(ROOT, "store", "assets");
const BUILD = path.join(OUT, "build");
const DIST = path.join(ROOT, "dist", "chrome");

const STORE_IMAGES = [
  { file: "screenshot-1-before-after.html", width: 1280, height: 800 },
  { file: "screenshot-2-still-works.html", width: 1280, height: 800 },
  { file: "screenshot-3-private.html", width: 1280, height: 800 },
  { file: "promo-small.html", width: 440, height: 280 },
  { file: "marquee.html", width: 1400, height: 560 },
];

async function renderIcons(browser) {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128]) {
    const svg = fs.readFileSync(path.join(SRC, size <= 32 ? "icon-small.svg" : "icon.svg"), "utf8");
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`
    );
    await page.screenshot({ path: path.join(ROOT, "icons", `icon${size}.png`), omitBackground: true });
  }
  await page.close();
}

// Captures the real extension pages (with a realistic counter) so store
// screenshots show the actual UI, not a mockup.
async function captureExtensionPages() {
  execFileSync("node", [path.join(__dirname, "package.js"), "--no-zip"], { stdio: "inherit" });
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    colorScheme: "light",
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker");
    const base = worker.url().replace(/background\.js$/, "");
    await worker.evaluate(() =>
      chrome.storage.local.set({ aiobStats: { filteredSearches: 1284, installedAt: Date.now() } })
    );

    const popup = await context.newPage();
    await popup.setViewportSize({ width: 380, height: 700 });
    await popup.goto(`${base}popup.html`);
    await popup.waitForSelector("#stat:not([hidden])");
    await popup.locator("body").screenshot({ path: path.join(BUILD, "popup.png"), scale: "device" });

    const welcome = await context.newPage();
    await welcome.setViewportSize({ width: 1280, height: 800 });
    await welcome.goto(`${base}welcome.html`);
    await welcome.screenshot({ path: path.join(OUT, "screenshot-4-welcome.jpg"), type: "jpeg", quality: 92, scale: "css" });
  } finally {
    await context.close();
  }
}

async function renderStoreImages(browser) {
  const page = await browser.newPage();
  for (const { file, width, height } of STORE_IMAGES) {
    await page.setViewportSize({ width, height });
    await page.goto(`file://${path.join(SRC, file)}`);
    await page.waitForLoadState("load");
    const out = path.join(OUT, file.replace(/\.html$/, ".jpg"));
    await page.screenshot({ path: out, type: "jpeg", quality: 92 });
    console.log(`${path.relative(ROOT, out)}  ${width}x${height}`);
  }
  await page.close();
}

async function main() {
  fs.mkdirSync(BUILD, { recursive: true });
  const browser = await chromium.launch();
  try {
    await renderIcons(browser);
    console.log("icons/icon{16,32,48,128}.png");
    await captureExtensionPages();
    console.log("store/assets/build/popup.png, store/assets/screenshot-4-welcome.jpg");
    await renderStoreImages(browser);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
