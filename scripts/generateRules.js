// Dev-time only. Derives the DNR rulesets, rules/searchMatches.json, and the
// domain-driven parts of manifest.json from lib/tldList.js and
// lib/urlTransform.js. Run with `npm run generate`; the output is committed.
// test/generateRules.test.js fails if the committed files drift from this.
const fs = require("fs");
const path = require("path");
const { DEFAULT_TLDS, EXTRA_TLDS, ALL_TLDS } = require("../lib/tldList.js");
const {
  REDIRECT_REGEX,
  REDIRECT_SUBSTITUTION,
  EXEMPT_REGEX,
  INSTANT_ANSWER_PATTERNS,
  NOT_INSTANT_ANSWER_PATTERNS,
  FILTER_UDM,
} = require("../lib/urlTransform.js");

const ROOT = path.join(__dirname, "..");
const PATHS = {
  filterRules: path.join(ROOT, "rules", "rules.json"),
  instantAnswerRules: path.join(ROOT, "rules", "instantAnswers.json"),
  searchMatches: path.join(ROOT, "rules", "searchMatches.json"),
  manifest: path.join(ROOT, "manifest.json"),
  packageJson: path.join(ROOT, "package.json"),
};

// Rule ids. v1.2 used 1 and 100-149 and toggled single rules on and off;
// Chrome can keep that per-rule disabled state across updates, so the
// current rules use ids v1.2 never had.
const EXEMPT_RULE_ID = 10;
const REDIRECT_RULE_ID = 20;
const INSTANT_ANSWER_ID_START = 1000;
const NOT_INSTANT_ANSWER_ID_START = 5000;

// Highest wins. A request that already picked a view is always left alone; then
// look-alikes of instant answers are filtered; then instant answers skip the
// filter; everything else is redirected.
const PRIORITY = { redirect: 1, instantAnswer: 2, notInstantAnswer: 3, exempt: 4 };

const googleDomains = (tlds) => tlds.map((tld) => `google.${tld}`);
const hostPatterns = (tlds, suffix) =>
  tlds.flatMap((tld) => [`*://www.google.${tld}/${suffix}`, `*://google.${tld}/${suffix}`]);

function computeArtifacts() {
  const requestDomains = googleDomains(ALL_TLDS);

  const filterRules = [
    {
      id: EXEMPT_RULE_ID,
      priority: PRIORITY.exempt,
      action: { type: "allow" },
      condition: { regexFilter: EXEMPT_REGEX, requestDomains, resourceTypes: ["main_frame"] },
    },
    {
      id: REDIRECT_RULE_ID,
      priority: PRIORITY.redirect,
      action: { type: "redirect", redirect: { regexSubstitution: REDIRECT_SUBSTITUTION } },
      condition: { regexFilter: REDIRECT_REGEX, requestDomains, resourceTypes: ["main_frame"] },
    },
  ];

  const instantAnswerRules = [
    ...INSTANT_ANSWER_PATTERNS.map((regexFilter, index) => ({
      id: INSTANT_ANSWER_ID_START + index,
      priority: PRIORITY.instantAnswer,
      action: { type: "allow" },
      // No requestDomains: an allow rule can only cancel this extension's own
      // redirects, which are limited to Google. Repeating 187 domains in each of
      // these rules would add about 1 MB.
      condition: { regexFilter, isUrlFilterCaseSensitive: false, resourceTypes: ["main_frame"] },
    })),
    ...NOT_INSTANT_ANSWER_PATTERNS.map((regexFilter, index) => ({
      id: NOT_INSTANT_ANSWER_ID_START + index,
      priority: PRIORITY.notInstantAnswer,
      action: {
        type: "redirect",
        redirect: {
          transform: { queryTransform: { addOrReplaceParams: [{ key: "udm", value: FILTER_UDM }] } },
        },
      },
      condition: { regexFilter, isUrlFilterCaseSensitive: false, requestDomains, resourceTypes: ["main_frame"] },
    })),
  ];

  return {
    filterRules,
    instantAnswerRules,
    // Granted at install. Frozen: see lib/tldList.js.
    hostPermissions: hostPatterns(DEFAULT_TLDS, "*"),
    contentScriptMatches: hostPatterns(DEFAULT_TLDS, "search*"),
    // Granted later, from the popup or welcome page.
    optionalHostPermissions: hostPatterns(EXTRA_TLDS, "*"),
    // Used at runtime as the chrome.tabs.query() filter when a settings change
    // needs to update already-open search tabs.
    searchMatches: hostPatterns(ALL_TLDS, "search*"),
  };
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function findSearchContentScript(manifest) {
  const entry = (manifest.content_scripts || []).find((cs) =>
    (cs.js || []).some((f) => f.endsWith("searchPage.js"))
  );
  if (!entry) {
    throw new Error("manifest.json has no content_scripts entry loading searchPage.js");
  }
  return entry;
}

function writeArtifacts() {
  const artifacts = computeArtifacts();

  writeJson(PATHS.filterRules, artifacts.filterRules);
  writeJson(PATHS.instantAnswerRules, artifacts.instantAnswerRules);
  writeJson(PATHS.searchMatches, artifacts.searchMatches);

  const manifest = readJson(PATHS.manifest);
  manifest.version = readJson(PATHS.packageJson).version;
  manifest.host_permissions = artifacts.hostPermissions;
  manifest.optional_host_permissions = artifacts.optionalHostPermissions;
  findSearchContentScript(manifest).matches = artifacts.contentScriptMatches;
  writeJson(PATHS.manifest, manifest);

  console.log(
    `Generated ${artifacts.filterRules.length} filter rules and ` +
      `${artifacts.instantAnswerRules.length} instant-answer rules for ${ALL_TLDS.length} Google domains ` +
      `(${DEFAULT_TLDS.length} granted at install, ${EXTRA_TLDS.length} optional).`
  );
}

module.exports = { computeArtifacts, findSearchContentScript, PATHS };

if (require.main === module) {
  writeArtifacts();
}
