const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/urlTransform.js");
const { INSTANT_ANSWER_QUERIES, FILTERED_QUERIES } = require("./fixtures/instantAnswerQueries.js");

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

test("everything else stays filtered even with instant answers on", () => {
  for (const q of FILTERED_QUERIES) {
    for (const spaces of ["+", "%20"]) {
      const url = searchUrl(q, { spaces });
      assert.equal(T.isInstantAnswerUrl(url), false, `${q} (${spaces})`);
      assert.ok(T.applyRedirect(url, { keepInstantAnswers: true }), q);
    }
  }
});

test("exclusion patterns, which redirect, only match /search on a Google host", () => {
  const matches = (url) => T.NOT_INSTANT_ANSWER_PATTERNS.some((p) => new RegExp(p, "i").test(url));
  assert.equal(matches("https://www.google.com/search?q=how+does+weather+work"), true);
  assert.equal(matches("https://www.google.com/search?hl=en&q=weather+patterns"), true);
  for (const url of [
    "https://www.google.com/maps?q=best+pizza",
    "https://www.google.com/url?q=how+to",
    "https://support.google.com/search?q=how+to",
    "https://www.google.com/search?q=cats&oq=how+to",
  ]) {
    assert.equal(matches(url), false, url);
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
