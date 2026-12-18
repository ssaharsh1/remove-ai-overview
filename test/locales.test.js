// Every locale must translate every message, within the Chrome Web Store's
// length limits (the name and summary come from these files).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LOCALES_DIR = path.join(__dirname, "..", "_locales");
const read = (locale) => JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, locale, "messages.json"), "utf8"));
const english = read("en");
const locales = fs.readdirSync(LOCALES_DIR).filter((d) => fs.statSync(path.join(LOCALES_DIR, d)).isDirectory());
const LIMITS = { extName: 75, extDescription: 132 };

test("manifest strings point at messages that exist", () => {
  const manifest = fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8");
  for (const [, key] of manifest.matchAll(/__MSG_(\w+)__/g)) assert.ok(english[key], key);
});

for (const locale of locales) {
  test(`${locale}: has every message, within store limits`, () => {
    const messages = read(locale);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(english).sort());
    for (const [key, { message }] of Object.entries(messages)) {
      assert.ok(message && message.trim(), `${key} is empty`);
      if (LIMITS[key]) assert.ok([...message].length <= LIMITS[key], `${key} is ${[...message].length} chars`);
    }
  });
}
