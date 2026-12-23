# Store listing kit, v1.3.0

Everything to paste into the Chrome Web Store, Edge Add-ons, and Firefox
Add-ons dashboards. The name and short summary come from `_locales/*/messages.json`
(8 languages); the long description below is entered per language in each
dashboard (English first; the other languages can reuse it until translated).

## Release checklist

1. **Add a LICENSE file** (MIT is the usual choice for extensions). The listing,
   landing page and screenshots say "open source"; without a license the code is
   only source-available.
2. **Turn on GitHub Pages**: repo Settings → Pages → Deploy from a branch →
   `main` / `/docs`. Wait until https://ssaharsh1.github.io/remove-ai-overview/uninstall.html
   loads. (`npm run package` warns while it doesn't: it's the uninstall page.)
3. `npm test && npm run test:e2e && npm run package`
4. Load `dist/chrome` unpacked in Chrome and run the manual checks in README.md.
5. **Chrome Web Store** (Developer Dashboard → the item):
   - Package: upload `dist/turn-off-ai-overviews-1.3.0-chrome.zip`.
   - Store listing: paste the description below; replace the screenshots with
     `store/assets/screenshot-1…4` in order; small promo tile `promo-small.jpg`;
     marquee `marquee.jpg`.
   - Privacy: add the `scripting` justification below; set the privacy policy
     URL to https://ssaharsh1.github.io/remove-ai-overview/privacy.html
   - Account: verify your publisher identity if you haven't (see "Badges").
6. **Edge Add-ons** (free Partner Center account): new extension, upload the
   same Chrome zip, same listing and images. Once it's live, put its review URL
   in `REVIEW_URLS.edge` in `lib/config.js` for the next release.
7. **Firefox Add-ons** (addons.mozilla.org, free): upload
   `dist/turn-off-ai-overviews-1.3.0-firefox.zip`. Once it's live, set
   `REVIEW_URLS.firefox` and add the Firefox button to `docs/index.html`.

## Name and summary

Already set in `_locales/en/messages.json` (unchanged from v1.2, so search
ranking carries over):

- **Name:** Turn Off AI Overviews & AI Mode — Web Results Only
- **Summary:** Removes AI Overviews and AI Mode from Google Search with Google's own Web filter — it won't break when Google changes its layout.

## Description (plain text; paste as-is)

```
Turn off Google's AI Overviews and AI Mode on every search, with no setup.

Google doesn't offer an off switch for AI Overviews. It does have a "Web" filter that shows plain web results with no AI Overview and no AI Mode. This extension applies that filter to your Google searches automatically, whether you search from the address bar, from google.com, or from a country domain like google.co.uk.

WHY IT DOESN'T BREAK
Most AI Overview blockers hide parts of Google's page, so they stop working whenever Google changes its design. This one asks Google for its own Web results view instead. There's nothing to hide, and redesigns don't affect it.

KEEP THE PARTS OF GOOGLE YOU USE
• Everyday answer cards stay: weather, calculator, unit and currency conversions, time zones and sports scores skip the filter. (You can switch this off.)
• Other cards, like translate or stock prices, are one click away with "Show original results". Google often puts AI Overviews on those, so they are filtered.
• Images, Videos, News and Shopping are left alone.
• Want the AI Overview for one search? Click Google's All tab or the "Show original results" button, or press Alt+Shift+O (Ctrl+Shift+O on Mac). Your next search is AI-free again.

WORKS WORLDWIDE
Works on google.com and 48 other major Google domains as soon as you install it. One click in the settings turns it on for all 187 Google country domains, including google.com.pk, google.co.id and google.com.ng.

PRIVATE BY DESIGN
• No account, no analytics, no ads, no tracking.
• Runs only on Google Search, never on other sites.
• Your settings stay in your browser.
• Open source: https://github.com/ssaharsh1/remove-ai-overview

Also works in Microsoft Edge, Brave and Opera.

Not affiliated with Google.
```

## Privacy practices tab

- **Single purpose:** Shows Google Search results without AI Overviews and AI Mode, by applying Google's own Web results filter to Google searches.
- **storage:** Saves the user's on/off settings, and a count of filtered searches kept on the device.
- **declarativeNetRequestWithHostAccess:** Adds Google's Web filter parameter (udm=14) to Google Search requests using static rules packaged with the extension. Other requests are untouched.
- **scripting:** Runs the extension's own search-page script (the "Show original results" button) on extra Google country domains, only after the user turns those domains on in the settings.
- **Host permissions:** Google Search domains only. Needed to apply the Web filter to searches and to show the "Show original results" button. Extra country domains are optional and requested only when the user asks.
- **Remote code:** No.
- **Data usage:** collects none of the listed data types. Tick all three certifications.

## Screenshots (in this order)

| File | What it says |
| --- | --- |
| `store/assets/screenshot-1-before-after.jpg` | Same search, no AI Overview |
| `store/assets/screenshot-2-still-works.jpg` | Instant answers, tabs, one-click full page |
| `store/assets/screenshot-3-private.jpg` | The real popup + privacy points |
| `store/assets/screenshot-4-welcome.jpg` | The welcome page new users see |

Regenerate with `npm run render-assets` after UI or copy changes.

## Firefox Add-ons extras

- **Summary (250 chars max):** Turns off Google's AI Overviews and AI Mode on every search, using Google's own Web results filter. Keeps instant answers like weather and calculator. No tracking, no account, open source.
- **Categories:** Search Tools; Privacy & Security
- **Data collection:** none (already declared in the package)
- One Firefox difference: a new search typed into Google's own search box on a filtered page stays in the Web view even for instant-answer queries (Firefox has no Navigation API yet). Searches from the address bar work as on Chrome.

## Badges

- **Featured badge: retired.** Google replaced it with **Editors' Choice**,
  which the Chrome Web Store editors pick themselves; there's no form or
  nomination process. What helps: a complete, honest listing (done above),
  steady ratings, few uninstalls, and following the
  [best practices](https://developer.chrome.com/docs/webstore/best-practices).
- **Established Publisher: automatic.** Two conditions: your publisher
  identity is verified (Developer Dashboard → Account), and you build a positive
  track record with no policy violations. For new developers Google says this
  takes at least a few months, so verify your identity now to start that clock.
