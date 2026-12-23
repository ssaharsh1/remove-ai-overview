// Chrome-API orchestration shared by background.js (service worker) and the
// popup and welcome pages. Needs lib/config.js and lib/urlTransform.js loaded
// first.
(function () {
  const { DEFAULT_SETTINGS, RULESET_IDS, LOCAL_KEYS, CONTENT_SCRIPT_ID } = self.AiobConfig;

  async function fetchJson(relativePath) {
    const response = await fetch(chrome.runtime.getURL(relativePath));
    return response.json();
  }

  async function getSettings() {
    const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
    const settings = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (stored[key] !== undefined) settings[key] = stored[key];
    }
    return settings;
  }

  async function getStats() {
    const { [LOCAL_KEYS.stats]: stats } = await chrome.storage.local.get(LOCAL_KEYS.stats);
    return { filteredSearches: 0, installedAt: Date.now(), ...stats };
  }

  // Makes the live DNR state match the settings. Whole rulesets are switched
  // on and off; the enabled set persists across restarts but not across
  // extension updates, so background.js calls this on every install/update
  // and startup, and the popup calls it on every open.
  async function syncRulesets(settings) {
    const enable = [];
    const disable = [];
    (settings.aiobFilterEnabled ? enable : disable).push(RULESET_IDS.filter);
    (settings.aiobFilterEnabled && settings.aiobKeepInstantAnswers ? enable : disable).push(
      RULESET_IDS.instantAnswers
    );
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enable,
      disableRulesetIds: disable,
    });
  }

  // Origins from optional_host_permissions that the user has granted.
  async function getGrantedOptionalOrigins() {
    const optional = new Set(chrome.runtime.getManifest().optional_host_permissions || []);
    const { origins = [] } = await chrome.permissions.getAll();
    return origins.filter((origin) => optional.has(origin));
  }

  async function hasAllOptionalOrigins() {
    const origins = chrome.runtime.getManifest().optional_host_permissions || [];
    return origins.length === 0 || chrome.permissions.contains({ origins });
  }

  // The static content script only covers the domains granted at install.
  // For optional domains the user has granted since, register the same
  // script dynamically.
  async function syncOptionalContentScripts() {
    const granted = await getGrantedOptionalOrigins();
    const matches = granted.map((origin) => origin.replace(/\/\*$/, "/search*"));
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [CONTENT_SCRIPT_ID] });
    if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
    }
    if (matches.length === 0) return;
    const [staticScript] = chrome.runtime.getManifest().content_scripts;
    await chrome.scripting.registerContentScripts([
      { id: CONTENT_SCRIPT_ID, matches, js: staticScript.js, runAt: "document_idle" },
    ]);
  }

  // Asks for every optional Google domain at once. Must run inside a click
  // handler (Chrome only shows permission prompts for a user gesture).
  async function requestAllGoogleDomains() {
    const origins = chrome.runtime.getManifest().optional_host_permissions || [];
    const granted = await chrome.permissions.request({ origins });
    if (granted) await syncOptionalContentScripts();
    return granted;
  }

  // DNR changes only affect new requests, so after the filter is switched,
  // bring already-open search tabs in line: add udm=14 when turning it on,
  // take it off (with the bypass marker, so nothing re-redirects) when turning
  // it off. Tabs on another view (Images, News, a bypassed search) are left
  // alone, as the rules would leave them.
  async function syncOpenSearchTabs(settings) {
    const { isGoogleSearchUrl, isFilteredView, applyRedirect, buildBypassUrl } = self.AiobUrlTransform;
    const matches = await fetchJson("rules/searchMatches.json");
    const tabs = await chrome.tabs.query({ url: matches });

    const results = await Promise.allSettled(
      tabs.map(async (tab) => {
        if (!tab.url || !isGoogleSearchUrl(tab.url)) return;
        if (settings.aiobFilterEnabled) {
          const target = applyRedirect(tab.url, { keepInstantAnswers: settings.aiobKeepInstantAnswers });
          if (target) await chrome.tabs.update(tab.id, { url: target });
        } else if (isFilteredView(tab.url)) {
          await chrome.tabs.update(tab.id, { url: buildBypassUrl(tab.url) });
        }
      })
    );

    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length > 0) {
      throw new Error(`Couldn't update ${failed.length} open search tab(s): ${failed[0].reason}`);
    }
  }

  self.AiobSettingsSync = {
    fetchJson,
    getSettings,
    getStats,
    syncRulesets,
    getGrantedOptionalOrigins,
    hasAllOptionalOrigins,
    syncOptionalContentScripts,
    requestAllGoogleDomains,
    syncOpenSearchTabs,
  };
})();
