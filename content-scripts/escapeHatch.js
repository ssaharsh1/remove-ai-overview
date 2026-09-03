// Always-on, scoped only to the Google search hosts already required for
// the redirect engine — adds no new permission surface. Shows a small
// per-query "show original results" banner when the current page was
// filtered to udm=14, and lets the user bypass it for this query only.
// Nothing here is written to storage, so the bypass never persists.
//
// If filtering is DISABLED in settings, don't wait for a click — correct it
// immediately. Whatever put udm=14 on the page (a stray browser setting, a
// DNR sync gap, anything) doesn't matter here: this always works via the
// same aiob_bypass marker + allow rule the manual button uses, so it's a
// reliable fix regardless of root cause. Tradeoff: "disabled" now means
// Google search never shows the Web-only view, even if you reach it by
// deliberately clicking Google's own "Web" filter tab yourself.
(function () {
  const BANNER_ID = "aiob-escape-hatch-banner";

  async function init() {
    if (document.getElementById(BANNER_ID)) return;

    const params = new URLSearchParams(location.search);
    if (params.get("udm") !== "14") return;

    const { aiobFilterEnabled, aiobEscapeHatchEnabled } = await chrome.storage.sync.get([
      "aiobFilterEnabled",
      "aiobEscapeHatchEnabled",
    ]);

    if (aiobFilterEnabled === false) {
      window.location.href = window.AiobUrlTransform.buildBypassUrl(location.href);
      return;
    }

    if (aiobEscapeHatchEnabled === false) return;

    showBanner();
  }

  function showBanner() {
    const banner = document.createElement("div");
    banner.id = BANNER_ID;
    Object.assign(banner.style, {
      position: "fixed",
      bottom: "16px",
      right: "16px",
      zIndex: "2147483647",
      background: "#1e222c",
      color: "#fff",
      padding: "8px 14px",
      borderRadius: "999px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      fontSize: "13px",
      boxShadow: "0 2px 10px rgba(0,0,0,0.25)",
      cursor: "pointer",
      userSelect: "none",
    });
    banner.textContent = "Show original results";
    banner.addEventListener("click", () => {
      const bypassUrl = window.AiobUrlTransform.buildBypassUrl(location.href);
      window.location.href = bypassUrl;
    });
    document.body.appendChild(banner);
  }

  init();
})();
