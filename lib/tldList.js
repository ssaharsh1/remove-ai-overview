// Curated list of Google country-code TLDs. Not exhaustive (Google operates
// ~190 ccTLD variants) — this covers the major markets. Filtering itself is
// a single global on/off switch (not per-country), so this file is a
// dev-time-only input to scripts/generateRules.js — it never loads into the
// popup, service worker, or content scripts. It exists only because DNR
// rules/match patterns can't wildcard a TLD, so the generator still needs
// one literal, anchored rule per TLD.
const GOOGLE_TLDS = [
  "com",
  "co.uk",
  "de",
  "fr",
  "ca",
  "com.au",
  "co.jp",
  "co.in",
  "com.br",
  "es",
  "it",
  "nl",
  "ru",
  "pl",
  "co.kr",
  "com.mx",
  "co.za",
  "com.tr",
  "se",
  "ch",
  "be",
  "at",
  "dk",
  "fi",
  "no",
  "ie",
  "pt",
  "gr",
  "cz",
  "hu",
  "ro",
  "sk",
  "bg",
  "hr",
  "si",
  "lt",
  "lv",
  "ee",
  "co.il",
  "ae",
  "sa",
  "com.sg",
  "com.my",
  "co.th",
  "com.ph",
  "com.vn",
  "com.hk",
  "com.tw",
  "co.nz",
  "com.ar",
].map((tld) => ({
  tld,
  wwwHost: `www.google.${tld}`,
  bareHost: `google.${tld}`,
}));

if (typeof module !== "undefined" && module.exports) {
  module.exports = { GOOGLE_TLDS };
} else {
  // `self`, not `window` — this also loads inside the service worker
  // (via importScripts), which has no `window`.
  self.AiobTldList = { GOOGLE_TLDS };
}
