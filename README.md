# Turn Off AI Overviews & AI Mode — Web Results Only

Removes AI Overviews and AI Mode from Google Search with Google's own Web filter
(`udm=14`). It changes which results view Google sends rather than hiding
parts of the page, so Google's redesigns don't break it.

[Chrome Web Store](https://chromewebstore.google.com/detail/acmlcgcmkejnnknhelfblnlldmmhafkh) ·
[Website](https://ssaharsh1.github.io/remove-ai-overview/) ·
[Privacy](https://ssaharsh1.github.io/remove-ai-overview/privacy.html)

## How it works

- **Filter ruleset** (`rules/rules.json`). One `declarativeNetRequest` redirect
  rule inserts `udm=14` into `/search` requests on every Google domain
  (`requestDomains` holds all 187, so a host like `google.evil.com` never
  matches). A higher-priority allow rule leaves alone any request that already
  has `udm` (Google's views: Web, Images, Videos, AI Mode…), `tbm` (Google's
  older view selector, still used by the News tab), or our `aiob_bypass` marker.
- **Instant-answers ruleset** (`rules/instantAnswers.json`, on by default).
  Google's Web view drops instant answers, so allow rules let searches like
  "weather in chicago", "45*12" or "100 usd to eur" through unfiltered. That also
  lets an AI Overview through if Google shows one, so a rule must match the
  *whole* search, and only kinds of search that got no AI Overview on live Google
  (December 2026) are included. Higher-priority exclusion rules filter
  look-alikes such as "weather patterns". Test queries for both sides are in
  `test/fixtures/instantAnswerQueries.js`; add to them before changing a pattern.
  Chrome compiles DNR regexes with RE2 under a small memory cap and silently
  drops rules over it, so long lists are split into many small rules. The e2e
  suite checks each one with `isRegexSupported()` and runs the test queries
  through Chrome's own matcher.
- **Search-page content script** (`content-scripts/searchPage.js`), only while
  the filter is on:
  - Fixes Google's **All** tab, which has no `udm` and would otherwise be
    redirected straight back to Web.
  - Sends new instant-answer searches typed into the box on a filtered page to
    the full page (Navigation API; Chrome/Edge only).
  - Shows the **Show original results** pill (Shadow DOM, keyboard accessible).
  - Counts AI-free searches locally, and asks for a rating once, after 25
    searches and 3 days.
- **Keyboard shortcut:** Alt+Shift+O (Ctrl+Shift+O on Mac) switches the current
  search between the AI-free and full views.
- **Welcome page** on first install; an **uninstall survey** page on the
  website (`docs/uninstall.html`).
- **Country domains:** the 49 domains v1.2 shipped with are granted at install.
  The other 138 are `optional_host_permissions` the user can grant from the
  popup or welcome page (which suggests the user's own country from the
  browser's language settings). They're optional because adding install-time
  host permissions in an update makes Chrome disable the extension for every
  existing user until they re-approve it. `test/permissions.test.js` blocks
  that.

DNR changes only affect new requests, so switching the filter in the popup
also updates any open Google search tabs.

## Permissions

- **`storage`**: settings (`chrome.storage.sync`), plus a filtered-search count
  and the rating prompt state (`chrome.storage.local`, never synced).
- **`declarativeNetRequestWithHostAccess`**: the redirect. Paired with explicit
  host permissions instead of `declarativeNetRequest`, which shows a broader
  install warning.
- **`scripting`** (no install warning): registers the content script on
  optional domains the user grants.
- **Host permissions**: Google Search domains only. Never `<all_urls>`.

No analytics, no remote code, no server calls. Every rule ships in the package.

## Development

```bash
npm test               # unit tests, generated-file drift check, permission and locale guards
npm run test:e2e       # builds dist/chrome, loads it in Chromium, tests against a local stand-in for Google
npm run test:e2e:live  # the same tests against live Google (HEADED=1 if Google shows bot checks)
npm run generate       # regenerate rules/*.json and manifest.json's domain lists and version
npm run package        # dist/*-chrome.zip (Chrome + Edge) and dist/*-firefox.zip
npm run render-assets  # icons and store images from store/assets/src
```

- **Source of truth:** `lib/tldList.js` (domains), `lib/urlTransform.js`
  (regexes, instant-answer patterns, URL logic), and `package.json` (version).
  Edit them, then run `npm run generate`. Never hand-edit `rules/*.json` or the
  manifest's domain lists.
- **Load unpacked:** run `npm run package`, then load `dist/chrome` from
  `chrome://extensions` → Developer mode → Load unpacked. Loading the repo
  folder itself also works, but Chrome writes `_metadata/` into it (gitignored).
- **CI** (`.github/workflows/ci.yml`) runs everything above except the live
  tests on each push. `canary.yml` runs the live tests every Monday, so a
  Google-side change shows up as a failed run.

Releasing: follow the checklist in [`store/listing.md`](store/listing.md).

## Manual QA checklist

Load `dist/chrome` unpacked, then check:

- [ ] First install opens the welcome page; "Try a search" lands on `udm=14` with no AI Overview
- [ ] Toolbar icon opens the popup; the counter goes up after a few searches
- [ ] `google.co.uk` (bare and `www.`) redirects; `google.com.pk` doesn't until granted from the popup, then does
- [ ] Images, Videos, News, Shopping and AI Mode tabs open normally from a filtered page
- [ ] "All" tab and "Show original results" both open the full page for that search only
- [ ] "weather in chicago" and "45*12" show their answer cards (from the address bar *and* typed into Google's box on a filtered page)
- [ ] "how does weather affect mood", "weather patterns" and "15% of 80" show **no** AI Overview
- [ ] Turning off "Keep instant answers" filters those searches too
- [ ] Alt+Shift+O (Ctrl+Shift+O on Mac) switches views on a search page
- [ ] Filter off: nothing is redirected, open filtered tabs revert, and a manual `&udm=14` URL is left alone
- [ ] Filter-off state survives a version bump + reload ("Update" in `chrome://extensions`)
- [ ] No console errors in the service worker, popup, welcome page or search pages

## Layout

```
manifest.json, background.js        service worker: rulesets, shortcut, welcome page
popup.*, welcome.*, ui.css          extension pages
content-scripts/searchPage.js       runs on Google search pages
lib/                                shared runtime code (+ tldList.js, dev-only)
rules/                              generated DNR rulesets
_locales/                           store name/description in 8 languages
scripts/                            generate, package, render-assets
test/, test/e2e/                    unit and browser tests
docs/                               GitHub Pages: landing page, privacy, uninstall survey
store/                              listing copy, launch posts, store images
```
