// Settings defaults and constants shared by the service worker, popup,
// welcome page, and content script. Attached to `self` so it works in all of
// them (service workers have no `window`).
(function () {
  const CHROME_STORE_ID = "acmlcgcmkejnnknhelfblnlldmmhafkh";

  const config = {
    // chrome.storage.sync: the user's choices.
    DEFAULT_SETTINGS: {
      aiobFilterEnabled: true,
      aiobEscapeHatchEnabled: true,
      aiobKeepInstantAnswers: true,
    },

    RULESET_IDS: {
      filter: "aiob_ruleset",
      instantAnswers: "aiob_instant_answers",
    },

    // chrome.storage.local keys: per-device counters and one-time UI state.
    // Nothing here ever leaves the browser.
    LOCAL_KEYS: {
      stats: "aiobStats", // { filteredSearches: number, installedAt: ms }
      reviewPrompt: "aiobReviewPrompt", // undefined | "shown" | "rated" | "dismissed"
    },

    // Ask for a rating once, only after the extension has clearly been useful.
    REVIEW_PROMPT: { minFilteredSearches: 25, minDaysInstalled: 3 },

    // Fill in the Edge and Firefox URLs once those listings are live; until
    // then, users on those stores just never see the rating prompt.
    REVIEW_URLS: {
      chrome: `https://chromewebstore.google.com/detail/${CHROME_STORE_ID}/reviews`,
      edge: "",
      firefox: "",
    },

    SOURCE_URL: "https://github.com/ssaharsh1/remove-ai-overview",

    // Opened by Chrome after an uninstall. Must be live (GitHub Pages serving
    // docs/) before a release that sets it; scripts/package.js checks.
    UNINSTALL_URL: "https://ssaharsh1.github.io/remove-ai-overview/uninstall.html",

    CONTENT_SCRIPT_ID: "aiob-optional-domains",
  };

  // Which store this copy came from, so "Rate it" goes to the right place.
  config.detectStore = function () {
    const runtime = typeof chrome !== "undefined" ? chrome.runtime : null;
    if (runtime && runtime.getURL("").startsWith("moz-extension://")) return "firefox";
    const updateUrl = (runtime && runtime.getManifest().update_url) || "";
    if (updateUrl.includes("edge.microsoft.com")) return "edge";
    return "chrome";
  };

  config.reviewUrl = function () {
    return config.REVIEW_URLS[config.detectStore()] || "";
  };

  self.AiobConfig = config;
})();
