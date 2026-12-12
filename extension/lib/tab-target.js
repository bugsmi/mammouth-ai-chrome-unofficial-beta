import { isScriptableUrl } from './url.js';

export function chooseTargetTab(tabs = []) {
  const active = tabs.find(tab => tab.active) || null;
  if (active && isScriptableUrl(active.url || '')) return { tab: active, accessible: true };
  if (active) return { tab: active, accessible: false };
  const mostRecentPage = tabs
    .filter(tab => isScriptableUrl(tab.url || ''))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  return mostRecentPage ? { tab: mostRecentPage, accessible: true } : { tab: null, accessible: false };
}
