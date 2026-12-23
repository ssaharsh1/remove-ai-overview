// Guards against shipping a "permission increase". When an update asks for
// install-time access the previous version didn't have, Chrome disables the
// extension for every existing user until they approve it again, and many
// never do. New domains belong in optional_host_permissions (see
// lib/tldList.js); new API permissions must be warning-free.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const v12Hosts = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "v1.2-host-permissions.json"), "utf8"));

// Permissions with no install warning, plus what v1.2 already had.
const ALLOWED_PERMISSIONS = new Set(["storage", "declarativeNetRequestWithHostAccess", "scripting"]);

const hostOf = (pattern) => pattern.replace(/^\*:\/\//, "").split("/")[0];

test("host_permissions only contains hosts v1.2 already had", () => {
  const extra = manifest.host_permissions.filter((p) => !v12Hosts.includes(p));
  assert.deepEqual(extra, []);
});

test("static content scripts only match hosts v1.2 already had", () => {
  const known = new Set(v12Hosts.map(hostOf));
  for (const cs of manifest.content_scripts) {
    const extra = cs.matches.map(hostOf).filter((h) => !known.has(h));
    assert.deepEqual(extra, []);
  }
});

test("API permissions are limited to warning-free ones", () => {
  const extra = manifest.permissions.filter((p) => !ALLOWED_PERMISSIONS.has(p));
  assert.deepEqual(extra, []);
});

test("never asks for every site", () => {
  const all = [...manifest.host_permissions, ...(manifest.optional_host_permissions || [])];
  assert.equal(all.some((p) => p === "<all_urls>" || hostOf(p).startsWith("*")), false);
});
