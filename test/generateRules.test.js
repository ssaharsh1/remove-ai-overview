// Drift guard: fails if lib/tldList.js, lib/urlTransform.js, or package.json
// changed without re-running `npm run generate`. Writes no files.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { computeArtifacts, findSearchContentScript, PATHS } = require("../scripts/generateRules.js");
const { ALL_TLDS } = require("../lib/tldList.js");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const artifacts = computeArtifacts();
const manifest = readJson(PATHS.manifest);

test("committed rule files match the generator", () => {
  assert.deepEqual(readJson(PATHS.filterRules), artifacts.filterRules);
  assert.deepEqual(readJson(PATHS.instantAnswerRules), artifacts.instantAnswerRules);
  assert.deepEqual(readJson(PATHS.searchMatches), artifacts.searchMatches);
});

test("manifest.json domain lists match the generator", () => {
  assert.deepEqual(manifest.host_permissions, artifacts.hostPermissions);
  assert.deepEqual(manifest.optional_host_permissions, artifacts.optionalHostPermissions);
  assert.deepEqual(findSearchContentScript(manifest).matches, artifacts.contentScriptMatches);
});

test("manifest.json version matches package.json", () => {
  assert.equal(manifest.version, readJson(PATHS.packageJson).version);
});

test("every rule id is unique across both rulesets", () => {
  const ids = [...artifacts.filterRules, ...artifacts.instantAnswerRules].map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("v1.2 rule ids are never reused (their disabled state can survive updates)", () => {
  const v12Ids = new Set([1, ...Array.from({ length: 50 }, (_, i) => 100 + i)]);
  for (const rule of [...artifacts.filterRules, ...artifacts.instantAnswerRules]) {
    assert.equal(v12Ids.has(rule.id), false, `rule ${rule.id}`);
  }
});

test("every rule is limited to top-level navigations, and every redirect to Google domains", () => {
  const expected = ALL_TLDS.map((tld) => `google.${tld}`);
  for (const rule of [...artifacts.filterRules, ...artifacts.instantAnswerRules]) {
    if (rule.action.type === "redirect") {
      assert.deepEqual(rule.condition.requestDomains, expected, `rule ${rule.id}`);
    }
    assert.deepEqual(rule.condition.resourceTypes, ["main_frame"], `rule ${rule.id}`);
  }
});

test("priorities: own view > exclusions > instant answers > redirect", () => {
  const { filterRules, instantAnswerRules } = artifacts;
  const exempt = filterRules.find((r) => r.action.type === "allow");
  const redirect = filterRules.find((r) => r.action.type === "redirect");
  const allowed = instantAnswerRules.filter((r) => r.action.type === "allow");
  const excluded = instantAnswerRules.filter((r) => r.action.type === "redirect");
  assert.ok(allowed.length > 0 && excluded.length > 0);
  assert.equal(allowed.length + excluded.length, instantAnswerRules.length);
  for (const rule of allowed) assert.ok(rule.priority > redirect.priority);
  for (const rule of excluded) {
    assert.ok(rule.priority > allowed[0].priority && rule.priority < exempt.priority);
    assert.deepEqual(rule.action.redirect.transform.queryTransform.addOrReplaceParams, [{ key: "udm", value: "14" }]);
  }
  for (const rule of instantAnswerRules) assert.equal(rule.condition.isUrlFilterCaseSensitive, false);
});

test("manifest lists both rulesets", () => {
  const ids = manifest.declarative_net_request.rule_resources.map((r) => r.id);
  assert.deepEqual(ids, ["aiob_ruleset", "aiob_instant_answers"]);
});
