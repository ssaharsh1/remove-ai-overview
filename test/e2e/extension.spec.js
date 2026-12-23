// Loads the built extension (dist/chrome) into Playwright's Chromium.
//
//   npm run test:e2e        against a local stand-in for Google (fakeGoogle.js):
//                           deterministic, runs in CI on every push
//   npm run test:e2e:live   against live Google Search: the weekly canary that
//                           catches Google changing something we depend on
//
// Live Google sometimes answers automated browsers with a bot check. That skips
// the test rather than failing it; this suite never tries to get past one.
const { test: base, expect, chromium } = require("@playwright/test");
const path = require("path");
const { startFakeGoogle } = require("./fakeGoogle.js");
const { INSTANT_ANSWER_QUERIES, FILTERED_QUERIES } = require("../fixtures/instantAnswerQueries.js");

const EXTENSION_DIR = path.join(__dirname, "..", "..", "dist", "chrome");
const LIVE = process.env.E2E_TARGET === "live";
const FAKE_HOSTS = ["www.google.com", "google.com", "www.google.com.pk"];
const DAY_MS = 24 * 60 * 60 * 1000;

const test = base.extend({
  fakeGoogle: [
    async ({}, use) => {
      if (LIVE) return use(null);
      const server = await startFakeGoogle();
      await use(server);
      await server.close();
    },
    { scope: "worker" },
  ],
  context: async ({ fakeGoogle }, use) => {
    const args = [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`];
    if (fakeGoogle) {
      args.push(`--host-resolver-rules=${FAKE_HOSTS.map((h) => `MAP ${h} 127.0.0.1:${fakeGoogle.port}`).join(", ")}`);
    }
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: !process.env.HEADED,
      locale: "en-US",
      ignoreHTTPSErrors: Boolean(fakeGoogle), // the stand-in's certificate is self-signed
      args,
    });
    await use(context);
    await context.close();
  },
  serviceWorker: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker");
    // Let onInstalled finish (defaults, rulesets) before the test starts.
    await worker.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
    await use(worker);
  },
});

async function setSettings(worker, settings) {
  await worker.evaluate(async (change) => {
    await chrome.storage.sync.set(change);
    const sync = self.AiobSettingsSync;
    await sync.syncRulesets(await sync.getSettings());
  }, settings);
}

// Navigates and returns the final URL. Skips the test on a bot check or
// consent wall instead of trying to get past it.
async function search(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const finalUrl = new URL(page.url());
  if (finalUrl.pathname.startsWith("/sorry") || finalUrl.hostname.startsWith("consent.")) {
    test.skip(true, `Google showed ${finalUrl.hostname}${finalUrl.pathname}; rerun later`);
  }
  return finalUrl;
}

const params = (url) => Object.fromEntries(url.searchParams);
const pill = (page) => page.locator("#aiob-search-page-ui");

test("every DNR regex compiles within Chrome's limits", async ({ serviceWorker }) => {
  const failures = await serviceWorker.evaluate(async () => {
    const bad = [];
    for (const file of ["rules/rules.json", "rules/instantAnswers.json"]) {
      const rules = await (await fetch(chrome.runtime.getURL(file))).json();
      for (const rule of rules) {
        const { isSupported, reason } = await chrome.declarativeNetRequest.isRegexSupported({
          regex: rule.condition.regexFilter,
          isCaseSensitive: rule.condition.isUrlFilterCaseSensitive !== false,
        });
        if (!isSupported) bad.push(`${file} #${rule.id}: ${reason}`);
      }
    }
    return bad;
  });
  expect(failures).toEqual([]);
});

test("Chrome's rule matcher agrees with the test queries", async ({ serviceWorker }) => {
  const wrong = await serviceWorker.evaluate(
    async ([instant, filtered]) => {
      const bad = [];
      // The winning rule decides: is the search redirected to the Web view?
      const isFiltered = async (url) => {
        const { matchedRules } = await chrome.declarativeNetRequest.testMatchOutcome({ url, type: "main_frame" });
        const [rule] = matchedRules;
        return Boolean(rule) && (rule.ruleId === 20 || rule.ruleId >= 5000);
      };
      const check = async (q, expected) => {
        for (const encoded of [new URLSearchParams({ q }).toString().slice(2), encodeURIComponent(q)]) {
          const url = `https://www.google.com/search?q=${encoded}`;
          if ((await isFiltered(url)) !== expected) bad.push(`${q} (${encoded})`);
          if (await isFiltered(`${url}&udm=2`)) bad.push(`${q} in Images`);
        }
      };
      for (const q of instant) await check(q, false);
      for (const q of filtered) await check(q, true);
      for (const url of ["https://www.google.com/maps?q=best+pizza", "https://www.google.com/url?q=how+to"]) {
        if (await isFiltered(url)) bad.push(url);
      }
      return bad;
    },
    [INSTANT_ANSWER_QUERIES, FILTERED_QUERIES]
  );
  expect(wrong).toEqual([]);
});

test("first install opens the welcome page and enables both rulesets", async ({ context, serviceWorker }) => {
  await expect
    .poll(() => context.pages().some((p) => p.url().endsWith("/welcome.html")))
    .toBe(true);
  const rulesets = await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
  expect(rulesets.sort()).toEqual(["aiob_instant_answers", "aiob_ruleset"]);
});

test("a normal search is filtered, counted, and has no AI Overview", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  const url = await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  expect(params(url).udm).toBe("14");
  await expect(page.getByText("AI Overview", { exact: true })).toHaveCount(0);
  await expect(pill(page)).toBeAttached();
  const stats = await serviceWorker.evaluate(() => chrome.storage.local.get("aiobStats"));
  expect(stats.aiobStats.filteredSearches).toBeGreaterThanOrEqual(1);
});

test("Google's News tab (tbm=nws) is left alone", async ({ context }) => {
  const page = await context.newPage();
  const url = await search(page, "https://www.google.com/search?q=chicago+mayor&tbm=nws");
  expect(params(url).tbm).toBe("nws");
  expect(params(url).udm).toBeUndefined();
});

test("clicking the News tab on a filtered page opens News", async ({ context }) => {
  const page = await context.newPage();
  await search(page, "https://www.google.com/search?q=chicago+mayor");
  const newsTab = page.getByRole("link", { name: "News", exact: true }).first();
  test.skip((await newsTab.count()) === 0, "Google didn't render a News tab link");
  await newsTab.click();
  await page.waitForURL((u) => u.searchParams.get("tbm") === "nws");
  expect(params(new URL(page.url())).udm).toBeUndefined();
});

test("Images (udm=2) are left alone", async ({ context }) => {
  const page = await context.newPage();
  const url = await search(page, "https://www.google.com/search?q=cats&udm=2");
  expect(params(url).udm).toBe("2");
});

test("instant-answer searches skip the filter, unless that setting is off", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  let url = await search(page, "https://www.google.com/search?q=weather+in+chicago");
  expect(params(url).udm).toBeUndefined();

  await setSettings(serviceWorker, { aiobKeepInstantAnswers: false });
  url = await search(page, "https://www.google.com/search?q=weather+in+chicago");
  expect(params(url).udm).toBe("14");
});

test("Google still shows no AI Overview on searches that skip the filter", async ({ context }) => {
  test.skip(!LIVE, "only live Google can answer this");
  const page = await context.newPage();
  for (const q of ["weather in chicago", "time in london", "5 km to miles", "100 usd to eur", "45*12", "nba standings"]) {
    await search(page, `https://www.google.com/search?${new URLSearchParams({ q })}`);
    await page.waitForTimeout(2500); // AI Overviews can load after the page does
    await expect(page.getByText("AI Overview", { exact: true }), q).toHaveCount(0);
  }
});

test("searches that only mention an instant-answer word are still filtered", async ({ context }) => {
  const page = await context.newPage();
  for (const q of ["how+does+weather+affect+mood", "weather+patterns", "sat+scores+needed+for+harvard"]) {
    const url = await search(page, `https://www.google.com/search?q=${q}`);
    expect(url.searchParams.getAll("udm")).toEqual(["14"]);
    await expect(page.getByText("AI Overview", { exact: true })).toHaveCount(0);
  }
});

test("'Show original results' loads the full page for that search only", async ({ context }) => {
  const page = await context.newPage();
  await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  await pill(page).getByRole("button", { name: "Show original results" }).click();
  await page.waitForURL((u) => u.searchParams.has("aiob_bypass"));
  const url = new URL(page.url());
  expect(params(url).udm).toBeUndefined();
  await expect(pill(page)).toHaveCount(0);
});

test("Google's All tab opens the full page instead of bouncing back to Web", async ({ context }) => {
  const page = await context.newPage();
  await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  const allTab = page.getByRole("link", { name: "All", exact: true }).first();
  test.skip((await allTab.count()) === 0, "Google didn't render an All tab link");
  await allTab.click();
  await page.waitForURL((u) => u.searchParams.has("aiob_bypass"));
  expect(params(new URL(page.url())).udm).toBeUndefined();
});

test("a new instant-answer search typed on a filtered page gets its answer card", async ({ context }) => {
  const page = await context.newPage();
  await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  const box = page.locator("textarea[name=q], input[name=q]").first();
  await box.fill("weather in chicago");
  await box.press("Enter");
  await page.waitForURL((u) => u.searchParams.get("q") === "weather in chicago");
  await page.waitForLoadState("domcontentloaded");
  expect(params(new URL(page.url())).udm).toBeUndefined();
});

test("with the filter off nothing is redirected, and a deliberate Web view is respected", async ({
  context,
  serviceWorker,
}) => {
  await setSettings(serviceWorker, { aiobFilterEnabled: false });
  const page = await context.newPage();
  let url = await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  expect(params(url).udm).toBeUndefined();

  url = await search(page, "https://www.google.com/search?q=why+is+the+sky+blue&udm=14");
  expect(params(url).udm).toBe("14");
  expect(params(url).aiob_bypass).toBeUndefined();
  await expect(pill(page)).toHaveCount(0);
});

test("optional Google domains aren't touched until the user grants them", async ({ context }) => {
  const page = await context.newPage();
  const url = await search(page, "https://www.google.com.pk/search?q=why+is+the+sky+blue");
  expect(params(url).udm).toBeUndefined();
});

test("the rating prompt appears once, after enough use, and never again", async ({ context, serviceWorker }) => {
  await serviceWorker.evaluate(
    (installedAt) => chrome.storage.local.set({ aiobStats: { filteredSearches: 30, installedAt } }),
    Date.now() - 5 * DAY_MS
  );
  const page = await context.newPage();
  await search(page, "https://www.google.com/search?q=why+is+the+sky+blue");
  const card = pill(page).getByRole("dialog");
  await expect(card).toContainText("31 AI-free searches so far");
  await card.getByRole("button", { name: "No thanks" }).click();
  await expect(card).toHaveCount(0);

  const state = await serviceWorker.evaluate(() => chrome.storage.local.get("aiobReviewPrompt"));
  expect(state.aiobReviewPrompt).toBe("dismissed");

  await search(page, "https://www.google.com/search?q=how+do+magnets+work");
  await expect(pill(page)).toBeAttached();
  await expect(pill(page).getByRole("dialog")).toHaveCount(0);
});
