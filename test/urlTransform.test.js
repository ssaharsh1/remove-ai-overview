const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/urlTransform.js");

// Builds a search URL the way a browser would: form-encoded (spaces as "+"),
// or with %20 for spaces, which Chrome's omnibox sometimes produces.
function searchUrl(q, { host = "www.google.com", extra = "", spaces = "+" } = {}) {
  const encoded = spaces === "+" ? new URLSearchParams({ q }).toString().slice(2) : encodeURIComponent(q);
  return `https://${host}/search?q=${encoded}${extra}`;
}

test("a plain search gets udm=14 added in front of the existing query", () => {
  const url = "https://www.google.com/search?q=cats&oq=cats&sourceid=chrome";
  assert.equal(T.applyRedirect(url), "https://www.google.com/search?udm=14&q=cats&oq=cats&sourceid=chrome");
});

test("Google's own views are left alone: udm (Web, Images, AI Mode...) and tbm (News)", () => {
  for (const extra of ["&udm=2", "&udm=14", "&udm=50", "&udm=vids", "&tbm=nws", "&tbm=isch"]) {
    const url = searchUrl("chicago mayor", { extra });
    assert.equal(T.isExempt(url), true, extra);
    assert.equal(T.applyRedirect(url), null, extra);
  }
});

test("the bypass marker is left alone", () => {
  assert.equal(T.applyRedirect(searchUrl("cats", { extra: "&aiob_bypass=1" })), null);
});

test("query text containing 'udm=' or 'tbm=' is not mistaken for the parameter", () => {
  const url = searchUrl("what does udm=5 or tbm=nws mean");
  assert.equal(T.isExempt(url), false);
  assert.ok(T.applyRedirect(url));
  assert.equal(new RegExp(T.EXEMPT_REGEX).test(url), false);
});

test("EXEMPT_REGEX agrees with isExempt", () => {
  const re = new RegExp(T.EXEMPT_REGEX);
  const fixtures = [
    searchUrl("cats"),
    searchUrl("cats", { extra: "&udm=2" }),
    searchUrl("cats", { extra: "&tbm=nws" }),
    searchUrl("cats", { extra: "&aiob_bypass=1" }),
    "https://www.google.com/search?udm=14&q=cats",
    "https://www.google.com/search?tbm=nws&q=cats",
  ];
  for (const url of fixtures) assert.equal(re.test(url), T.isExempt(url), url);
});

test("REDIRECT_REGEX matches /search on any Google host shape, and nothing else", () => {
  const re = new RegExp(T.REDIRECT_REGEX);
  assert.equal(re.test("https://www.google.com/search?q=cats"), true);
  assert.equal(re.test("https://google.co.uk/search?q=cats"), true);
  assert.equal(re.test("https://www.google.com.pk/search?q=cats"), true);
  assert.equal(re.test("https://www.google.com/maps?q=cats"), false);
  assert.equal(re.test("https://www.google.com/search"), false);
  assert.equal(re.test("https://mail.google.com/search?q=cats"), false);
  // The regex alone accepts this; the rule's requestDomains condition is what
  // rejects it (see the generateRules tests).
  assert.equal(re.test("https://google.evil.com/search?q=cats"), true);
});

test("isGoogleSearchUrl accepts any Google domain, or only the ones passed in", () => {
  assert.equal(T.isGoogleSearchUrl("https://www.google.com.pk/search?q=cats"), true);
  assert.equal(T.isGoogleSearchUrl("https://www.google.com.pk/search?q=cats", ["com"]), false);
  assert.equal(T.isGoogleSearchUrl("https://google.co.uk/search?q=cats", ["co.uk"]), true);
  assert.equal(T.isGoogleSearchUrl("https://mail.google.com/search?q=cats"), false);
  assert.equal(T.isGoogleSearchUrl("https://example.com/search?q=cats"), false);
  assert.equal(T.isGoogleSearchUrl("https://www.google.com/search"), false);
  assert.equal(T.isGoogleSearchUrl("https://www.google.com/search?"), false);
});

test("malformed URLs fail closed instead of throwing", () => {
  for (const fn of [T.isGoogleSearchUrl, T.isExempt, T.isFilteredView, T.isInstantAnswerUrl, T.applyRedirect]) {
    assert.ok(!fn("not a url"), fn.name);
  }
  assert.equal(T.isAllTabLink("not a url", "also not"), false);
});

const INSTANT_ANSWER_QUERIES = [
  "weather in chicago",
  "Chicago Weather",
  "weather",
  "10 day forecast boston",
  "clima en madrid",
  "東京 天気",
  "what time is it in tokyo",
  "time in london",
  "pst time zone",
  "sunset",
  "5 minute timer",
  "stopwatch",
  "tip calculator",
  "flip a coin",
  "roll a die",
  "random number generator",
  "nba standings",
  "premier league scores",
  "flight status ua 123",
  "aapl stock price",
  "usd to inr exchange rate",
  "define serendipity",
  "translate hello to spanish",
  "2+2",
  "2 + 2",
  "(3+4)*2",
  "100/4",
  "2^10",
  "6×7",
  "15% of 80",
  "what is 15 percent of 80",
  "usd to inr",
  "100 usd to eur",
  "50 dollars in rupees",
  "5 km to miles",
  "5km in miles",
  "6 feet in cm",
  "72f to c",
  "72°F to C",
  "3 cups in ml",
  "2 tbsp to tsp",
  "60 mph to kph",
  "10 gb to mb",
  "90 minutes to hours",
  "1 acre to sq ft",
  "500 sq ft to m2",
];

const FILTERED_QUERIES = [
  "why is the sky blue",
  "how do magnets work",
  "climate change causes",
  "time management tips",
  "c in python",
  "1 in 3 people",
  "5 in a row game",
  "definitely maybe album",
  "translation jobs remote",
  "2024 election results",
  "scoreboard design ideas",
  "is 15 a good credit score",
  "python 3 to 4 migration",
];

test("instant-answer queries skip the filter, with either space encoding", () => {
  for (const q of INSTANT_ANSWER_QUERIES) {
    for (const spaces of ["+", "%20"]) {
      const url = searchUrl(q, { spaces });
      assert.equal(T.isInstantAnswerUrl(url), true, `${q} (${spaces})`);
      assert.equal(T.applyRedirect(url, { keepInstantAnswers: true }), null, q);
      assert.ok(T.applyRedirect(url, { keepInstantAnswers: false }), q);
    }
  }
});

test("ordinary questions stay filtered even with instant answers on", () => {
  for (const q of FILTERED_QUERIES) {
    const url = searchUrl(q);
    assert.equal(T.isInstantAnswerUrl(url), false, q);
    assert.ok(T.applyRedirect(url, { keepInstantAnswers: true }), q);
  }
});

test("instant-answer patterns only look at the q parameter", () => {
  assert.equal(T.isInstantAnswerUrl("https://www.google.com/search?q=cats&oq=weather"), false);
  assert.equal(T.isInstantAnswerUrl("https://www.google.com/search?udm=14&q=weather+in+chicago"), true);
});

test("bypass URL drops the view selector and adds the marker", () => {
  const bypass = T.buildBypassUrl("https://www.google.com/search?udm=14&q=cats");
  const url = new URL(bypass);
  assert.equal(url.searchParams.has("udm"), false);
  assert.equal(url.searchParams.get("aiob_bypass"), "1");
  assert.equal(url.searchParams.get("q"), "cats");
  assert.equal(T.isExempt(bypass), true);
  assert.equal(T.isFilteredView(bypass), false);
});

test("buildFilteredUrl forces the Web view and removes the marker", () => {
  const filtered = T.buildFilteredUrl("https://www.google.com/search?q=cats&aiob_bypass=1&tbm=nws");
  assert.equal(filtered, "https://www.google.com/search?udm=14&q=cats");
  assert.equal(T.isFilteredView(filtered), true);
});

test("stripUdm removes only udm", () => {
  assert.equal(
    T.stripUdm("https://www.google.com/search?udm=14&q=weather&sca_esv=1"),
    "https://www.google.com/search?q=weather&sca_esv=1"
  );
});

test("isAllTabLink recognizes Google's All tab and nothing else", () => {
  const page = "https://www.google.com/search?udm=14&q=cats&sca_esv=abc";
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=cats&sca_esv=abc&source=lnms", page), true);
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=cats&start=10", page), true);
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=cats&udm=2", page), false, "Images tab");
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=cats&tbm=nws", page), false, "News tab");
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=dogs", page), false, "a different search");
  assert.equal(T.isAllTabLink("https://www.google.com/search?q=cats&aiob_bypass=1", page), false, "already bypassed");
  assert.equal(T.isAllTabLink("https://maps.google.com/search?q=cats", page), false, "another host");
  assert.equal(T.isAllTabLink("https://www.google.com/url?q=cats", page), false, "a result link");
});
