// Service worker (Chrome) / event page (Firefox, which loads the lib files
// itself via background.scripts). Keeps the DNR rulesets and the dynamic
// content script in line with settings and permissions, opens the welcome
// page on first install, and handles the keyboard shortcut.
if (typeof importScripts === "function") {
  importScripts("lib/config.js", "lib/urlTransform.js", "lib/settingsSync.js");
}

const { DEFAULT_SETTINGS, LOCAL_KEYS, UNINSTALL_URL } = self.AiobConfig;
const { getSettings, getStats, syncRulesets, syncOptionalContentScripts } = self.AiobSettingsSync;
const { isGoogleSearchUrl, isFilteredView, buildBypassUrl, buildFilteredUrl } = self.AiobUrlTransform;

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await applyDefaults();
  await initStats();
  await reconcile();
  if (UNINSTALL_URL) chrome.runtime.setUninstallURL(UNINSTALL_URL);
  if (reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});

// Enabled rulesets survive a browser restart, but reasserting them is cheap
// insurance; the popup also does this on every open.
chrome.runtime.onStartup.addListener(reconcile);

chrome.permissions.onAdded.addListener(syncOptionalContentScripts);
chrome.permissions.onRemoved.addListener(syncOptionalContentScripts);

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-original-results") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !isGoogleSearchUrl(tab.url)) return;
  const target = isFilteredView(tab.url) ? buildBypassUrl(tab.url) : buildFilteredUrl(tab.url);
  await chrome.tabs.update(tab.id, { url: target });
});

async function reconcile() {
  await syncRulesets(await getSettings());
  await syncOptionalContentScripts();
}

async function applyDefaults() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const toSet = {};
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (stored[key] === undefined) toSet[key] = value;
  }
  if (Object.keys(toSet).length > 0) await chrome.storage.sync.set(toSet);
}

// Existing users updating from v1.2 have no stats yet; they start counting
// now, like a fresh install.
async function initStats() {
  const { [LOCAL_KEYS.stats]: stats } = await chrome.storage.local.get(LOCAL_KEYS.stats);
  if (!stats) await chrome.storage.local.set({ [LOCAL_KEYS.stats]: await getStats() });
}
