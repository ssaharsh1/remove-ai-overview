// Welcome page, opened once by background.js on first install.
const C = self.AiobConfig;
const { hasAllOptionalOrigins, requestAllGoogleDomains, syncOptionalContentScripts } = self.AiobSettingsSync;
const $ = (id) => document.getElementById(id);

init().catch((err) => console.error("Turn Off AI Overviews: welcome page", err));

async function init() {
  $("sourceLink").href = C.SOURCE_URL;
  $("allDomainsLink").addEventListener("click", onAllDomains);
  await Promise.all([renderShortcutTip(), renderCountryCallout(), renderAllDomainsLink()]);
}

// Region codes from the browser's own language settings ("en-PK" -> "pk").
// No network request, no geolocation.
function regionCodes() {
  const codes = new Set();
  for (const tag of navigator.languages || [navigator.language]) {
    try {
      const region = new Intl.Locale(tag).maximize().region;
      if (region) codes.add(region.toLowerCase());
    } catch {
      // Ignore malformed language tags.
    }
  }
  return [...codes];
}

function hostOf(origin) {
  return origin.replace(/^\*:\/\//, "").replace(/\/\*$/, "");
}

// Optional origins for a region: the Google domain whose last label is the
// country code (google.com.pk for PK). The UK is the one whose code differs.
function originsForRegion(region) {
  const label = region === "gb" ? "uk" : region;
  const optional = chrome.runtime.getManifest().optional_host_permissions || [];
  return optional.filter((origin) => hostOf(origin).split(".").pop() === label);
}

async function renderCountryCallout() {
  for (const region of regionCodes()) {
    const origins = originsForRegion(region);
    if (origins.length === 0) continue;
    const domain = hostOf(origins.find((o) => !hostOf(o).startsWith("www.")) || origins[0]);
    if (await chrome.permissions.contains({ origins })) {
      $("tryIt").href = `https://www.${domain}/search?q=why+is+the+sky+blue`;
      return;
    }
    const otherDefaults = chrome.runtime.getManifest().host_permissions.length / 2 - 1;
    $("countryTitle").textContent = `Searching on ${domain}?`;
    $("countryDesc").textContent =
      `The extension starts on google.com and ${otherDefaults} other major Google domains. ` +
      `Turn it on for ${domain} too; your browser will ask you to confirm.`;
    $("countryButton").addEventListener("click", async () => {
      const granted = await chrome.permissions.request({ origins });
      if (!granted) return;
      await syncOptionalContentScripts();
      $("countryTitle").textContent = `Done: ${domain} is covered too.`;
      $("countryDesc").textContent = "Searches there now open without AI Overviews.";
      $("countryButton").hidden = true;
      $("tryIt").href = `https://www.${domain}/search?q=why+is+the+sky+blue`;
    });
    $("countryCallout").hidden = false;
    return;
  }
}

async function renderAllDomainsLink() {
  $("allDomainsLink").hidden = await hasAllOptionalOrigins();
}

async function onAllDomains() {
  if (await requestAllGoogleDomains()) {
    $("allDomainsLink").hidden = true;
    $("countryCallout").hidden = true;
  }
}

async function renderShortcutTip() {
  if (!chrome.commands) return;
  const commands = await chrome.commands.getAll();
  const toggle = commands.find((c) => c.name === "toggle-original-results");
  if (!toggle || !toggle.shortcut) return;
  const kbd = document.createElement("kbd");
  kbd.textContent = toggle.shortcut;
  $("fullPageTip").append(" Or press ", kbd, " to switch back and forth.");
}
