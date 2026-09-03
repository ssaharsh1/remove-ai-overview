# Turn Off AI Overviews & AI Mode — Web Results Only

Removes AI Overviews and AI Mode from Google Search with Google's own Web
filter (`udm=14`) — stable since May 2024, and immune to the DOM churn that
breaks extensions relying on removing elements after page load.

All settings live in the toolbar popup (`popup.html`/`popup.js`) — click the
extension icon to open it. There's no separate options page or tab.

## How it works

- **Redirect engine (primary, one on/off switch).** A `declarativeNetRequest`
  static ruleset adds `udm=14` to `/search` requests on Google's search
  domains. A single shared rule leaves requests alone if they already carry
  a `udm` param — so Images, Video, News, and AI Mode (if you deliberately
  navigate there) are untouched. Filtering is a single global toggle, not
  per-country — it's just "is this a Google search," so one switch is all
  it needs.
- **Escape hatch.** A small "Show original results" banner appears on
  filtered pages; clicking it re-runs that one query unfiltered. Nothing is
  saved — the next search is filtered again. If filtering is turned off
  entirely, this fires automatically instead of waiting for a click —
  whatever put `udm=14` on the page doesn't matter, since it always works
  via the same bypass-marker + allow-rule mechanism.

DNR rule changes only affect *new* requests, so toggling filtering in the
popup also updates any already-open Google search tabs — otherwise a tab
you had open before the change would keep showing its last-loaded state
(e.g. still on `udm=14`) until you searched again.

## Permissions, and why each one is requested

- **`storage`** — saves your filter/escape-hatch settings locally via
  `chrome.storage.sync`. Nothing is sent anywhere.
- **`declarativeNetRequestWithHostAccess`** — required to redirect search
  requests. Paired with explicit `host_permissions` (below) rather than the
  plain `declarativeNetRequest` permission, which would show a broader,
  separate install-time warning.
- **`host_permissions`** — the curated list of Google search domains this
  extension supports (`www.google.<tld>` and `google.<tld>` for ~50 major
  country TLDs, e.g. `google.com`, `google.co.uk`, `google.de`). Never
  `<all_urls>`, never a domain unrelated to Google Search. This is required
  for the redirect engine itself — without it, Chrome won't let the
  extension redirect those requests. This list only matters for rule
  generation (DNR can't wildcard a TLD); nothing at runtime treats
  countries differently from one another.

Not requested, and never will be: analytics/telemetry permissions, any call
to a server the developer controls, accounts, API keys, or affiliate links.
No remotely hosted code — everything shipped is a local file in this
package, including the generated `rules/rules.json` static ruleset.

## Development

```bash
npm test       # unit tests for the pure URL-transform logic + a drift guard
npm run generate   # regenerate rules/rules.json, rules/redirectRuleIds.json,
                    # rules/searchMatches.json, and manifest.json's
                    # TLD-derived arrays from lib/tldList.js
```

`lib/tldList.js` is a dev-time-only input to the generator — it's what
produces the per-TLD DNR rules and `host_permissions`/`content_scripts`
entries (an unavoidable DNR constraint: rules can't wildcard a TLD). It
never loads into the popup, service worker, or content scripts; the runtime
filter is a single on/off switch, not a per-country list. Edit it to
add/remove a supported country, then run `npm run generate` and re-run
`npm test` before committing — the drift-guard test fails if the generated
files are out of sync with the TLD list.

Load unpacked via `chrome://extensions` → Developer mode → Load unpacked →
select this directory.

## Manual QA checklist

- [ ] Clicking the toolbar icon opens the popup (no separate tab)
- [ ] `google.com` search redirects to `&udm=14`, AI Overview gone
- [ ] `google.co.uk` bare and `www.google.co.uk` both redirect
- [ ] Images (`udm=2`), Video (`udm=7`), News (`udm=12`) tabs unaffected
- [ ] A query whose text literally contains "udm" isn't mistaken for the param
- [ ] AI Mode tab (`udm=50`), clicked deliberately, is left alone
- [ ] Escape-hatch banner appears on a redirected page, click lands
      unfiltered, doesn't re-redirect
- [ ] Filter toggle off → any Google TLD stops redirecting; toggle on →
      resumes
- [ ] Filter-off state survives a version bump + reload ("update" path
      in `chrome://extensions`)
- [ ] No console errors in the service worker or content scripts across the
      above
