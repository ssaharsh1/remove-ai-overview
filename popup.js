// Talks directly to chrome.storage/declarativeNetRequest via
// lib/settingsSync.js (shared with background.js) — no messaging layer.
const { fetchJson, syncFilterEnabled, syncOpenSearchTabs } = self.AiobSettingsSync;

const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const filterToggle = document.getElementById("filterToggle");
const escapeHatchToggle = document.getElementById("escapeHatchToggle");
const status = document.getElementById("status");

let redirectRuleIds = null; // flat array of DNR rule ids, fetched once on load
let statusTimer = null;

init();

async function init() {
  redirectRuleIds = await fetchJson("rules/redirectRuleIds.json");
  const stored = await chrome.storage.sync.get(["aiobFilterEnabled", "aiobEscapeHatchEnabled"]);
  const filterEnabled = stored.aiobFilterEnabled !== false;

  filterToggle.checked = filterEnabled;
  escapeHatchToggle.checked = stored.aiobEscapeHatchEnabled !== false;
  updateSummary(filterEnabled);

  filterToggle.addEventListener("change", onFilterToggle);
  escapeHatchToggle.addEventListener("change", onEscapeHatchToggle);

  // The DNR ruleset's disabled-rule state isn't guaranteed to survive an
  // extension reload (only guaranteed across plain browser restarts).
  // Rather than rely on background.js's onInstalled reconciliation catching
  // every case that can cause drift, re-assert it here too — every popup
  // open is a natural checkpoint to make the live state match storage again.
  await syncFilterEnabled(filterEnabled, redirectRuleIds);
}

async function onFilterToggle(event) {
  const enabled = event.target.checked;
  await chrome.storage.sync.set({ aiobFilterEnabled: enabled });
  await syncFilterEnabled(enabled, redirectRuleIds);
  updateSummary(enabled);
  try {
    await syncOpenSearchTabs(enabled);
    showStatus("Saved");
  } catch (err) {
    console.error("AI Overview Blocker: failed to update open search tabs", err);
    showStatus("Saved, but couldn't refresh open tabs — reload them manually");
  }
}

function updateSummary(filterEnabled) {
  statusDot.classList.toggle("dot-off", !filterEnabled);
  statusText.textContent = filterEnabled ? "Filtering Google Search" : "Off — AI Overview is not filtered";
}

async function onEscapeHatchToggle(event) {
  await chrome.storage.sync.set({ aiobEscapeHatchEnabled: event.target.checked });
  showStatus("Saved");
}

function showStatus(message) {
  status.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    status.textContent = "";
  }, 1200);
}
