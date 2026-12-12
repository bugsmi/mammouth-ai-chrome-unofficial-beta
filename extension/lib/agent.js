import { MAX_STEPS } from './config.js';
import { decisionFor, parseToolArguments, describeAction, LOCAL_FILE_TOOLS } from './policy.js';
import { buildSystemPrompt } from './tools.js';

export async function runAgent({ client, model, messages, tools, executor, settings, activeTab, signal, onEvent = () => {}, requestApproval, maxSteps = MAX_STEPS }) {
  const history = messages;
  const system = buildSystemPrompt({ mode: settings.mode, activeTab });
  const requestHistory = () => [{ role: 'system', content: system }, ...history.filter(message => message.role !== 'system')];
  let toolsEnabled = true;
  for (let step = 0; step < maxSteps; step += 1) {
    if (signal.aborted) throw new DOMException('Arrêt demandé', 'AbortError');
    const answer = await client.chat({
      model,
      messages: requestHistory(),
      tools: toolsEnabled ? tools : [],
      signal,
      onDelta: delta => onEvent({ type: 'delta', delta })
    }).catch(async error => {
      if (error.toolsUnsupported && toolsEnabled) {
        toolsEnabled = false;
        onEvent({ type: 'notice', text: 'Ce modèle refuse les outils ; poursuite en mode conversation uniquement.' });
        return client.chat({ model, messages: requestHistory(), tools: [], signal, onDelta: delta => onEvent({ type: 'delta', delta }) });
      }
      throw error;
    });

    const assistant = { role: 'assistant', content: answer.content || null };
    if (answer.toolCalls?.length) assistant.tool_calls = answer.toolCalls;
    history.push(assistant);
    if (!answer.toolCalls?.length) {
      onEvent({ type: 'complete', content: answer.content || '' });
      return { messages: history, content: answer.content || '', steps: step + 1 };
    }

    for (const call of answer.toolCalls) {
      if (signal.aborted) throw new DOMException('Arrêt demandé', 'AbortError');
      const name = call.function?.name || '';
      const id = call.id || `call_${step}_${Math.random().toString(36).slice(2)}`;
      let result;
      try {
        const args = parseToolArguments(call.function?.arguments);
        const explicitTarget = LOCAL_FILE_TOOLS.has(name) ? null : (args.tab_id ? await chrome.tabs.get(Number(args.tab_id)).catch(() => null) : null);
        const targetUrl = LOCAL_FILE_TOOLS.has(name) ? '' : ((name === 'navigate' || name === 'open_tab') && args.url
          ? args.url
          : explicitTarget?.url || activeTab?.url || '');
        const decision = decisionFor(name, settings.mode, targetUrl, settings.allowedSites);
        if (decision.action === 'block') throw new Error(decision.reason);
        if (decision.action === 'ask' && !LOCAL_FILE_TOOLS.has(name)) {
          if (typeof requestApproval !== 'function') throw new Error('Accord utilisateur indisponible.');
          const approval = await requestApproval({ tool: name, args, description: describeAction(name, args), url: targetUrl, signal });
          if (!approval?.allowed) throw new Error('Action refusée par l’utilisateur.');
          if (approval.always && targetUrl) {
            const host = new URL(targetUrl).hostname;
            settings.allowedSites = [...new Set([...(settings.allowedSites || []), host])];
          }
        }
        let displayArgs = args;
        if (LOCAL_FILE_TOOLS.has(name)) {
          const preview = await executor.localFiles.preview(name, args);
          const approval = await requestApproval({ tool: name, args: { ...args, _preview: preview.text }, description: preview.text, url: '', signal, permanentAllowed: false });
          if (!approval?.allowed) throw new Error('Action locale refusée.');
          displayArgs = { ...args, _preview: preview.text };
        }
        onEvent({ type: 'tool_start', id, name, args: displayArgs, description: describeAction(name, args) });
        result = await executor.execute(name, args, { activeTab, signal });
        onEvent({ type: 'tool_end', id, name, result });
      } catch (error) {
        result = { error: error?.message || String(error) };
        onEvent({ type: 'tool_error', id, name, error: result.error });
      }
      const isLocalFileTool = LOCAL_FILE_TOOLS.has(name);
      const redactedResult = isLocalFileTool && name === 'read_local_file'
        ? { name: result?.name || '', note: 'Le contenu local n’est pas conservé dans l’historique.' }
        : isLocalFileTool && name === 'list_local_files'
          ? { note: 'La liste locale n’est pas conservée dans l’historique.' }
          : null;
      const historyResult = isLocalFileTool
        ? redactedResult
        : name === 'read_page' && settings.retainPageHistory !== true
          ? { title: result?.title || '', url: result?.url || '', note: 'Texte de page non conservé dans l’historique.' }
          : name === 'read_tabs' && settings.retainPageHistory !== true
            ? { note: 'Textes des onglets non conservés dans l’historique.' }
            : result;
      history.push({ role: 'tool', tool_call_id: id, content: JSON.stringify(historyResult).slice(0, 30000) });
    }
  }
  const warning = 'Limite de 20 étapes atteinte. Précisez la suite à effectuer.';
  history.push({ role: 'assistant', content: warning });
  onEvent({ type: 'complete', content: warning });
  return { messages: history, content: warning, steps: maxSteps };
}
