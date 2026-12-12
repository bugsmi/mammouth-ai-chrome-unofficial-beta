import { STORAGE_KEYS } from '../lib/config.js';

chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'mammouth-selection', title: 'Demander à Mammouth AI : « %s »', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'mammouth-page', title: 'Demander à Mammouth AI de résumer cette page', contexts: ['page'] });
  });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.commands.onCommand.addListener(async command => {
  if (command !== 'open-mammouth-panel') return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.windowId != null) await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.windowId) return;
  const prompt = info.menuItemId === 'mammouth-selection'
    ? `Explique le texte sélectionné suivant : « ${info.selectionText || ''} »`
    : 'Résume cette page.';
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  chrome.storage.session.set({ [STORAGE_KEYS.pendingPrompt]: { prompt, tabId: tab.id, at: Date.now() } }).catch(() => {});
});
