import { API_BASE, PUBLIC_MODELS_URL } from './config.js';
import { parseSSE } from './sse.js';

export class MammouthApiError extends Error {
  constructor(message, status = 0, code = '') {
    super(message);
    this.name = 'MammouthApiError';
    this.status = status;
    this.code = code;
  }
}

function responseMessage(body, status) {
  const error = body?.error;
  const code = error?.code || error?.type || '';
  const detail = error?.message || body?.detail || `HTTP ${status}`;
  if (status === 401) return { code, message: 'Clé API Mammouth absente ou invalide. Vérifiez-la dans les options.' };
  if (status === 402) return { code, message: 'Crédits API insuffisants. Vérifiez votre compte Mammouth.' };
  if (status === 429) return { code, message: 'Limite d’utilisation atteinte. Réessayez plus tard ou vérifiez votre budget API.' };
  if (status >= 500) return { code, message: `Le service Mammouth est momentanément indisponible (${status}).` };
  return { code, message: `Erreur API Mammouth (${status}) : ${detail}` };
}

export class MammouthClient {
  constructor({ apiKey, apiBase = API_BASE, fetchImpl } = {}) {
    this.apiKey = apiKey;
    this.apiBase = apiBase.replace(/\/$/, '');
    this.fetch = fetchImpl || ((...args) => globalThis.fetch(...args));
  }

  headers() {
    if (!this.apiKey?.trim()) throw new MammouthApiError('Ajoutez votre clé API Mammouth dans les options.');
    return { Authorization: `Bearer ${this.apiKey.trim()}`, 'Content-Type': 'application/json' };
  }

  async requestJson(url, options) {
    const response = await this.fetch(url, options);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const issue = responseMessage(body, response.status);
      throw new MammouthApiError(issue.message, response.status, issue.code);
    }
    return body;
  }

  async listModels({ signal } = {}) {
    let models;
    if (this.apiKey?.trim()) {
      const body = await this.requestJson(`${this.apiBase}/models`, { headers: this.headers(), signal });
      models = body.data;
    }
    if (!models) {
      const body = await this.requestJson(PUBLIC_MODELS_URL, { signal });
      models = body.data;
    }
    if (!Array.isArray(models)) throw new MammouthApiError('Réponse inattendue lors du chargement des modèles.');
    return models
      .filter(model => typeof model?.id === 'string' && !/embedding|image/i.test(model.id))
      .map(model => ({ id: model.id, label: model.name || model.id }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async chat({ model, messages, tools = [], signal, onDelta = () => {}, onUsage = () => {} }) {
    const payload = { model, messages, stream: true };
    if (tools.length) payload.tools = tools;
    const response = await this.fetch(`${this.apiBase}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const issue = responseMessage(body, response.status);
      const error = new MammouthApiError(issue.message, response.status, issue.code);
      if (response.status === 400 && /tool|function/i.test(JSON.stringify(body))) error.toolsUnsupported = true;
      throw error;
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      const body = await response.json();
      const message = body.choices?.[0]?.message;
      if (!message) throw new MammouthApiError('Réponse Mammouth vide ou invalide.');
      if (message.content) onDelta(message.content);
      if (body.usage) onUsage(body.usage);
      return {
        content: typeof message.content === 'string' ? message.content : '',
        toolCalls: (message.tool_calls || []).map((call, index) => ({
          id: call.id || `call_${index}`,
          type: 'function',
          function: { name: call.function?.name || '', arguments: call.function?.arguments || '{}' }
        })),
        finishReason: body.choices?.[0]?.finish_reason || 'stop',
        usage: body.usage || null
      };
    }

    let content = '';
    let usage = null;
    let finishReason = null;
    const calls = new Map();
    for await (const event of parseSSE(response.body)) {
      if (event.data === '[DONE]') break;
      let chunk;
      try { chunk = JSON.parse(event.data); } catch { continue; }
      if (chunk.usage) { usage = chunk.usage; onUsage(usage); }
      for (const choice of chunk.choices || []) {
        const delta = choice.delta || {};
        if (typeof delta.content === 'string') {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const tool of delta.tool_calls || []) {
          const index = Number.isInteger(tool.index) ? tool.index : calls.size;
          const current = calls.get(index) || { id: '', type: 'function', function: { name: '', arguments: '' } };
          if (tool.id) current.id = tool.id;
          const fn = tool.function || {};
          if (fn.name) current.function.name += fn.name;
          if (fn.arguments) current.function.arguments += fn.arguments;
          calls.set(index, current);
        }
        if (choice.finish_reason) finishReason = choice.finish_reason;
      }
    }
    const toolCalls = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, call], index) => ({
      ...call,
      id: call.id || `call_${index}`,
      function: { ...call.function, arguments: call.function.arguments || '{}' }
    }));
    return { content, toolCalls, finishReason: finishReason || 'stop', usage };
  }
}
