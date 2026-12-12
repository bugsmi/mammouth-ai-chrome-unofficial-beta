(() => {
  if (globalThis.__mammouthPageAgent) return;

  const refs = new Map();
  const reverseRefs = new WeakMap();
  let refCounter = 0;
  let overlayHost = null;
  let selectionTimer = 0;

  const hidden = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'PATH']);
  const sensitiveAutocomplete = /password|one-time-code|cc-|credit-card/i;

  function visible(element) {
    if (!(element instanceof Element) || !element.isConnected || hidden.has(element.tagName)) return false;
    if (element.closest('[aria-hidden="true"], [hidden]')) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function sensitive(element) {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) return false;
    const type = (element.getAttribute('type') || '').toLowerCase();
    const meta = `${type} ${element.autocomplete || ''} ${element.name || ''} ${element.id || ''} ${element.getAttribute('aria-label') || ''}`;
    return type === 'password' || sensitiveAutocomplete.test(meta);
  }

  function refFor(element) {
    let ref = reverseRefs.get(element);
    if (!ref) {
      ref = `e${++refCounter}`;
      reverseRefs.set(element, ref);
      refs.set(ref, new WeakRef(element));
    }
    return ref;
  }

  function resolve(ref) {
    const element = refs.get(String(ref || ''))?.deref();
    if (!element?.isConnected) throw new Error(`Référence ${ref} inconnue ou périmée. Relisez les éléments interactifs.`);
    return element;
  }

  function role(element) {
    const explicit = element.getAttribute('role');
    if (explicit) return explicit.split(/\s+/)[0];
    const tag = element.tagName.toLowerCase();
    if (tag === 'a' && element.hasAttribute('href')) return 'link';
    if (tag === 'button' || (tag === 'input' && /^(button|submit|reset)$/i.test(element.type))) return 'button';
    if (tag === 'textarea' || tag === 'input') return element.type === 'checkbox' ? 'checkbox' : element.type === 'radio' ? 'radio' : 'textbox';
    if (tag === 'select') return 'combobox';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    return tag;
  }

  function accessibleName(element) {
    const aria = element.getAttribute('aria-label');
    if (aria) return aria.trim();
    const labelled = element.getAttribute('aria-labelledby');
    if (labelled) {
      const text = labelled.split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' ').trim();
      if (text) return text;
    }
    if (element.labels?.length) {
      const text = [...element.labels].map(label => label.innerText).join(' ').trim();
      if (text) return text;
    }
    const fallback = element.getAttribute('placeholder') || element.getAttribute('title') || element.getAttribute('alt') || element.innerText || '';
    const buttonValue = element instanceof HTMLInputElement && /^(button|submit|reset)$/i.test(element.type) ? element.value : '';
    return (fallback || buttonValue).trim().replace(/\s+/g, ' ').slice(0, 180);
  }

  function isInteractive(element) {
    const tag = element.tagName.toLowerCase();
    return ['a', 'button', 'input', 'select', 'textarea', 'summary'].includes(tag) ||
      element.isContentEditable || element.tabIndex >= 0 ||
      /^(button|link|checkbox|radio|switch|menuitem|tab|option|combobox|textbox)$/i.test(element.getAttribute('role') || '');
  }

  function allElements(root = document) {
    const output = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.currentNode;
    while (node) {
      output.push(node);
      if (node.shadowRoot) output.push(...allElements(node.shadowRoot));
      node = walker.nextNode();
      if (output.length > 4000) break;
    }
    return output;
  }

  function elementRecord(element) {
    const record = { ref: refFor(element), role: role(element), name: accessibleName(element), tag: element.tagName.toLowerCase() };
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
      record.type = element instanceof HTMLInputElement ? element.type : element.tagName.toLowerCase();
      record.value = sensitive(element) ? '[masqué]' : String(element.value || '').slice(0, 120);
      record.disabled = element.disabled;
      record.required = element.required;
      if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) record.checked = element.checked;
      if (element instanceof HTMLSelectElement) record.options = [...element.options].slice(0, 12).map(option => ({ text: option.text.trim(), value: option.value }));
    }
    if (element instanceof HTMLAnchorElement) record.href = element.href;
    return record;
  }

  function readElements({ query = '', limit = 150 } = {}) {
    const candidates = allElements().filter(element => visible(element) && isInteractive(element));
    const records = candidates.map(elementRecord);
    if (query.trim()) {
      const needle = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
      return records.map(record => {
        const haystack = `${record.role} ${record.name} ${record.tag} ${record.href || ''} ${record.type || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const score = needle.reduce((value, word) => value + (haystack.includes(word) ? (record.name.toLowerCase().includes(word) ? 3 : 1) : 0), 0);
        return { record, score };
      }).filter(item => item.score).sort((a, b) => b.score - a.score).slice(0, Math.min(50, limit)).map(item => item.record);
    }
    return records.slice(0, Math.min(300, limit));
  }

  function readPage({ maxChars = 18000, mode = 'all' } = {}) {
    const cap = Math.max(1000, Math.min(50000, Number(maxChars) || 18000));
    const root = document.querySelector('main, [role="main"], article') || document.body;
    const text = (root?.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, cap);
    const title = document.title || '';
    const url = location.href;
    const selection = getSelectionText();
    const result = { title, url, text, selection, truncated: (root?.innerText || '').length > cap };
    if (mode !== 'text') result.elements = readElements({ limit: 180 });
    return result;
  }

  function getSelectionText() {
    let text = String(window.getSelection?.() || '').trim();
    if (!text) {
      const active = document.activeElement;
      if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && typeof active.selectionStart === 'number') {
        text = active.value.slice(active.selectionStart, active.selectionEnd).trim();
      }
    }
    return text.slice(0, 10000);
  }

  function flash(element) {
    const old = element.getAttribute('data-mammouth-outline');
    element.setAttribute('data-mammouth-outline', 'true');
    const previous = element.style.outline;
    element.style.setProperty('outline', '3px solid #e6a13a', 'important');
    element.style.setProperty('outline-offset', '3px', 'important');
    setTimeout(() => {
      element.style.outline = previous;
      if (old === null) element.removeAttribute('data-mammouth-outline');
    }, 1000);
  }

  function findTarget({ ref, query }) {
    if (ref) return resolve(ref);
    const records = readElements({ query, limit: 1 });
    if (!records.length) throw new Error(`Aucun élément interactif trouvé pour « ${query || ''} ».`);
    return resolve(records[0].ref);
  }

  function click({ ref, query }) {
    const element = findTarget({ ref, query });
    if (element.matches(':disabled, [aria-disabled="true"]')) throw new Error('Cet élément est désactivé.');
    element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
    flash(element);
    const description = `${role(element)} « ${accessibleName(element) || element.tagName.toLowerCase()} »`;
    if (element instanceof HTMLAnchorElement && element.target === '_blank' && element.href) {
      return { ok: true, description, openedUrl: element.href, note: 'Lien à ouvrir dans un onglet séparé.' };
    }
    element.click();
    return { ok: true, description, url: location.href };
  }

  function fillForm({ fields, submit = false }) {
    if (!Array.isArray(fields) || fields.length === 0) throw new Error('Aucun champ à remplir.');
    const results = [];
    for (const item of fields) {
      const element = resolve(item.ref);
      if (sensitive(element)) throw new Error(`Le champ sensible « ${accessibleName(element) || item.ref} » ne peut pas être rempli par l’agent.`);
      if (element.matches(':disabled, [readonly]')) throw new Error(`Le champ « ${item.ref} » est désactivé ou en lecture seule.`);
      const value = item.value;
      if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) {
        const desired = Boolean(value);
        if (element.checked !== desired) element.click();
      } else if (element instanceof HTMLSelectElement) {
        const wanted = String(value);
        const option = [...element.options].find(candidate => candidate.value === wanted) || [...element.options].find(candidate => candidate.text.trim() === wanted);
        if (!option) throw new Error(`Option « ${wanted} » introuvable pour ${item.ref}.`);
        element.value = option.value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (element.isContentEditable) {
        element.focus();
        element.textContent = String(value);
        element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: String(value) }));
      } else if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set;
        if (setter) setter.call(element, String(value));
        else element.value = String(value);
        element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: String(value) }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        throw new Error(`L’élément ${item.ref} n’est pas un champ pris en charge.`);
      }
      flash(element);
      results.push({ ref: item.ref, name: accessibleName(element), value: '[saisi]' });
    }
    if (submit) {
      const form = resolve(fields[0].ref).form;
      if (!form) throw new Error('Aucun formulaire associé au premier champ.');
      form.requestSubmit();
    }
    return { ok: true, filled: results, submitted: Boolean(submit) };
  }

  function pressKey({ key, ref }) {
    if (!key || String(key).length > 30) throw new Error('Touche invalide.');
    const element = ref ? resolve(ref) : document.activeElement || document.body;
    element.focus?.();
    const options = { key: String(key), bubbles: true, cancelable: true };
    element.dispatchEvent(new KeyboardEvent('keydown', options));
    element.dispatchEvent(new KeyboardEvent('keyup', options));
    if (key === 'Enter') {
      if (element instanceof HTMLButtonElement || element instanceof HTMLAnchorElement) element.click();
      else if (element.form) element.form.requestSubmit();
    } else if (key === 'Tab') {
      const focusable = [...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(visible);
      const index = focusable.indexOf(element);
      focusable[(index + 1) % Math.max(focusable.length, 1)]?.focus();
    }
    return { ok: true, key, target: accessibleName(element) };
  }

  function scroll({ direction = 'down', ref }) {
    if (ref) {
      const element = resolve(ref);
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { ok: true, target: accessibleName(element) };
    }
    const map = { up: { top: -window.innerHeight * 0.75 }, down: { top: window.innerHeight * 0.75 }, top: { top: 0 }, bottom: { top: document.body.scrollHeight } };
    const options = map[direction];
    if (!options) throw new Error('Direction de défilement invalide.');
    window.scrollBy({ ...options, behavior: 'smooth' });
    return { ok: true, direction };
  }

  function navigateHistory({ direction }) {
    if (!['back', 'forward'].includes(direction)) throw new Error('Direction d’historique invalide.');
    if (direction === 'back') history.back(); else history.forward();
    return { ok: true, direction };
  }

  function indicator({ visible: show = true, label = 'Mammouth agit sur cette page' } = {}) {
    if (!show) {
      overlayHost?.remove();
      overlayHost = null;
      return { ok: true, visible: false };
    }
    if (overlayHost?.isConnected) return { ok: true, visible: true };
    overlayHost = document.createElement('div');
    overlayHost.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
    const shadow = overlayHost.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = ':host{all:initial}.frame{position:fixed;inset:0;box-shadow:inset 0 0 0 3px #d79536, inset 0 0 28px #d7953644;pointer-events:none}.pill{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);display:flex;gap:12px;align-items:center;background:#25211c;color:#fff;padding:9px 14px;border-radius:999px;font:13px system-ui,sans-serif;box-shadow:0 4px 20px #0005;pointer-events:auto}.stop{border:0;background:#e3a349;color:#1f1b16;padding:5px 10px;border-radius:999px;font:600 12px system-ui,sans-serif;cursor:pointer}';
    const frame = document.createElement('div'); frame.className = 'frame';
    const pill = document.createElement('div'); pill.className = 'pill';
    const text = document.createElement('span'); text.textContent = label;
    const stop = document.createElement('button'); stop.className = 'stop'; stop.textContent = 'Arrêter';
    stop.addEventListener('click', () => { try { chrome.runtime.sendMessage({ type: 'MAMMOUTH_STOP' }); } catch {} });
    pill.append(text, stop);
    shadow.append(style, frame, pill);
    (document.documentElement || document.body).append(overlayHost);
    return { ok: true, visible: true };
  }

  function selectionWatch() {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      const text = getSelectionText();
      if (text) {
        try { chrome.runtime.sendMessage({ type: 'MAMMOUTH_SELECTION', text, url: location.href, title: document.title }); } catch {}
      }
    }, 250);
  }
  document.addEventListener('selectionchange', selectionWatch, { passive: true });

  const methods = { readPage, readElements, getSelection: getSelectionText, findElements: options => readElements(options), click, fillForm, pressKey, scroll, navigateHistory, indicator };
  globalThis.__mammouthPageAgent = {
    version: 1,
    async run(method, args = {}) {
      if (!Object.prototype.hasOwnProperty.call(methods, method)) throw new Error(`Action inconnue : ${method}`);
      return methods[method](args);
    }
  };
})();
