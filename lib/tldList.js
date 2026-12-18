// Dev-time-only input to scripts/generateRules.js. Never loaded by the
// extension at runtime.
//
// DEFAULT_TLDS are granted at install time (manifest host_permissions and the
// static content script's matches). This set is FROZEN at the v1.2 list (minus
// "sa", which was never a Google Search domain — Saudi Arabia is google.com.sa).
// Adding a host there is a permission increase: Chrome disables the extension
// for every existing user until they re-approve it. New domains go in
// EXTRA_TLDS instead, which ship as optional_host_permissions that users grant
// from the popup or the welcome page. test/permissions.test.js enforces this.
const DEFAULT_TLDS = [
  "com", "co.uk", "de", "fr", "ca", "com.au", "co.jp", "co.in", "com.br", "es",
  "it", "nl", "ru", "pl", "co.kr", "com.mx", "co.za", "com.tr", "se", "ch",
  "be", "at", "dk", "fi", "no", "ie", "pt", "gr", "cz", "hu",
  "ro", "sk", "bg", "hr", "si", "lt", "lv", "ee", "co.il", "ae",
  "com.sg", "com.my", "co.th", "com.ph", "com.vn", "com.hk", "com.tw", "co.nz", "com.ar",
];

// Every other Google Search domain listed at
// https://www.google.com/supported_domains (checked December 2026).
const EXTRA_TLDS = [
  "ad", "com.af", "com.ag", "al", "am", "co.ao", "as", "az", "ba", "com.bd",
  "bf", "com.bh", "bi", "bj", "com.bn", "com.bo", "bs", "bt", "co.bw", "by",
  "com.bz", "cd", "cf", "cg", "ci", "co.ck", "cl", "cm", "cn", "com.co",
  "co.cr", "com.cu", "cv", "com.cy", "dj", "dm", "com.do", "dz", "com.ec", "com.eg",
  "com.et", "com.fj", "fm", "ga", "ge", "gg", "com.gh", "com.gi", "gl", "gm",
  "com.gt", "gy", "hn", "ht", "co.id", "im", "iq", "is", "je", "com.jm",
  "jo", "co.ke", "com.kh", "ki", "kg", "com.kw", "kz", "la", "com.lb", "li",
  "lk", "co.ls", "lu", "com.ly", "co.ma", "md", "me", "mg", "mk", "ml",
  "com.mm", "mn", "com.mt", "mu", "mv", "mw", "co.mz", "com.na", "com.ng", "com.ni",
  "ne", "com.np", "nr", "nu", "com.om", "com.pa", "com.pe", "com.pg", "com.pk", "pn",
  "com.pr", "ps", "com.py", "com.qa", "rw", "com.sa", "com.sb", "sc", "sh", "com.sl",
  "sn", "so", "sm", "sr", "st", "com.sv", "td", "tg", "com.tj", "tl",
  "tm", "tn", "to", "tt", "co.tz", "com.ua", "co.ug", "com.uy", "co.uz", "com.vc",
  "co.ve", "co.vi", "vu", "ws", "rs", "co.zm", "co.zw", "cat",
];

const ALL_TLDS = [...DEFAULT_TLDS, ...EXTRA_TLDS];

module.exports = { DEFAULT_TLDS, EXTRA_TLDS, ALL_TLDS };
