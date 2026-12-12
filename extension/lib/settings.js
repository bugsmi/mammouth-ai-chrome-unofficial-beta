import { API_BASE, DEFAULT_MODEL, STORAGE_KEYS, MAX_PAGE_CHARS } from './config.js';

export const DEFAULT_SETTINGS = {
  apiBase: API_BASE,
  apiKey: '',
  model: DEFAULT_MODEL,
  mode: 'ask',
  includePage: false,
  includeHistory: false,
  retainPageHistory: false,
  maxPageChars: MAX_PAGE_CHARS,
  allowedSites: []
};

export async function restrictStorageAccess(storage = chrome.storage.local) {
  if (typeof storage.setAccessLevel === 'function') {
    await storage.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  }
}

export async function loadSettings(storage = chrome.storage.local) {
  const saved = await storage.get(STORAGE_KEYS.settings);
  return { ...DEFAULT_SETTINGS, ...(saved[STORAGE_KEYS.settings] || {}) };
}

export async function saveSettings(patch, storage = chrome.storage.local) {
  const current = await loadSettings(storage);
  const next = { ...current, ...patch };
  if (!/^https:\/\/api\.mammouth\.ai\/v1\/?$/.test(next.apiBase)) {
    throw new Error('L’API doit rester sur https://api.mammouth.ai/v1.');
  }
  await storage.set({ [STORAGE_KEYS.settings]: next });
  return next;
}

export async function loadConversation(storage = chrome.storage.local) {
  const saved = await storage.get(STORAGE_KEYS.conversation);
  return saved[STORAGE_KEYS.conversation] || [];
}

export async function saveConversation(messages, storage = chrome.storage.local) {
  const conversation = messages.filter(message => message.role !== 'system').slice(-80);
  await storage.set({ [STORAGE_KEYS.conversation]: conversation });
}
