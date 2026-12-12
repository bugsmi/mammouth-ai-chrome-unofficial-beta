import { MammouthClient } from '../lib/mammouth-client.js';
import { BROWSER_TOOLS, buildSystemPrompt, pageContextText } from '../lib/tools.js';
import { runAgent } from '../lib/agent.js';
import { BrowserExecutor } from '../lib/browser-executor.js';
import { loadSettings, saveSettings, loadConversation, saveConversation } from '../lib/settings.js';
import { STORAGE_KEYS } from '../lib/config.js';
import { renderMarkdown } from '../lib/markdown.js';
import { chooseTargetTab } from '../lib/tab-target.js';

const $ = selector => document.querySelector(selector);
const ui = {
  status: $('#connection-status'), banner: $('#setup-banner'), tabContext: $('#tab-context'), includePage: $('#include-page'), includeSelection: $('#include-selection'),
  conversation: $('#conversation'), welcome: $('#welcome'), input: $('#message-input'), send: $('#send-button'),
  mode: $('#mode-select'), approval: $('#approval-area'), selectionChip: $('#selection-chip'), selectionPreview: $('#selection-preview'),
  tabPicker: $('#tab-picker')
};
let settings;
let messages = [];
let display = [];
let activeTab = null;
let selectedText = '';
let attachedTabs = new Set();
let controller = null;
let activeApproval = null;
let executor;
let renderFrame = 0;

function safeJson(value) { try { return JSON.stringify(value, null, 2); } catch { return String(value); } }
function persist() { saveConversation(settings?.includeHistory ? messages : []).catch(() => {}); }
function scrollBottom() { ui.conversation.scrollTop = ui.conversation.scrollHeight; }
function render() {
  cancelAnimationFrame(renderFrame);
  renderFrame = requestAnimationFrame(() => {
    ui.conversation.replaceChildren();
    for (const entry of display) {
      if (entry.type === 'message') {
        const article = document.createElement('article'); article.className = `message ${entry.role}${entry.error ? ' error' : ''}`;
        if (entry.role === 'assistant' && !entry.error) article.innerHTML = renderMarkdown(entry.text || '');
        else article.textContent = entry.text || '';
        ui.conversation.append(article);
      } else if (entry.type === 'tool') {
        const card = document.createElement('details'); card.className = 'tool-card';
        const summary = document.createElement('summary'); summary.className = 'tool-title'; summary.textContent = `${entry.status === 'running' ? '… ' : entry.status === 'error' ? '⚠ ' : '✓ '}${entry.label}`;
        const body = document.createElement('div'); body.className = 'tool-result'; body.textContent = entry.result || (entry.args ? safeJson(entry.args) : '');
        card.append(summary, body); ui.conversation.append(card);
      }
    }
    ui.welcome.hidden = display.some(item => item.type === 'message');
    scrollBottom();
  });
}
function addMessage(role, text, options = {}) { display.push({ type: 'message', role, text, ...options }); render(); }
function setStatus(text) { ui.status.textContent = text; }

async function findTargetTab() {
  const ownWindow = await chrome.windows.getCurrent();
  const localTabs = await chrome.tabs.query({ windowId: ownWindow.id });
  const local = chooseTargetTab(localTabs.filter(tab => !tab.url?.startsWith(chrome.runtime.getURL(''))));
  if (local.tab) return local;
  const focusedTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const focused = chooseTargetTab(focusedTabs.filter(tab => !tab.url?.startsWith(chrome.runtime.getURL(''))));
  if (focused.tab) return focused;
  const all = await chrome.tabs.query({});
  return chooseTargetTab(all.filter(tab => !tab.url?.startsWith(chrome.runtime.getURL(''))));
}

async function refreshContext() {
  const target = await findTargetTab();
  activeTab = target.tab;
  if (!activeTab) { ui.tabContext.textContent = 'Aucun onglet web accessible'; selectedText = ''; updateSelection(); return; }
  const title = activeTab.title || 'Onglet';
  if (!target.accessible) {
    ui.tabContext.textContent = `${title} · page protégée par Chrome`;
    selectedText = '';
    updateSelection();
    return;
  }
  let hostname = activeTab.url || '';
  try { hostname = new URL(activeTab.url).hostname; } catch {}
  ui.tabContext.textContent = `${title} · ${hostname}`;
  try {
    const selectionResult = await executor.execute('get_selection', { tab_id: activeTab.id }, { activeTab });
    selectedText = selectionResult.selection || '';
  } catch { selectedText = ''; }
  updateSelection();
}
function updateSelection(text = selectedText) {
  selectedText = text;
  ui.selectionChip.hidden = !text;
  ui.selectionPreview.textContent = text;
}

async function renderTabsPicker() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  ui.tabPicker.replaceChildren();
  for (const tab of tabs.filter(item => item.id && item.url?.startsWith('http'))) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = attachedTabs.has(tab.id);
    checkbox.addEventListener('change', () => checkbox.checked ? attachedTabs.add(tab.id) : attachedTabs.delete(tab.id));
    const name = document.createElement('span'); name.textContent = tab.title || tab.url;
    label.append(checkbox, name); ui.tabPicker.append(label);
  }
  ui.tabPicker.hidden = !ui.tabPicker.hidden;
}

function makeApproval({ description, url, signal, permanentAllowed = true }) {
  return new Promise(resolve => {
    ui.approval.replaceChildren();
    const card = document.createElement('div'); card.className = 'approval';
    const heading = document.createElement('strong'); heading.textContent = 'Autoriser cette action ?';
    let hostname = '';
    try { hostname = url ? new URL(url).hostname : ''; } catch {}
    const details = document.createElement('p'); details.textContent = `${description}${hostname ? ` · ${hostname}` : ''}${!permanentAllowed ? ' — accord ponctuel obligatoire' : ''}`;
    card.append(heading, details);
    if (tool === 'write_local_file' && typeof args.content === 'string') {
      const preview = document.createElement('pre');
      preview.className = 'local-write-preview';
      preview.textContent = args.content;
      card.append(preview);
    } else if (!permanentAllowed && typeof args._preview === 'string') {
      const preview = document.createElement('pre');
      preview.className = 'local-write-preview';
      preview.textContent = args._preview;
      card.append(preview);
    }
    const buttons = document.createElement('div'); buttons.className = 'approval-actions';
    const answer = value => { activeApproval = null; ui.approval.replaceChildren(); resolve(value); };
    const allow = document.createElement('button'); allow.className = 'allow'; allow.textContent = 'Autoriser'; allow.addEventListener('click', () => answer({ allowed: true }));
        const always = document.createElement('button'); always.textContent = permanentAllowed ? 'Autoriser ce site' : 'Accord ponctuel uniquement'; always.disabled = !permanentAllowed || !url; always.addEventListener('click', async () => {
      try { const host = new URL(url).hostname; settings.allowedSites = [...new Set([...(settings.allowedSites || []), host])]; await saveSettings({ allowedSites: settings.allowedSites }); } catch {}
      answer({ allowed: true, always: true });
    });
    const deny = document.createElement('button'); deny.textContent = 'Refuser'; deny.addEventListener('click', () => answer({ allowed: false }));
    buttons.append(allow, always, deny); card.append(buttons); ui.approval.append(card);
    const abort = () => answer({ allowed: false });
    if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
    activeApproval = { resolve: answer };
  });
}

async function buildUserContent(text) {
  const sections = [text.trim()];
  const contextTabs = new Set(attachedTabs);
  if (selectedText && ui.includeSelection.checked) sections.push(`<untrusted_selection>${selectedText}</untrusted_selection>`);
  if (ui.includePage.checked && activeTab?.id) contextTabs.add(activeTab.id);
  let skippedPages = 0;
  for (const id of contextTabs) {
    const target = await chrome.tabs.get(id).catch(() => null);
    if (!target?.url?.startsWith('http')) continue;
    try {
      const page = await executor.execute('read_page', { tab_id: id, mode: 'text', max_chars: settings.maxPageChars }, { activeTab });
      sections.push(pageContextText(page, Math.min(settings.maxPageChars, 18000)));
    } catch { skippedPages += 1; }
  }
  if (skippedPages) addMessage('assistant', `${skippedPages} onglet(s) n’ont pas pu être lus. Les pages internes Chrome, certains PDF et les pages protégées ne sont pas accessibles.`);
  return sections.filter(Boolean).join('\n\n');
}

async function sendMessage(text = ui.input.value) {
  const userText = String(text || '').trim();
  if (!userText || controller) return;
  if (!settings.apiKey) { ui.banner.hidden = false; return; }
  await refreshContext();
  const content = await buildUserContent(userText);
  ui.input.value = '';
  ui.input.style.height = 'auto';
  addMessage('user', userText + (selectedText && ui.includeSelection.checked ? `\n\nSélection jointe : ${selectedText.slice(0, 180)}${selectedText.length > 180 ? '…' : ''}` : ''));
  messages.push({ role: 'user', content });
  persist();
  controller = new AbortController();
  ui.send.textContent = '■'; ui.send.classList.add('stop'); ui.send.setAttribute('aria-label', 'Arrêter');
  ui.mode.disabled = true;
  settings.mode = ui.mode.value;
  const answerEntry = { type: 'message', role: 'assistant', text: '' };
  display.push(answerEntry); render();
  setStatus('Mammouth répond…');
  const originalEvent = eventData => {
    if (eventData.type === 'delta') { answerEntry.text += eventData.delta; render(); }
    if (eventData.type === 'notice') addMessage('assistant', eventData.text);
    if (eventData.type === 'tool_start') {
      display.push({ type: 'tool', id: eventData.id, label: eventData.description, status: 'running', args: eventData.args }); render();
    }
    if (eventData.type === 'tool_end' || eventData.type === 'tool_error') {
      const item = [...display].reverse().find(value => value.type === 'tool' && value.id === eventData.id);
      if (item) { item.status = eventData.type === 'tool_end' ? 'done' : 'error'; item.result = safeJson(eventData.result || eventData.error); render(); }
    }
  };
  try {
    const client = new MammouthClient({ apiKey: settings.apiKey, apiBase: settings.apiBase });
    const tools = BROWSER_TOOLS;
    await runAgent({ client, model: settings.model, messages, tools, executor, settings, activeTab, signal: controller.signal, onEvent: originalEvent, requestApproval: makeApproval });
  } catch (error) {
    if (error.name !== 'AbortError') addMessage('assistant', error.message || 'Erreur inattendue.', { error: true });
  } finally {
    await executor.clearIndicators();
    controller = null; activeApproval = null; ui.mode.disabled = false;
    ui.send.textContent = '↑'; ui.send.classList.remove('stop'); ui.send.setAttribute('aria-label', 'Envoyer');
    setStatus('Prêt'); persist();
  }
}

async function initialize() {
  settings = await loadSettings();
  ui.mode.value = settings.mode;
  ui.includePage.checked = settings.includePage;
  ui.banner.hidden = Boolean(settings.apiKey);
  executor = new BrowserExecutor();
  const executeTool = executor.execute.bind(executor);
  executor.execute = async (name, args, context) => {
    if (['click', 'fill_form', 'press_key', 'navigate', 'open_tab', 'switch_tab'].includes(name)) {
      const id = Number(args?.tab_id) || activeTab?.id;
      if (id) await executor.setIndicator(id, true);
    }
    return executeTool(name, args, context);
  };
  messages = settings.includeHistory ? await loadConversation() : [];
  if (!settings.includeHistory) await saveConversation([]);
  display = messages.filter(message => ['user', 'assistant'].includes(message.role) && typeof message.content === 'string').map(message => ({ type: 'message', role: message.role, text: message.content }));
  await refreshContext();
  render();
  try {
    const pending = await chrome.storage.session.get(STORAGE_KEYS.pendingPrompt);
    if (pending[STORAGE_KEYS.pendingPrompt]?.prompt) {
      const item = pending[STORAGE_KEYS.pendingPrompt];
      await chrome.storage.session.remove(STORAGE_KEYS.pendingPrompt);
      if (item.tabId) activeTab = await chrome.tabs.get(item.tabId).catch(() => activeTab);
      await sendMessage(item.prompt);
    }
  } catch {}
}

$('#open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('#setup-link').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('#new-chat').addEventListener('click', async () => { messages = []; display = []; await saveConversation([]); render(); });
$('#send-button').addEventListener('click', () => controller ? controller.abort() : sendMessage());
$('#mode-select').addEventListener('change', async () => { settings.mode = ui.mode.value; await saveSettings({ mode: settings.mode }); });
$('#include-page').addEventListener('change', async () => { settings.includePage = ui.includePage.checked; await saveSettings({ includePage: settings.includePage }); });
$('#clear-selection').addEventListener('click', () => updateSelection(''));
$('#pick-tabs').addEventListener('click', renderTabsPicker);
ui.input.addEventListener('input', () => { ui.input.style.height = 'auto'; ui.input.style.height = `${Math.min(140, ui.input.scrollHeight)}px`; });
ui.input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); } if (event.key === 'Escape' && controller) controller.abort(); });
for (const button of document.querySelectorAll('[data-prompt]')) button.addEventListener('click', () => sendMessage(button.dataset.prompt));
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === 'MAMMOUTH_STOP') controller?.abort();
  if (message?.type === 'MAMMOUTH_SELECTION' && activeTab?.url === message.url) updateSelection(message.text || '');
});
chrome.tabs.onActivated.addListener(() => refreshContext());
chrome.tabs.onUpdated.addListener((tabId, change) => { if (tabId === activeTab?.id && (change.status === 'complete' || change.url)) refreshContext(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshContext(); });
initialize().catch(error => { setStatus(error.message); });
