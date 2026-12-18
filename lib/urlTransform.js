// Pure, framework-free URL logic shared by scripts/generateRules.js (Node),
// the service worker, the popup, and the content script. No Chrome APIs here,
// so it's unit-testable without a browser.
//
// The DNR rules match the raw URL string, not a parsed query. That's safe for
// normally-formed URLs: a browser percent-encodes "=" and "&" inside a query
// VALUE (%3D, %26), so free text can never produce a literal "&udm=" or "?q=".
// The functions below use real query parsing and are the source of truth;
// tests check the regexes against them.
//
// Wrapped in a function so its names don't leak into the global scope it shares
// with the other scripts loaded alongside it.
(function () {
  // --- The filter ruleset ---------------------------------------------------

  // One redirect rule covers every Google domain. Its condition pairs this
  // regex with requestDomains (the full list of Google domains), so a host like
  // google.evil.com can't match even though the regex alone would allow it.
  const REDIRECT_REGEX = "^https?://(www\\.)?google\\.[a-z.]+/search\\?";
  // regexSubstitution replaces only the matched prefix (through "?"), so the
  // original query string is kept as-is after the inserted parameter.
  const REDIRECT_SUBSTITUTION = "\\0udm=14&";

  // Requests already carrying one of these are left alone:
  //   udm          Google's own view selector (Web, Images, Videos, AI Mode, ...)
  //   tbm          the older view selector Google still uses for News (tbm=nws)
  //   aiob_bypass  our per-search "show original results" marker
  const EXEMPT_REGEX = "[?&](udm|tbm|aiob_bypass)=";

  const FILTER_UDM = "14";
  const BYPASS_PARAM = "aiob_bypass";

  // --- The instant-answers ruleset -----------------------------------------
  //
  // Google's Web filter drops instant answers (weather, calculator, unit
  // conversion, ...). Queries matching these patterns skip the redirect, so
  // people keep those answers. Google rarely shows AI Overviews on them anyway.
  //
  // Each pattern becomes its own DNR allow rule. Chrome compiles regexFilter with
  // RE2 under a small memory cap, so each pattern is kept short and uses only
  // syntax that RE2 and JavaScript share (no lookarounds, no \b). The e2e test
  // checks every one with chrome.declarativeNetRequest.isRegexSupported().

  const SP = "(\\+|%20)"; // one encoded space inside the q value
  const WORD_START = "[?&]q=([^&#]*" + SP + ")?"; // start of q, or right after a space
  const WORD_END = "(" + SP + "[^&#]*)?(&|#|$)"; // end of the word, then the rest of q
  const NUMBER = "[0-9][0-9.,]*";

  function anyWord(words) {
    return WORD_START + "(" + words.join("|") + ")" + WORD_END;
  }

  function phrase(...words) {
    return words.join(SP);
  }

  function wholeQuery(body) {
    return "[?&]q=" + body + "(&|#|$)";
  }

  // "100 usd to eur", "5km in miles", "72f to c": an amount, a unit, then
  // to/in/into and the target unit. Listing units on both sides blows Chrome's
  // regex memory cap, so the target is any one or two words; requiring the
  // amount keeps that from matching ordinary questions ("c in python").
  function conversion(units) {
    return wholeQuery(
      NUMBER + SP + "?(" + units.join("|") + ")" + SP + "(to|in|into)" + SP + "[a-z%0-9.]+(" + SP + "[a-z]+)?"
    );
  }

  // "usd to inr": currency codes with no amount.
  function currencyPair(codes) {
    return wholeQuery("(" + codes.join("|") + ")" + SP + "(to|in)" + SP + "[a-z]{3}");
  }

  const CURRENCY_CODES = [
    ["usd", "eur", "gbp", "inr", "jpy", "cny", "cad", "aud"],
    ["mxn", "brl", "krw", "chf", "sek", "nok", "dkk", "pln"],
    ["try", "zar", "sgd", "hkd", "nzd", "php", "idr", "thb"],
    ["vnd", "pkr", "ngn", "egp", "aed", "sar", "btc", "bitcoin"],
  ];

  const INSTANT_ANSWER_PATTERNS = [
    // Weather (English, Spanish/Portuguese, German, Italian/French, Indonesian, Japanese)
    anyWord(["weather", "forecast", "clima", "wetter", "meteo", "m%C3%A9t%C3%A9o", "cuaca", "%E5%A4%A9%E6%B0%97"]),
    // Clock, time zones, sun times
    anyWord([phrase("what", "time"), phrase("time", "in"), phrase("time", "zone"), "timezone", "sunrise", "sunset"]),
    // Built-in tools
    anyWord(["timer", "stopwatch", "metronome", "calculator"]),
    anyWord([phrase("flip", "a", "coin"), phrase("coin", "flip"), phrase("roll", "a", "die"), phrase("roll", "dice")]),
    anyWord([phrase("random", "number"), phrase("color", "picker")]),
    // Live data cards
    anyWord([phrase("live", "score"), "scores", "standings", phrase("flight", "status")]),
    anyWord([phrase("stock", "price"), phrase("share", "price"), phrase("exchange", "rate")]),
    // Dictionary and translation, only as the first word: "define x", "translate x"
    "[?&]q=(define|translate)(\\+|%20|%3A)",
    // Arithmetic: 2+2, (3+4)*2, 100/4, 2^10, 6×7
    // (parentheses may arrive encoded or literal, depending on the encoder)
    wholeQuery("(\\+|%28|\\()*" + NUMBER + "((\\+|%20)*(%2B|-|\\*|%2A|%2F|%5E|x|%C3%97|%C3%B7)(\\+|%20|%28|\\()*" + NUMBER + "(%29|\\))*)+"),
    // Percentages: 15% of 80, what is 15 percent of 80
    wholeQuery("(what" + SP + "is" + SP + ")?" + NUMBER + "(%25|" + SP + "percent)" + SP + "of" + SP + NUMBER + "(%3F)?"),
    // Currency, with an amount ("100 usd to eur") or without ("usd to inr")
    ...CURRENCY_CODES.map(conversion),
    ...CURRENCY_CODES.map(currencyPair),
    conversion(["dollars?", "euros?", "pounds?", "rupees?", "yen", "yuan", "pesos?", "reais"]),
    // Units
    conversion(["km", "kilometers?", "kilometres?", "miles?", "mi", "m", "meters?", "metres?"]),
    conversion(["cm", "mm", "inch(es)?", "in", "ft", "feet", "foot", "yards?", "yd"]),
    conversion(["kg", "kilograms?", "g", "grams?", "lbs?", "oz", "ounces?", "stones?"]),
    conversion(["c", "f", "k", "celsius", "fahrenheit", "kelvin", "%C2%B0c", "%C2%B0f"]),
    conversion(["l", "liters?", "litres?", "ml", "gallons?", "gal", "quarts?", "pints?"]),
    conversion(["cups?", "tbsp", "tsp", "tablespoons?", "teaspoons?", "fl" + SP + "?oz"]),
    conversion(["mph", "kph", "kmh", "km%2Fh", "knots", "m%2Fs"]),
    conversion(["kb", "mb", "gb", "tb", "bytes?"]),
    conversion(["kilobytes?", "megabytes?", "gigabytes?", "terabytes?"]),
    conversion(["seconds?", "minutes?", "hours?", "days?", "weeks?", "months?", "years?"]),
    conversion(["acres?", "hectares?"]),
    conversion(["sq" + SP + "?(ft|m|km|mi)", "square" + SP + "(feet|meters?|miles?)"]),
  ];

  const INSTANT_ANSWER_REGEXES = INSTANT_ANSWER_PATTERNS.map((p) => new RegExp(p, "i"));

  // --- URL helpers -----------------------------------------------------------

  // Returns null instead of throwing on anything malformed.
  function safeParseUrl(urlString) {
    try {
      return new URL(urlString);
    } catch {
      return null;
    }
  }

  // "www.google.co.uk" -> "co.uk", "google.com" -> "com"; null for anything else.
  function extractTld(hostname) {
    const match = hostname.match(/^(?:www\.)?google\.([a-z.]+)$/);
    return match ? match[1] : null;
  }

  // An http(s) request to /search with a query string, on google.<tld> (www or
  // bare). Pass `tlds` to require one of those TLDs; omit it to accept any.
  function isGoogleSearchUrl(urlString, tlds) {
    const url = safeParseUrl(urlString);
    if (!url) return false;
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const tld = extractTld(url.hostname);
    if (tld === null) return false;
    if (tlds && !tlds.includes(tld)) return false;
    if (url.pathname !== "/search") return false;
    return url.search.length > 1;
  }

  function hasParam(urlString, name) {
    const url = safeParseUrl(urlString);
    return url ? url.searchParams.has(name) : false;
  }

  function hasUdmParam(urlString) {
    return hasParam(urlString, "udm");
  }

  function hasBypassMarker(urlString) {
    return hasParam(urlString, BYPASS_PARAM);
  }

  // Mirrors EXEMPT_REGEX: the filter leaves these requests alone.
  function isExempt(urlString) {
    return hasParam(urlString, "udm") || hasParam(urlString, "tbm") || hasBypassMarker(urlString);
  }

  // True when the page is Google's Web-only view.
  function isFilteredView(urlString) {
    const url = safeParseUrl(urlString);
    return url ? url.searchParams.get("udm") === FILTER_UDM : false;
  }

  // Mirrors the instant-answers ruleset.
  function isInstantAnswerUrl(urlString) {
    return INSTANT_ANSWER_REGEXES.some((re) => re.test(urlString));
  }

  function getQuery(urlString) {
    const url = safeParseUrl(urlString);
    return url ? url.searchParams.get("q") : null;
  }

  // Pure-JS mirror of what the DNR rules do to a request. Returns the redirect
  // target, or null when the rules would leave the URL alone.
  function applyRedirect(urlString, { tlds, keepInstantAnswers = false } = {}) {
    if (!isGoogleSearchUrl(urlString, tlds)) return null;
    if (isExempt(urlString)) return null;
    if (keepInstantAnswers && isInstantAnswerUrl(urlString)) return null;
    const url = new URL(urlString);
    return `${url.origin}${url.pathname}?udm=${FILTER_UDM}&${url.search.slice(1)}`;
  }

  // "Show original results": drop the view selector and add the per-search
  // bypass marker, so the exempt rule lets this one navigation through.
  function buildBypassUrl(urlString) {
    const url = new URL(urlString);
    url.searchParams.delete("udm");
    url.searchParams.delete("tbm");
    url.searchParams.set(BYPASS_PARAM, "1");
    return url.toString();
  }

  // The opposite of buildBypassUrl: force the Web-only view for this search.
  function buildFilteredUrl(urlString) {
    const url = new URL(urlString);
    url.searchParams.delete("udm");
    url.searchParams.delete("tbm");
    url.searchParams.delete(BYPASS_PARAM);
    const rest = url.search.slice(1);
    return `${url.origin}${url.pathname}?udm=${FILTER_UDM}${rest ? `&${rest}` : ""}`;
  }

  // Drop only udm, leaving the DNR rules to decide again (used when a new search
  // from a filtered page is an instant-answer query).
  function stripUdm(urlString) {
    const url = new URL(urlString);
    url.searchParams.delete("udm");
    return url.toString();
  }

  // Google's "All" tab (and pagination on an unfiltered page) links to the same
  // search with no view selector. The redirect would turn that straight back
  // into the Web view, so the content script routes these links through
  // buildBypassUrl instead.
  function isAllTabLink(linkUrl, pageUrl) {
    const link = safeParseUrl(linkUrl);
    const page = safeParseUrl(pageUrl);
    if (!link || !page) return false;
    if (link.hostname !== page.hostname || link.pathname !== "/search") return false;
    if (!isGoogleSearchUrl(link.href)) return false;
    if (isExempt(link.href)) return false;
    const q = link.searchParams.get("q");
    return q !== null && q === page.searchParams.get("q");
  }

  const exports_ = {
    REDIRECT_REGEX,
    REDIRECT_SUBSTITUTION,
    EXEMPT_REGEX,
    INSTANT_ANSWER_PATTERNS,
    FILTER_UDM,
    BYPASS_PARAM,
    extractTld,
    isGoogleSearchUrl,
    hasUdmParam,
    hasBypassMarker,
    isExempt,
    isFilteredView,
    isInstantAnswerUrl,
    getQuery,
    applyRedirect,
    buildBypassUrl,
    buildFilteredUrl,
    stripUdm,
    isAllTabLink,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exports_;
  } else {
    // `self`, not `window`: this also loads in the service worker.
    self.AiobUrlTransform = exports_;
  }
})();
