// Runs on Google search pages: statically on the domains granted at install,
// and registered dynamically (lib/settingsSync.js) on optional domains the
// user has granted. When the filter is on, it:
//   - keeps Google's "All" tab working (the redirect would otherwise send it
//     straight back to the Web view)
//   - sends new instant-answer searches typed on a filtered page (weather,
//     2+2, ...) to the full page, where the answer card lives
//   - counts AI-free searches, locally, and shows the "Show original results"
//     pill on filtered pages
//   - asks for a rating once, after the extension has clearly been useful
// When the filter is off, it does nothing.
(function () {
  if (window.__aiobSearchPage) return; // static and dynamic registrations can overlap
  window.__aiobSearchPage = true;

  const T = self.AiobUrlTransform;
  const C = self.AiobConfig;
  const HOST_ID = "aiob-search-page-ui";
  const DAY_MS = 24 * 60 * 60 * 1000;

  main().catch((err) => console.error("Turn Off AI Overviews:", err));

  async function main() {
    if (!T.isGoogleSearchUrl(location.href)) return;
    const settings = await getSettings();
    if (!settings.aiobFilterEnabled) return;

    keepAllTabWorking();
    if (settings.aiobKeepInstantAnswers) passInstantAnswerSearchesThrough();

    if (!T.isFilteredView(location.href)) return;
    const stats = await countFilteredSearch();
    if (!settings.aiobEscapeHatchEnabled) return;
    mountUi({ stats, askForReview: await shouldAskForReview(stats) });
  }

  async function getSettings() {
    const stored = await chrome.storage.sync.get(Object.keys(C.DEFAULT_SETTINGS));
    const settings = { ...C.DEFAULT_SETTINGS };
    for (const key of Object.keys(settings)) {
      if (stored[key] !== undefined) settings[key] = stored[key];
    }
    return settings;
  }

  // Rewrites the link just before the browser follows it, so new-tab,
  // middle-click, and keyboard activation all get the fixed URL too.
  function keepAllTabWorking() {
    const rewrite = (event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link && T.isAllTabLink(link.href, location.href)) {
        link.href = T.buildBypassUrl(link.href);
      }
    };
    for (const type of ["pointerdown", "mousedown", "click", "auxclick", "contextmenu", "focusin", "keydown"]) {
      document.addEventListener(type, rewrite, true);
    }
  }

  // A new search typed into the box on a filtered page keeps udm=14, so the
  // instant-answers rule never gets a say. Catch those navigations and drop
  // udm, letting the rules decide again. A different view of the SAME search
  // (clicking Google's "Web" tab) is left alone. Uses the Navigation API, so
  // this is Chrome/Edge only; elsewhere the search simply stays filtered.
  function passInstantAnswerSearchesThrough() {
    if (!("navigation" in window)) return;
    window.navigation.addEventListener("navigate", (event) => {
      if (!event.cancelable || event.hashChange || event.downloadRequest !== null) return;
      const destination = event.destination.url;
      if (!T.isGoogleSearchUrl(destination) || !T.isFilteredView(destination)) return;
      if (T.getQuery(destination) === T.getQuery(location.href)) return;
      if (!T.isInstantAnswerUrl(destination)) return;
      event.preventDefault();
      location.assign(T.stripUdm(destination));
    });
  }

  // Counts fresh navigations only, not reloads or back/forward.
  async function countFilteredSearch() {
    const key = C.LOCAL_KEYS.stats;
    const { [key]: saved } = await chrome.storage.local.get(key);
    const stats = { filteredSearches: 0, installedAt: Date.now(), ...saved };
    const [entry] = performance.getEntriesByType("navigation");
    if (!entry || entry.type === "navigate") {
      stats.filteredSearches += 1;
      await chrome.storage.local.set({ [key]: stats });
    }
    return stats;
  }

  async function shouldAskForReview(stats) {
    const { minFilteredSearches, minDaysInstalled } = C.REVIEW_PROMPT;
    if (!C.reviewUrl()) return false;
    if (stats.filteredSearches < minFilteredSearches) return false;
    if (Date.now() - stats.installedAt < minDaysInstalled * DAY_MS) return false;
    const key = C.LOCAL_KEYS.reviewPrompt;
    const { [key]: state } = await chrome.storage.local.get(key);
    return state === undefined;
  }

  function setReviewState(state) {
    return chrome.storage.local.set({ [C.LOCAL_KEYS.reviewPrompt]: state });
  }

  // --- UI (in a shadow root, so Google's CSS can't restyle it) ----------------

  function mountUi({ stats, askForReview }) {
    if (document.getElementById(HOST_ID)) return;
    const host = el("div", { id: HOST_ID });
    const root = host.attachShadow({ mode: "open" });
    const style = el("style");
    style.textContent = STYLES;
    const wrap = el("div", { class: "wrap" });
    if (askForReview) wrap.append(reviewCard(stats));
    wrap.append(pill(host));
    root.append(style, wrap);
    (document.body || document.documentElement).append(host);
  }

  function pill(host) {
    const bar = el("div", { class: "pill", role: "group", "aria-label": "Turn Off AI Overviews" });
    const show = el(
      "button",
      { class: "show", type: "button", title: "Reload this search with Google's full page" },
      "Show original results"
    );
    show.addEventListener("click", () => location.assign(T.buildBypassUrl(location.href)));
    const close = el(
      "button",
      { class: "close", type: "button", "aria-label": "Hide this button on this page", title: "Hide on this page" },
      "×"
    );
    close.addEventListener("click", () => host.remove());
    bar.append(show, close);
    return bar;
  }

  function reviewCard(stats) {
    const card = el("div", { class: "card", role: "dialog", "aria-labelledby": "aiob-review-title" });
    const title = el(
      "p",
      { class: "title", id: "aiob-review-title" },
      `${stats.filteredSearches.toLocaleString()} AI-free searches so far`
    );
    const body = el("p", { class: "body" }, "If this extension has been useful, a quick rating helps other people find it.");
    const rate = el("a", { class: "rate", href: C.reviewUrl(), target: "_blank", rel: "noopener noreferrer" }, "Rate it");
    const later = el("button", { class: "later", type: "button" }, "No thanks");
    const finish = (state) => {
      setReviewState(state);
      card.remove();
    };
    rate.addEventListener("click", () => finish("rated"));
    later.addEventListener("click", () => finish("dismissed"));
    const actions = el("div", { class: "actions" });
    actions.append(rate, later);
    card.append(title, body, actions);
    // Shown once, whatever the user does with it.
    setReviewState("shown");
    return card;
  }

  function el(tag, attrs = {}, text) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const STYLES = `
    :host { all: initial; }
    .wrap {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
      display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    button { font: inherit; color: inherit; background: none; border: 0; margin: 0; cursor: pointer; }
    button:focus-visible, a:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 2px; }
    .pill {
      display: flex; align-items: center; background: #1e222c; color: #fff;
      border-radius: 999px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);
    }
    .show { padding: 8px 6px 8px 14px; border-radius: 999px 0 0 999px; }
    .close { padding: 6px 12px 8px 8px; font-size: 16px; line-height: 1; opacity: 0.7; border-radius: 0 999px 999px 0; }
    .close:hover { opacity: 1; }
    .card {
      max-width: 280px; padding: 12px 14px; border-radius: 12px;
      background: #fff; color: #202124; border: 1px solid #dadce0;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
    }
    .card p { margin: 0; }
    .title { font-weight: 600; }
    .card .body { margin-top: 4px; color: #5f6368; }
    .actions { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
    .rate {
      background: #1a0dab; color: #fff; text-decoration: none; font-weight: 600;
      padding: 6px 14px; border-radius: 999px;
    }
    .later { padding: 6px 8px; color: #5f6368; }
    @media (prefers-color-scheme: dark) {
      .card { background: #303134; color: #e8eaed; border-color: #3c4043; }
      .card .body, .later { color: #9aa0a6; }
      .rate { background: #8ab4f8; color: #202124; }
    }
    @media print { .wrap { display: none; } }
  `;
})();
