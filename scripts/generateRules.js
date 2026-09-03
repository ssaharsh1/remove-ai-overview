// Dev-time only. Derives rules/rules.json, rules/redirectRuleIds.json, and
// the TLD-driven arrays in manifest.json (host_permissions, the
// escape-hatch content script's matches) from lib/tldList.js — the single
// source of truth for which Google TLDs are supported.
//
// One static DNR rule per TLD is unavoidable: DNR regexFilter/match
// patterns can't wildcard a TLD without risking a match on an
// attacker-controlled host like google.evil.com, so each curated TLD gets
// its own literal, anchored rule. But nothing at RUNTIME needs to know
// which TLD is which anymore — the filter is a single on/off switch, so
// redirectRuleIds.json is just the flat list of rule ids to disable/enable
// together, not a per-TLD map. lib/tldList.js itself never loads into the
// popup, service worker, or content scripts; it's a dev-time-only input to
// this generator.
//
// Run with `npm run generate`. Output is committed to the repo; nothing in
// this file runs at install time or in the shipped extension.
const fs = require("fs");
const path = require("path");
const { GOOGLE_TLDS } = require("../lib/tldList.js");
const { buildRedirectRule } = require("../lib/urlTransform.js");

const ROOT = path.join(__dirname, "..");
const RULES_PATH = path.join(ROOT, "rules", "rules.json");
const REDIRECT_RULE_IDS_PATH = path.join(ROOT, "rules", "redirectRuleIds.json");
const SEARCH_MATCHES_PATH = path.join(ROOT, "rules", "searchMatches.json");
const MANIFEST_PATH = path.join(ROOT, "manifest.json");

// Reserved so the shared allow rule (id 1) and per-TLD redirect rules never
// collide, even if the TLD list grows.
const ALLOW_RULE_ID = 1;
const REDIRECT_ID_START = 100;

function computeArtifacts() {
  const allowRule = {
    id: ALLOW_RULE_ID,
    priority: 2,
    action: { type: "allow" },
    condition: {
      regexFilter: "[?&](udm=|aiob_bypass=)",
      resourceTypes: ["main_frame"],
    },
  };

  const redirectRules = GOOGLE_TLDS.map((entry, index) => {
    const { regexFilter, regexSubstitution } = buildRedirectRule(entry.tld);
    return {
      id: REDIRECT_ID_START + index,
      priority: 1,
      action: { type: "redirect", redirect: { regexSubstitution } },
      condition: { regexFilter, resourceTypes: ["main_frame"] },
    };
  });

  const rules = [allowRule, ...redirectRules];
  const redirectRuleIds = redirectRules.map((rule) => rule.id);

  const hostPermissions = GOOGLE_TLDS.flatMap((entry) => [
    `*://${entry.wwwHost}/*`,
    `*://${entry.bareHost}/*`,
  ]);

  const escapeHatchMatches = GOOGLE_TLDS.flatMap((entry) => [
    `*://${entry.wwwHost}/search*`,
    `*://${entry.bareHost}/search*`,
  ]);

  return { rules, redirectRuleIds, hostPermissions, escapeHatchMatches };
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function writeArtifacts() {
  const { rules, redirectRuleIds, hostPermissions, escapeHatchMatches } = computeArtifacts();

  writeJson(RULES_PATH, rules);
  writeJson(REDIRECT_RULE_IDS_PATH, redirectRuleIds);
  // Reused at runtime by lib/settingsSync.js (fetched via
  // chrome.runtime.getURL) as the `url` filter for chrome.tabs.query() when
  // syncing already-open search tabs to a settings change — same
  // path-scoped hosts as the always-on escape-hatch content script, just
  // exposed as plain data too.
  writeJson(SEARCH_MATCHES_PATH, escapeHatchMatches);

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error("manifest.json not found — scaffold the static manifest fields first.");
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  manifest.host_permissions = hostPermissions;

  const escapeHatchScript = (manifest.content_scripts || []).find((cs) =>
    (cs.js || []).some((f) => f.endsWith("escapeHatch.js"))
  );
  if (!escapeHatchScript) {
    throw new Error(
      "manifest.json has no content_scripts entry loading escapeHatch.js — scaffold it first."
    );
  }
  escapeHatchScript.matches = escapeHatchMatches;

  writeJson(MANIFEST_PATH, manifest);

  console.log(
    `Generated ${rules.length} DNR rules (1 allow + ${redirectCount(rules)} redirect) for ${GOOGLE_TLDS.length} TLDs.`
  );
  console.log(`host_permissions: ${hostPermissions.length} entries.`);
  console.log(`escape-hatch content_scripts matches: ${escapeHatchMatches.length} entries.`);
}

function redirectCount(rules) {
  return rules.filter((r) => r.action.type === "redirect").length;
}

module.exports = { computeArtifacts, GOOGLE_TLDS };

if (require.main === module) {
  writeArtifacts();
}
