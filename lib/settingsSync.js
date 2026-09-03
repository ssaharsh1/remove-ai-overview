// Chrome-API orchestration shared between background.js (service worker,
// loaded via importScripts) and popup.js (loaded via <script>). Keeping this
// in one file means the two entry points can never drift out of sync with
// each other — previously this logic was copy-pasted in both places.
//
// Attached to `self` rather than `window` because service workers have no
// `window`; `self` resolves correctly in both contexts.
(function () {
  async function fetchJson(relativePath) {
    const response = await fetch(chrome.runtime.getURL(relativePath));
    return response.json();
  }

  // Enables or disables every redirect rule together — filtering is a
  // single on/off switch, not per-country, so redirectRuleIds is just the
  // flat list from rules/redirectRuleIds.json.
  async function syncFilterEnabled(enabled, redirectRuleIds) {
    await chrome.declarativeNetRequest.updateStaticRules({
      rulesetId: "aiob_ruleset",
      disableRuleIds: enabled ? [] : redirectRuleIds,
      enableRuleIds: enabled ? redirectRuleIds : [],
    });
  }

  // Turning filtering off only stops FUTURE /search requests from being
  // redirected — an already-open tab keeps whatever URL it last loaded, udm
  // param and all. Reloading that tab would just re-fetch the same udm=14
  // URL again, since reload() re-requests the tab's *current* address
  // rather than a corrected one. So instead of reloading, rewrite each open
  // search tab's URL to match the current setting: strip udm=14 if
  // filtering was just turned off, add it if filtering was just turned on
  // and the tab has no udm param yet. A tab already on some other udm value
  // (Images, a manual AI Mode visit, an escape-hatch bypass) is left alone,
  // same as the DNR allow rule would leave it alone.
  //
  // The strip path uses buildBypassUrl (same helper the escape-hatch banner
  // uses) rather than a plain searchParams.delete("udm") — that adds the
  // aiob_bypass marker too, so the allow rule guarantees this navigation
  // can't get re-redirected no matter what put udm=14 there in the first
  // place. A bare strip has no such guarantee.
  async function syncOpenSearchTabs(enabled) {
    if (!self.AiobUrlTransform) {
      throw new Error("lib/urlTransform.js must be loaded before lib/settingsSync.js");
    }
    const { isGoogleSearchUrl, applyRedirect, buildBypassUrl } = self.AiobUrlTransform;

    const matches = await fetchJson("rules/searchMatches.json");
    const tabs = await chrome.tabs.query({ url: matches });

    const results = await Promise.allSettled(
      tabs.map((tab) => {
        if (!isGoogleSearchUrl(tab.url)) return Promise.resolve();
        const url = new URL(tab.url);

        if (enabled && !url.searchParams.has("udm")) {
          const redirected = applyRedirect(tab.url);
          return redirected ? chrome.tabs.update(tab.id, { url: redirected }) : Promise.resolve();
        }
        if (!enabled && url.searchParams.get("udm") === "14") {
          return chrome.tabs.update(tab.id, { url: buildBypassUrl(tab.url) });
        }
        return Promise.resolve();
      })
    );

    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length > 0) {
      console.error(
        "AI Overview Blocker: failed to update some open search tabs",
        failed.map((r) => r.reason)
      );
    }
  }

  self.AiobSettingsSync = {
    fetchJson,
    syncFilterEnabled,
    syncOpenSearchTabs,
  };
})();
