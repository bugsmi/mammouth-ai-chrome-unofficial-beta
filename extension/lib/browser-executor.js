import { BROWSER_TOOLS } from './tools.js';
import { normalizeWebUrl, isScriptableUrl } from './url.js';
import { LocalFiles, LOCAL_FILE_TOOLS } from './local-files.js';

const TOOL_NAMES = new Set(BROWSER_TOOLS.map(tool => tool.function.name));

export class BrowserExecutor {
  constructor({ chromeApi = chrome, pageAgentPath = 'content/page-agent.js', maxPageChars = 18000, onTabTouched = () => {} } = {}) {
    this.chrome = chromeApi;
    this.pageAgentPath = pageAgentPath;
    this.maxPageChars = maxPageChars;
    this.onTabTouched = onTabTouched;
    this.agentTabs = new Set();
    this.localFiles = new LocalFiles();
  }

  async tabs() {
    const tabs = await this.chrome.tabs.query({ currentWindow: true });
    return tabs.filter(tab => tab.id != null).map(tab => ({
      id: tab.id,
      title: tab.title || '(sans titre)',
      url: tab.url || '',
      active: Boolean(tab.active),
      status: tab.status || 'unknown'
    }));
  }

  async targetTab(tabId, fallback) {
    const id = Number.isInteger(Number(tabId)) ? Number(tabId) : fallback?.id;
    if (!Number.isInteger(id)) throw new Error('Aucun onglet cible.');
    const tab = await this.chrome.tabs.get(id);
    if (!tab.url || !isScriptableUrl(tab.url)) throw new Error('Chrome protège cette page ; son contenu n’est pas accessible à l’extension.');
    if (tab.discarded) throw new Error('Cet onglet est déchargé. Réactivez-le puis réessayez.');
    return tab;
  }

  async pageCall(tab, method, args = {}) {
    this.onTabTouched(tab.id);
    this.agentTabs.add(tab.id);
    await this.chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [this.pageAgentPath] });
    const results = await this.chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (methodName, methodArgs) => {
        if (!globalThis.__mammouthPageAgent) throw new Error('Agent de page non chargé.');
        return globalThis.__mammouthPageAgent.run(methodName, methodArgs);
      },
      args: [method, args]
    });
    return results?.[0]?.result;
  }

  async waitForLoad(tabId, timeout = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const tab = await this.chrome.tabs.get(tabId).catch(() => null);
      if (!tab) return null;
      if (tab.status === 'complete') return tab;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    return this.chrome.tabs.get(tabId).catch(() => null);
  }

  async execute(name, args = {}, { activeTab, signal } = {}) {
    if (signal?.aborted) throw new DOMException('Arrêt demandé', 'AbortError');
    if (!TOOL_NAMES.has(name)) throw new Error(`Outil navigateur inconnu : ${name}`);
    if (name === 'list_tabs') return this.tabs();
    if (LOCAL_FILE_TOOLS.has(name)) return this.localFiles.execute(name, args);
    if (name === 'open_tab') {
      const url = normalizeWebUrl(args.url);
      const tab = await this.chrome.tabs.create({ url, active: args.active !== false });
      if (tab.id) await this.waitForLoad(tab.id);
      return { id: tab.id, title: tab.title || '', url: tab.url || url };
    }
    if (name === 'switch_tab') {
      const tab = await this.chrome.tabs.get(Number(args.tab_id));
      await this.chrome.tabs.update(tab.id, { active: true });
      if (Number.isInteger(tab.windowId)) await this.chrome.windows.update(tab.windowId, { focused: true });
      return { id: tab.id, title: tab.title || '', url: tab.url || '' };
    }
    if (name === 'read_tabs') {
      const all = await this.tabs();
      const wanted = Array.isArray(args.tab_ids) && args.tab_ids.length ? new Set(args.tab_ids.map(Number)) : new Set(all.map(tab => tab.id));
      const chosen = all.filter(tab => wanted.has(tab.id));
      return Promise.all(chosen.map(async tabInfo => {
        try {
          const tab = await this.targetTab(tabInfo.id, activeTab);
          const page = await this.pageCall(tab, 'readPage', { maxChars: Math.max(1000, Math.min(10000, Number(args.max_chars_each) || 6000)), mode: 'text' });
          return { id: tab.id, title: page.title, url: page.url, text: page.text };
        } catch (error) { return { id: tabInfo.id, title: tabInfo.title, url: tabInfo.url, error: error.message }; }
      }));
    }
    if (name === 'wait') {
      const seconds = Math.max(0, Math.min(10, Number(args.seconds) || 1));
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, seconds * 1000);
        signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Arrêt demandé', 'AbortError')); }, { once: true });
      });
      return { waited_seconds: seconds };
    }
    const tab = await this.targetTab(args.tab_id, activeTab);
    if (name === 'navigate') {
      if (args.direction === 'back' || args.direction === 'forward') {
        const result = await this.pageCall(tab, 'navigateHistory', { direction: args.direction });
        await new Promise(resolve => setTimeout(resolve, 250));
        const loaded = await this.waitForLoad(tab.id);
        return { ...result, title: loaded?.title || '', url: loaded?.url || '' };
      }
      const url = normalizeWebUrl(args.url);
      const loaded = await this.chrome.tabs.update(tab.id, { url });
      await this.waitForLoad(tab.id);
      const updated = await this.chrome.tabs.get(loaded.id);
      return { title: updated.title || '', url: updated.url || url };
    }
    if (name === 'read_page') {
      const page = await this.pageCall(tab, 'readPage', { maxChars: Math.max(1000, Math.min(50000, Number(args.max_chars) || this.maxPageChars)), mode: args.mode || 'all' });
      return { ...page, text: page.text?.slice(0, this.maxPageChars) };
    }
    if (name === 'get_selection') return { title: tab.title || '', url: tab.url || '', selection: await this.pageCall(tab, 'getSelection') };
    if (name === 'find_elements') return this.pageCall(tab, 'findElements', { query: args.query || '', limit: Math.max(1, Math.min(50, Number(args.limit) || 20)) });
    if (name === 'click') {
      const result = await this.pageCall(tab, 'click', { ref: args.ref, query: args.query });
      if (result?.openedUrl) {
        const opened = await this.chrome.tabs.create({ url: normalizeWebUrl(result.openedUrl), active: true });
        await this.waitForLoad(opened.id);
        return { ...result, openedTabId: opened.id };
      }
      await new Promise(resolve => setTimeout(resolve, 400));
      const updated = await this.chrome.tabs.get(tab.id).catch(() => null);
      if (updated?.status === 'loading') await this.waitForLoad(tab.id);
      return { ...result, title: updated?.title || '', url: updated?.url || '' };
    }
    if (name === 'fill_form') {
      const result = await this.pageCall(tab, 'fillForm', { fields: args.fields, submit: Boolean(args.submit) });
      if (args.submit) {
        await new Promise(resolve => setTimeout(resolve, 400));
        const updated = await this.chrome.tabs.get(tab.id).catch(() => null);
        if (updated?.status === 'loading') await this.waitForLoad(tab.id);
      }
      return result;
    }
    if (name === 'press_key') return this.pageCall(tab, 'pressKey', { key: args.key, ref: args.ref });
    if (name === 'scroll') return this.pageCall(tab, 'scroll', { direction: args.direction, ref: args.ref });
    throw new Error(`Outil non géré : ${name}`);
  }

  async setIndicator(tabId, show) {
    const tab = await this.chrome.tabs.get(tabId).catch(() => null);
    if (!tab?.url || !isScriptableUrl(tab.url)) return;
    await this.pageCall(tab, 'indicator', { visible: show }).catch(() => {});
  }

  async clearIndicators() {
    await Promise.all([...this.agentTabs].map(tabId => this.setIndicator(tabId, false)));
    this.agentTabs.clear();
  }
}
