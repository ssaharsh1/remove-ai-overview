// Talks to chrome.storage / declarativeNetRequest directly through
// lib/settingsSync.js (shared with background.js); no messaging layer.
const C = self.AiobConfig;
const {
  getSettings,
  getStats,
  syncRulesets,
  syncOpenSearchTabs,
  getGrantedOptionalOrigins,
  hasAllOptionalOrigins,
  requestAllGoogleDomains,
} = self.AiobSettingsSync;

const $ = (id) => document.getElementById(id);
const filterToggle = $("filterToggle");
const instantToggle = $("instantToggle");
const escapeHatchToggle = $("escapeHatchToggle");
let statusTimer = null;

init().catch((err) => {
  console.error("Turn Off AI Overviews: popup failed to load", err);
  showStatus("Something went wrong loading settings. Try reopening this popup.", 0);
});

async function init() {
  const settings = await getSettings();
  filterToggle.checked = settings.aiobFilterEnabled;
  instantToggle.checked = settings.aiobKeepInstantAnswers;
  escapeHatchToggle.checked = settings.aiobEscapeHatchEnabled;
  renderSummary(settings);

  filterToggle.addEventListener("change", onFilterToggle);
  instantToggle.addEventListener("change", onInstantToggle);
  escapeHatchToggle.addEventListener("change", onEscapeHatchToggle);
  $("domainsButton").addEventListener("click", onAddDomains);

  setUpFooter();
  await Promise.all([renderStats(), renderDomains(), renderShortcut()]);

  // Every popup open is a natural checkpoint to make the live DNR state match
  // storage again (enabled rulesets reset on extension updates).
  await syncRulesets(settings);
}

async function onFilterToggle() {
  const settings = await saveAndSync({ aiobFilterEnabled: filterToggle.checked });
  try {
    await syncOpenSearchTabs(settings);
    showStatus("Saved");
  } catch (err) {
    console.error("Turn Off AI Overviews:", err);
    showStatus("Saved, but couldn't refresh open tabs. Reload them to see the change.", 4000);
  }
}

async function onInstantToggle() {
  await saveAndSync({ aiobKeepInstantAnswers: instantToggle.checked });
  showStatus("Saved. Applies to your next search.");
}

async function onEscapeHatchToggle() {
  await chrome.storage.sync.set({ aiobEscapeHatchEnabled: escapeHatchToggle.checked });
  showStatus("Saved");
}

async function saveAndSync(change) {
  await chrome.storage.sync.set(change);
  const settings = await getSettings();
  await syncRulesets(settings);
  renderSummary(settings);
  return settings;
}

async function onAddDomains() {
  try {
    const granted = await requestAllGoogleDomains();
    showStatus(granted ? "Now on for every Google domain" : "No change");
  } catch (err) {
    console.error("Turn Off AI Overviews:", err);
    showStatus("Couldn't add the other domains.", 4000);
  }
  await renderDomains();
}

function renderSummary(settings) {
  $("statusDot").classList.toggle("dot-off", !settings.aiobFilterEnabled);
  $("statusText").textContent = settings.aiobFilterEnabled
    ? "Filtering Google Search"
    : "Off: AI Overviews are not filtered";
  instantToggle.disabled = !settings.aiobFilterEnabled;
  $("instantRow").classList.toggle("is-disabled", !settings.aiobFilterEnabled);
}

async function renderStats() {
  const { filteredSearches } = await getStats();
  if (filteredSearches > 0) {
    $("statNumber").textContent = filteredSearches.toLocaleString();
    $("stat").hidden = false;
  }
}

async function renderDomains() {
  const manifest = chrome.runtime.getManifest();
  const defaultCount = manifest.host_permissions.length / 2;
  const optionalCount = (manifest.optional_host_permissions || []).length / 2;
  const allGranted = await hasAllOptionalOrigins();
  const grantedCount = (await getGrantedOptionalOrigins()).length / 2;
  const total = defaultCount + optionalCount;

  if (allGranted) {
    $("domainsDesc").textContent = `On for all ${total} Google country domains.`;
    $("domainsButton").hidden = true;
  } else {
    const on = defaultCount + Math.floor(grantedCount);
    $("domainsDesc").textContent =
      `On for ${on} of ${total} Google domains, including google.com. ` +
      `Turn on the rest if you use a local Google like google.com.pk or google.co.id.`;
    $("domainsButton").hidden = false;
  }
}

async function renderShortcut() {
  if (!chrome.commands) return;
  const commands = await chrome.commands.getAll();
  const toggle = commands.find((c) => c.name === "toggle-original-results");
  const tip = $("shortcutTip");
  tip.replaceChildren();
  if (toggle && toggle.shortcut) {
    const kbd = document.createElement("kbd");
    kbd.textContent = toggle.shortcut;
    tip.append("Shortcut: press ", kbd, " on a Google search to switch between AI-free and full results.");
  } else {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "text-link";
    link.textContent = "Set a keyboard shortcut";
    link.addEventListener("click", openShortcutSettings);
    tip.append(link, " to switch a search between AI-free and full results.");
  }
  tip.hidden = false;
}

function openShortcutSettings() {
  if (chrome.commands.openShortcutSettings) {
    chrome.commands.openShortcutSettings(); // Firefox
  } else {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  }
}

function setUpFooter() {
  const reviewUrl = C.reviewUrl();
  if (reviewUrl) {
    $("rateLink").href = reviewUrl;
    $("rateLink").hidden = false;
  }
  $("sourceLink").href = C.SOURCE_URL;
}

function showStatus(message, durationMs = 1500) {
  const status = $("status");
  status.textContent = message;
  clearTimeout(statusTimer);
  if (durationMs > 0) {
    statusTimer = setTimeout(() => {
      status.textContent = "";
    }, durationMs);
  }
}
