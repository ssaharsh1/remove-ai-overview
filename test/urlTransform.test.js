const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildRedirectRule,
  isSearchUrl,
  isGoogleSearchUrl,
  hasUdmParam,
  isAlreadyFiltered,
  applyRedirect,
  buildBypassUrl,
  extractTld,
} = require("../lib/urlTransform.js");

test("plain query gets udm=14 appended", () => {
  const url = "https://www.google.com/search?q=cats";
  assert.equal(isSearchUrl(url, "com"), true);
  assert.equal(applyRedirect(url, "com"), "https://www.google.com/search?udm=14&q=cats");
});

test("query with an existing udm param is left alone", () => {
  const url = "https://www.google.com/search?q=cats&udm=2";
  assert.equal(hasUdmParam(url), true);
  assert.equal(isAlreadyFiltered(url), true);
  assert.equal(applyRedirect(url, "com"), null);
});

test("non-search paths are never matched", () => {
  const url = "https://www.google.com/maps?q=cats";
  assert.equal(isSearchUrl(url, "com"), false);
  assert.equal(applyRedirect(url, "com"), null);
});

test("international TLDs, both www and bare host", () => {
  const wwwUrl = "https://www.google.co.uk/search?q=cats";
  const bareUrl = "https://google.co.uk/search?q=cats";
  assert.equal(isSearchUrl(wwwUrl, "co.uk"), true);
  assert.equal(isSearchUrl(bareUrl, "co.uk"), true);
  assert.equal(applyRedirect(wwwUrl, "co.uk"), "https://www.google.co.uk/search?udm=14&q=cats");
  assert.equal(applyRedirect(bareUrl, "co.uk"), "https://google.co.uk/search?udm=14&q=cats");
});

test("query text that literally contains the substring \"udm\" is not mistaken for the parameter", () => {
  // A real browser percent-encodes "=" inside a query VALUE, so typing this
  // search never produces a bare "udm=" that could be confused with the
  // udm param itself.
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", "what does udm=5 mean");
  const urlString = url.toString();
  assert.equal(hasUdmParam(urlString), false);
  assert.equal(isAlreadyFiltered(urlString), false);
  assert.equal(applyRedirect(urlString, "com"), `https://www.google.com/search?udm=14&${url.search.slice(1)}`);
});

test("bare /search with no query string is not matched (documented edge case)", () => {
  const url = "https://www.google.com/search";
  assert.equal(isSearchUrl(url, "com"), false);
  assert.equal(applyRedirect(url, "com"), null);
});

test("buildRedirectRule produces a regexFilter/regexSubstitution pair consistent with applyRedirect", () => {
  const { regexFilter, regexSubstitution } = buildRedirectRule("co.uk");
  assert.equal(regexFilter, "^https?://(www\\.)?google\\.co\\.uk/search\\?");
  assert.equal(regexSubstitution, "\\0udm=14&");

  // Cross-check: a JS RegExp built from the same pattern should match/skip
  // exactly the same fixtures as the pure isSearchUrl/applyRedirect logic.
  const re = new RegExp(regexFilter);
  assert.equal(re.test("https://www.google.co.uk/search?q=cats"), true);
  assert.equal(re.test("https://google.co.uk/search?q=cats"), true);
  assert.equal(re.test("https://www.google.co.uk/maps?q=cats"), false);
  assert.equal(re.test("https://www.google.co.uk/search"), false);
  assert.equal(re.test("https://www.google.com/search?q=cats"), false);
});

test("escape hatch: bypass URL strips udm and marks itself so the allow rule holds", () => {
  const redirected = "https://www.google.com/search?udm=14&q=cats";
  const bypassUrl = buildBypassUrl(redirected);
  assert.equal(hasUdmParam(bypassUrl), false);
  assert.equal(isAlreadyFiltered(bypassUrl), true);
  const parsed = new URL(bypassUrl);
  assert.equal(parsed.searchParams.get("aiob_bypass"), "1");
  assert.equal(parsed.searchParams.get("q"), "cats");
});

test("extractTld pulls the TLD code out of a Google search hostname", () => {
  assert.equal(extractTld("www.google.com"), "com");
  assert.equal(extractTld("google.com"), "com");
  assert.equal(extractTld("www.google.co.uk"), "co.uk");
  assert.equal(extractTld("google.co.uk"), "co.uk");
  assert.equal(extractTld("mail.google.com"), null);
  assert.equal(extractTld("example.com"), null);
});

test("isGoogleSearchUrl matches any Google TLD, not just curated ones", () => {
  assert.equal(isGoogleSearchUrl("https://www.google.com/search?q=cats"), true);
  assert.equal(isGoogleSearchUrl("https://google.co.uk/search?q=cats"), true);
  // A TLD we don't happen to have curated in lib/tldList.js still counts —
  // this check is intentionally TLD-agnostic, unlike isSearchUrl.
  assert.equal(isGoogleSearchUrl("https://www.google.com.pk/search?q=cats"), true);
  assert.equal(isGoogleSearchUrl("https://www.google.com/maps?q=cats"), false);
  assert.equal(isGoogleSearchUrl("https://example.com/search?q=cats"), false);
  assert.equal(isGoogleSearchUrl("https://www.google.com/search"), false);
});

test("applyRedirect without a tld falls back to the generic Google-search check", () => {
  assert.equal(applyRedirect("https://www.google.com/search?q=cats"), "https://www.google.com/search?udm=14&q=cats");
  assert.equal(
    applyRedirect("https://google.com.pk/search?q=cats"),
    "https://google.com.pk/search?udm=14&q=cats"
  );
  assert.equal(applyRedirect("https://www.google.com/search?q=cats&udm=2"), null);
  assert.equal(applyRedirect("https://example.com/search?q=cats"), null);
});

test("malformed URLs fail closed instead of throwing", () => {
  const garbage = "not a url";
  assert.equal(isSearchUrl(garbage, "com"), false);
  assert.equal(isGoogleSearchUrl(garbage), false);
  assert.equal(hasUdmParam(garbage), false);
  assert.equal(isAlreadyFiltered(garbage), false);
  assert.equal(applyRedirect(garbage, "com"), null);
  assert.equal(applyRedirect(garbage), null);
});
