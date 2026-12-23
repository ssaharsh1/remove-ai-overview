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
  // Google's Web filter drops instant answers (weather, unit conversion, ...),
  // so searches that ask for one skip the redirect. Skipping it also lets an AI
  // Overview through, which is the one thing this extension must not do, so:
  //
  //   - A pattern describes the WHOLE search, never a word inside it. "weather
  //     in chicago" skips the filter; "how does weather affect mood" doesn't.
  //   - Only kinds of search that Google answers without an AI Overview are here,
  //     checked on live Google (December 2026). Left out because Google showed
  //     one: percentages, definitions, translations, stock prices, flight status,
  //     timers, and tools like dice, coin flip and color picker.
  //   - When unsure, leave it out. The cost is a missing card, and "Show original
  //     results" is one click away.
  //
  // Each pattern becomes its own DNR rule. Chrome compiles regexFilter with RE2
  // under a small memory cap, so long lists are split across several patterns,
  // and only syntax RE2 and JavaScript share is used (no lookarounds, no \b). The
  // e2e test checks every one with isRegexSupported() and runs the test queries
  // through Chrome's own rule matcher.

  const SP = "(\\+|%20)"; // one encoded space inside the q value
  const WORD = "([^&#+%]|%[^2]|%2[^0])+"; // one word: anything but a space
  const NUMBER = "[0-9][0-9.,]*";

  const oneOf = (words) => "(" + words.join("|") + ")";
  const maybe = (body) => "(" + body + ")?";
  const phrase = (...words) => words.join(SP);
  const ANY = "[^&#]+"; // any number of words; only between two fixed parts
  const wordsUpTo = (max) => WORD + "(" + SP + WORD + "){0," + (max - 1) + "}";
  const wholeQuery = (body) => "[?&]q=" + body + "(&|#|$)";
  // For exclusions, which redirect: these must match /search only, never other
  // Google pages that take a q parameter (google.com/maps?q=...).
  const SEARCH_Q = "^https?://(www\\.)?google\\.[^/]+/search\\?([^#]*&)?q=";
  const AFTER_SPACE = "([^&#]*" + SP + ")?"; // start of q, or right after a space
  const WORD_END = "(" + SP + "|&|#|$)";

  // Splits a word list into alternations small enough for Chrome's regex cap,
  // which depends on total length rather than the number of words.
  function split(words, maxLength) {
    const groups = [[]];
    let length = 0;
    for (const word of words) {
      if (length + word.length > maxLength && length > 0) {
        groups.push([]);
        length = 0;
      }
      groups[groups.length - 1].push(word);
      length += word.length;
    }
    return groups.map(oneOf);
  }

  // "5 km to miles", "72f in c". Both sides must be units of the same kind, so
  // "3 days in paris" and "20 pounds in 2 months" don't count.
  function conversions(units, { amount = NUMBER + SP + "?" } = {}) {
    const groups = split(units, 24);
    return groups.flatMap((from) =>
      groups.map((to) => wholeQuery(amount + from + SP + "(to|in|into)" + SP + to))
    );
  }

  const WHEN = "(today|tonight|tomorrow|now|" + phrase("this", "week(end)?") + ")";
  const WHEN_INTL = "(hoy|hoje|heute|morgen|oggi|domani|demain|besok|" + phrase("hari", "ini") + ")";
  // First words of common multi-word cities, for "weather new york".
  const CITY_STARTS = [
    "new", "los", "las", "san", "santa", "st", "fort", "el", "north", "south", "east", "west", "hong", "salt",
  ];
  const DAYS = "(hourly|[0-9]+(" + SP + "|-)day)" + SP; // "10 day ", "hourly "
  const WEATHER_INTL = ["wetter", "meteo", "m%C3%A9t%C3%A9o", "cuaca", "clima"];
  const TENKI = "%E5%A4%A9%E6%B0%97"; // Japanese for "weather"
  const TIME_ZONES = [
    "pst", "est", "cst", "mst", "gmt", "utc", "bst", "cet", "ist", "jst", "aest",
    "pacific", "eastern", "central", "mountain",
  ];

  const TIGHT_OPERATOR = SP + "*(%2B|\\*|%2A|%5E|%C3%97|%C3%B7)" + SP + "*"; // + * ^ × ÷
  const SPACED_OPERATOR = SP + "(-|%2F)" + SP; // "10 - 4", not "9-11", "24/7" or a phone number
  const OPERAND = "(%28|\\()*" + NUMBER + "(%29|\\))*"; // parentheses arrive encoded or literal

  const LEAGUES = [
    "nba", "nfl", "mlb", "nhl", "wnba", "mls", "ncaa", "ipl", "f1", "epl",
    phrase("premier", "league"), phrase("champions", "league"), phrase("europa", "league"),
    phrase("la", "liga"), phrase("serie", "a"), "bundesliga", phrase("ligue", "1"),
    phrase("world", "cup"), phrase("college", "football"), phrase("college", "basketball"),
    "football", "basketball", "baseball", "hockey", "soccer", "cricket", "tennis",
  ];

  const CURRENCIES = [
    "usd", "eur", "gbp", "inr", "jpy", "cny", "cad", "aud", "mxn", "brl", "krw", "chf", "sek", "nok",
    "dkk", "pln", "try", "zar", "sgd", "hkd", "nzd", "php", "idr", "thb", "vnd", "pkr", "ngn", "egp",
    "aed", "sar", "btc", "bitcoin",
    "dollars?", "euros?", "pounds?", "rupees?", "yen", "yuan", "pesos?", "reais", "won", "francs?",
  ];

  const UNITS = {
    length: [
      "km", "kilometers?", "kilometres?", "miles?", "mi", "m", "meters?", "metres?", "cm", "centimeters?",
      "mm", "inch(es)?", "in", "ft", "feet", "foot", "yards?", "yd",
    ],
    weight: ["kg", "kilograms?", "kilos?", "g", "grams?", "mg", "lbs?", "pounds?", "oz", "ounces?", "stones?", "tons?", "tonnes?"],
    temperature: ["c", "f", "k", "celsius", "fahrenheit", "kelvin", "%C2%B0c", "%C2%B0f"],
    volume: [
      "l", "liters?", "litres?", "ml", "gallons?", "gal", "quarts?", "pints?", "cups?", "tbsp", "tsp",
      "tablespoons?", "teaspoons?", "oz", "fl" + SP + "?oz",
    ],
    speed: ["mph", "kph", "kmh", "km%2Fh", "knots", "m%2Fs"],
    data: ["kb", "mb", "gb", "tb", "bytes?", "kilobytes?", "megabytes?", "gigabytes?", "terabytes?"],
    time: ["seconds?", "minutes?", "mins?", "hours?", "days?", "weeks?", "months?", "years?"],
    area: ["acres?", "hectares?", "m2", "sq" + SP + "?(ft|m|km|mi)", "square" + SP + "(feet|meters?|miles?)"],
  };

  const INSTANT_ANSWER_PATTERNS = [
    // Current weather: "weather today", "weather in new york city", "what's the weather in chicago"
    wholeQuery("weather" + maybe(SP + "forecast") + maybe(SP + WHEN)),
    wholeQuery("weather" + SP + "in" + SP + wordsUpTo(3)),
    wholeQuery("weather" + SP + "in" + SP + ANY + SP + WHEN),
    ...["(what|how)(%27|')?s" + SP + maybe("the" + SP), phrase("what", "is", "the") + SP].flatMap((ask) => [
      wholeQuery(ask + "weather" + maybe(SP + WHEN)),
      wholeQuery(ask + "weather" + SP + "in" + SP + wordsUpTo(2)),
      wholeQuery(ask + "weather" + SP + "in" + SP + ANY + SP + WHEN),
    ]),
    // "chicago weather", "new york city weather", "chicago weather this weekend"
    wholeQuery(wordsUpTo(2) + maybe(SP + "city") + SP + "weather" + maybe(SP + "forecast")),
    wholeQuery(wordsUpTo(2) + SP + "weather" + SP + WHEN),
    // "weather chicago", "weather boston ma", "weather new york", "weather salt lake city"
    wholeQuery("weather" + SP + WORD + maybe(SP + "[a-z]{2}")),
    wholeQuery("weather" + SP + WORD + maybe(SP + "[a-z]{2}") + SP + WHEN),
    ...split(CITY_STARTS, 25).flatMap((start) => [
      wholeQuery("weather" + SP + start + SP + WORD + maybe(SP + "city")),
      wholeQuery("weather" + SP + start + SP + ANY + SP + WHEN),
    ]),
    // "weather forecast for denver", "10 day forecast boston", "hourly weather"
    wholeQuery(phrase("weather", "forecast") + SP + maybe("(in|for)" + SP) + wordsUpTo(2)),
    wholeQuery(DAYS + "(weather|forecast)" + maybe(SP + maybe("(in|for)" + SP) + wordsUpTo(2))),
    wholeQuery(DAYS + phrase("weather", "forecast") + maybe(SP + ANY)),
    // German, Italian, French, Indonesian, Spanish/Portuguese, Japanese
    ...split(WEATHER_INTL, 13).flatMap((weather) => [
      wholeQuery(weather + maybe(SP + WHEN_INTL)),
      wholeQuery(weather + SP + "(in|en|em|a|di|%C3%A0)" + SP + wordsUpTo(2)),
    ]),
    // (not "clima", which also means "climate" or "atmosphere")
    ...split(WEATHER_INTL.filter((w) => w !== "clima"), 13).flatMap((weather) => [
      wholeQuery(weather + SP + WORD),
      wholeQuery(weather + SP + WORD + SP + WHEN_INTL),
    ]),
    wholeQuery(maybe(WORD + SP) + TENKI + maybe(SP + WORD)),

    // Clock: "what time is it in tokyo", "time in london", "pst time zone"
    ...[phrase("what", "time", "is", "it"), "(current|local)" + SP + "time"].flatMap((ask) => [
      wholeQuery(ask + maybe(SP + maybe("right" + SP) + "now")),
      wholeQuery(ask + SP + "in" + SP + wordsUpTo(2)),
      wholeQuery(ask + SP + "in" + SP + ANY + SP + "(city|now)"),
    ]),
    wholeQuery("time" + SP + maybe("right" + SP) + "now"),
    wholeQuery("time" + SP + "in" + SP + wordsUpTo(3)),
    ...split(TIME_ZONES, 30).map((zone) => wholeQuery(zone + SP + "time" + maybe(SP + "zone") + maybe(SP + "now"))),
    // "what time is sunset", "what time is sunrise in paris". Not "tomorrow": Google
    // answers that with an AI Overview.
    wholeQuery(phrase("what", "time", "is") + SP + maybe("the" + SP) + "(sunset|sunrise)" + maybe(SP + "in" + SP + WORD)),

    // Calculator: the word itself, or arithmetic such as 2+2, (3+4)*2, 10 - 4, 100/4.
    // Unspaced division needs a 3-digit number first, so "9/11" and "24/7" don't count.
    wholeQuery("calculator"),
    wholeQuery(OPERAND + "((" + TIGHT_OPERATOR + "|" + SPACED_OPERATOR + ")" + OPERAND + ")+"),
    wholeQuery("[0-9]{3}[0-9.,]*%2F" + NUMBER),

    // Sports: "nba standings", "premier league scores today"
    ...split(LEAGUES, 26).map((league) =>
      wholeQuery(league + SP + maybe("live" + SP) + "(scores?|standings)" + maybe(SP + "(today|tonight|yesterday|live)"))
    ),

    // Currency ("100 usd to eur", "usd to inr") and units ("5 km to miles")
    ...conversions(CURRENCIES, { amount: maybe(NUMBER + SP + "?") }),
    wholeQuery(WORD + SP + "to" + SP + WORD + SP + phrase("exchange", "rate") + maybe(SP + "today")),
    ...Object.values(UNITS).flatMap((units) => conversions(units)),
  ];

  // Searches that fit a pattern above but ask about something else. These
  // outrank it and are filtered as usual.
  const NOT_INSTANT_ANSWER_PATTERNS = [
    // Questions and comparisons, or weather at some other time of year:
    // "how does weather ...", "weather vs climate", "weather in paris in april"
    ...split(
      [
        "how", "why", "should", "can", "does", "affects?", "causes?", "best", "vs", "versus", "average", "climate",
        "january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
        "november", "december", "spring", "summer", "fall", "autumn", "winter",
        "abril", "avril", "mai", "juin", "juni", "juli", "mayo", "junio", "julio", "agosto",
      ],
      26
    ).map((word) => SEARCH_Q + AFTER_SPACE + word + WORD_END),
    // Kinds of weather: "severe weather", "under the weather"
    ...split(
      [
        "is", "are", "of", "and", "or", "for", "define", phrase("under", "the"), "bad", "cold", "hot", "warm",
        "severe", "extreme", "inclement", "space", "stormy", "rainy", "wet", "dry", "tropical", "aviation",
      ],
      26
    ).map((word) => SEARCH_Q + AFTER_SPACE + word + SP + "weather" + WORD_END),
    // Things named after weather: "weather patterns", "weather app"
    ...split(
      [
        "patterns?", "and", "or", "apps?", "radar", "stripping", "vane", "balloons?", "channel", "stations?",
        "fronts?", "symbols?", "instruments?", "idioms?", "maps?", "underground", "alerts?", "warnings?",
        "words?", "vocabulary", "meaning", "definition", "changes?", "facts", "types?", "delays?", "report",
      ],
      26
    ).map((word) => SEARCH_Q + AFTER_SPACE + "weather" + SP + word + WORD_END),
    // "time in range" (diabetes), "time in a bottle" (song)
    ...split(
      ["a", "range", "therapeutic", "prison", "jail", "space", "heaven", "nature", "hours", "minutes"],
      26
    ).map((word) => SEARCH_Q + "time" + SP + "in" + SP + word + WORD_END),
  ];

  const INSTANT_ANSWER_REGEXES = INSTANT_ANSWER_PATTERNS.map((p) => new RegExp(p, "i"));
  const NOT_INSTANT_ANSWER_REGEXES = NOT_INSTANT_ANSWER_PATTERNS.map((p) => new RegExp(p, "i"));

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
    return (
      INSTANT_ANSWER_REGEXES.some((re) => re.test(urlString)) &&
      !NOT_INSTANT_ANSWER_REGEXES.some((re) => re.test(urlString))
    );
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
    NOT_INSTANT_ANSWER_PATTERNS,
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
