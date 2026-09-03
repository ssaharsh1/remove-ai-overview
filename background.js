// Service worker. Keeps default settings and the DNR ruleset's on/off state
// in sync on every install/update. Settings themselves live in the popup
// (popup.html/popup.js) — there's no separate options page or
// action.onClicked handler, since default_popup already owns the icon click.
//
// The actual Chrome-API mechanics (DNR toggling) live in
// lib/settingsSync.js, shared with popup.js — which in turn needs
// urlTransform.js loaded first.
importScripts("lib/urlTransform.js", "lib/settingsSync.js");
const { fetchJson, syncFilterEnabled } = self.AiobSettingsSync;

const DEFAULTS = {
  aiobFilterEnabled: true,
  aiobEscapeHatchEnabled: true,
};

chrome.runtime.onInstalled.addListener(async () => {
  await applyDefaults();
  await reconcileFilterEnabled();
});

// Belt-and-suspenders alongside onInstalled: a plain browser restart should
// already preserve DNR disabled-rule state per Chrome's docs, but this is
// cheap insurance against reload/restart edge cases onInstalled doesn't
// reliably cover. popup.js does the same reassertion on every popup open,
// which is the primary defense — this just covers the case where the popup
// never gets opened after a restart.
chrome.runtime.onStartup.addListener(async () => {
  await reconcileFilterEnabled();
});

async function applyDefaults() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULTS));
  const toSet = {};
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (stored[key] === undefined) toSet[key] = value;
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.sync.set(toSet);
  }
}

// chrome.declarativeNetRequest.updateStaticRules()'s disabled-rule state is
// persisted across browser restarts but NOT across extension updates
// (confirmed in Chrome's docs), so re-derive it from storage every time
// onInstalled fires, not just on first install.
async function reconcileFilterEnabled() {
  const { aiobFilterEnabled } = await chrome.storage.sync.get(["aiobFilterEnabled"]);
  const redirectRuleIds = await fetchJson("rules/redirectRuleIds.json");
  await syncFilterEnabled(aiobFilterEnabled !== false, redirectRuleIds);
}
