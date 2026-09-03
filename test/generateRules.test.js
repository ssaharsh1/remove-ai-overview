// Drift guard: fails if lib/tldList.js was edited without re-running
// `npm run generate` to refresh the committed rules.json /
// redirectRuleIds.json / manifest.json arrays. Does not write any files
// itself.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { computeArtifacts } = require("../scripts/generateRules.js");

const ROOT = path.join(__dirname, "..");

test("rules/rules.json matches what the generator would produce", () => {
  const { rules } = computeArtifacts();
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, "rules", "rules.json"), "utf8"));
  assert.deepEqual(committed, rules);
});

test("rules/redirectRuleIds.json matches what the generator would produce", () => {
  const { redirectRuleIds } = computeArtifacts();
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, "rules", "redirectRuleIds.json"), "utf8"));
  assert.deepEqual(committed, redirectRuleIds);
});

test("manifest.json host_permissions matches the generator output", () => {
  const { hostPermissions } = computeArtifacts();
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.host_permissions, hostPermissions);
});

test("rules/searchMatches.json matches the generator output", () => {
  const { escapeHatchMatches } = computeArtifacts();
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, "rules", "searchMatches.json"), "utf8"));
  assert.deepEqual(committed, escapeHatchMatches);
});

test("manifest.json escape-hatch content_scripts matches the generator output", () => {
  const { escapeHatchMatches } = computeArtifacts();
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  const escapeHatchScript = manifest.content_scripts.find((cs) =>
    cs.js.some((f) => f.endsWith("escapeHatch.js"))
  );
  assert.ok(escapeHatchScript, "expected a content_scripts entry loading escapeHatch.js");
  assert.deepEqual(escapeHatchScript.matches, escapeHatchMatches);
});

test("every static rule id is unique", () => {
  const { rules } = computeArtifacts();
  const ids = rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});
