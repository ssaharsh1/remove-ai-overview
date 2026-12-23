# Launch posts and outreach

Drafts to post yourself. Read each community's self-promotion rules first; most
allow a post from the author if it's useful, and if you stay to answer
questions. Post one channel at a time so you can keep up with replies.

Best timing: when AI Overviews are in the news (a viral wrong answer, a new
rollout, a Google event). Have these ready to go that day.

---

## Hacker News: Show HN

**Title:** Show HN: Turn off Google AI Overviews using Google's own udm=14 filter

**Text:**

> Google has no setting to turn off AI Overviews, but it does have a "Web"
> filter (`udm=14`) that returns plain links with no AI Overview and no AI Mode.
> This extension adds that parameter to Google searches with a
> declarativeNetRequest redirect rule, so it never touches the page's DOM and
> doesn't break when Google redesigns the results page.
>
> Things I had to work around:
> - The Web view drops instant answers (weather, calculator, conversions). A
>   second, higher-priority ruleset lets searches like "weather in chicago" or
>   "5 km to miles" through unfiltered, but only when that's the whole query,
>   and only for kinds of search where Google wasn't showing an AI Overview.
>   Chrome compiles DNR regexes with RE2 under a small memory cap, so the
>   patterns are split into many small rules, and a browser test checks each
>   one with isRegexSupported().
> - Google's News tab still uses the old `tbm=nws` parameter, and the "All" tab
>   has no parameter at all, so both needed special handling.
> - New Google country domains are optional permissions, because adding
>   required host permissions in an update disables the extension for existing
>   users until they re-approve it.
>
> No analytics, no network calls of its own, open source:
> https://github.com/ssaharsh1/remove-ai-overview
>
> Chrome: https://chromewebstore.google.com/detail/acmlcgcmkejnnknhelfblnlldmmhafkh

---

## Reddit

Good fits: r/degoogle, r/chrome, r/browsers, r/privacy (check the rules; some
only allow it in a weekly thread). In r/google, r/LifeProTips, r/assholedesign
and r/youtube-style general subs, **don't** post the link yourself. Instead,
answer existing "how do I turn off AI Overviews?" threads helpfully (manual
method first, extension second).

**Title:** I made a free extension that turns off Google AI Overviews using Google's own Web filter (no tracking, open source)

**Body:**

> Google has no off switch for AI Overviews, but its "Web" filter (the `udm=14`
> trick) shows results without them. You can click "Web" under the search box
> on every search, or make it your default search engine, but both lose
> instant answers like weather and calculator.
>
> So I made an extension that applies it to every search automatically:
> - keeps weather, calculator, conversions, time zones and scores working
> - Images/News/Videos/Shopping untouched; click "All" when you want the full page
> - doesn't hide page elements, so it doesn't break when Google changes its design
> - no account, no analytics, open source
>
> Chrome / Edge / Brave: https://chromewebstore.google.com/detail/acmlcgcmkejnnknhelfblnlldmmhafkh
> Code: https://github.com/ssaharsh1/remove-ai-overview
>
> Happy to answer questions or take feature requests.

**Answer template for existing threads:**

> There's no setting for it, but Google's own "Web" filter removes AI Overviews:
> click **Web** under the search box (sometimes under More). To make it
> automatic, add a search engine in Chrome settings with the URL
> `https://www.google.com/search?q=%s&udm=14` and make it the default.
>
> (Disclosure: I built a free extension that does this on every search and
> keeps weather/calculator answers working, if you'd rather not lose those:
> [link])

---

## Product Hunt

- **Tagline (60 chars):** Google Search without AI Overviews, using Google's own filter
- **First comment:** the HN text above, shortened to the "why it doesn't break" and "everything else still works" points.
- Gallery: `store/assets/screenshot-1…3.jpg`, then `marquee.jpg`.

## AlternativeTo / Chrome-extension roundups

List it on alternativeto.net as an alternative to the other AI Overview
blockers, with the summary from `store/listing.md`.

---

## Outreach email to article authors

Search Google for "how to turn off AI Overviews" and "disable Google AI
Overviews". Most top results are how-to articles that list extensions. Email
the author or site (one at a time, personal, no bulk sends):

> **Subject:** An extra option for your "turn off AI Overviews" guide
>
> Hi [name],
>
> I read your guide on turning off Google's AI Overviews. Thanks, it's one of
> the clearer ones. One option readers might like: I built a free extension that
> applies Google's own Web filter (udm=14) to every search. Unlike page-hiding
> blockers, it keeps working when Google redesigns the page, and it keeps
> weather and calculator answers. No tracking, open source.
>
> Chrome Web Store: https://chromewebstore.google.com/detail/acmlcgcmkejnnknhelfblnlldmmhafkh
>
> If it fits, I'd be grateful for a mention. Happy to answer anything.
>
> [your name]

---

## 15-second demo video (for the listing, Shorts, TikTok)

1. (0–4s) Search "why is the sky blue". AI Overview fills the screen. Caption: "Google's AI answer, again."
2. (4–7s) Click the extension's "Add to Chrome". Caption: "One click."
3. (7–12s) Same search: clean results. Then "weather", and the weather card is still there. Caption: "Just results. Weather still works."
4. (12–15s) End card: icon + "Turn Off AI Overviews, free" + store name.

Record at 1280×720 or vertical 1080×1920. Upload to YouTube (unlisted is fine)
and add the link in the Chrome Web Store listing's video field.
