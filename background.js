importScripts('pricing.js');

const { DEFAULTS } = self.PriceSoftener;
const BUILT_IN = chrome.runtime.getManifest().content_scripts[0].matches;
const SCRIPT_ID = 'user-sites';
const FILES = ['pricing.js', 'content.js'];

// Sites the user switched on from the popup ("Enable on this site").
async function userSites() {
  const { origins = [] } = await chrome.permissions.getAll();
  return origins.filter((o) => !BUILT_IN.includes(o) && !/^\*?:?\/\/\*\/\*$|^https?:\/\/\*\/\*$/.test(o));
}

// Keeps the content script registered for exactly those sites.
async function syncUserSites() {
  const matches = await userSites();
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (!matches.length) {
    if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    return;
  }
  const script = { id: SCRIPT_ID, matches, js: FILES, runAt: 'document_start', persistAcrossSessions: true };
  if (existing.length) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.sync.get(null);
  await chrome.storage.sync.set({ ...DEFAULTS, ...current });
  await syncUserSites();
});

chrome.runtime.onStartup.addListener(syncUserSites);

// A site was just switched on: register it and soften the tabs already open there.
chrome.permissions.onAdded.addListener(async ({ origins = [] }) => {
  await syncUserSites();
  if (!origins.length) return;
  const tabs = await chrome.tabs.query({ url: origins });
  for (const tab of tabs) {
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES }).catch(() => {});
  }
});

chrome.permissions.onRemoved.addListener(syncUserSites);

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-prices') return;
  const { enabled } = await chrome.storage.sync.get({ enabled: DEFAULTS.enabled });
  await chrome.storage.sync.set({ enabled: !enabled });
});
