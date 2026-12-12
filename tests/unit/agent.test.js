import test from 'node:test';
import assert from 'node:assert/strict';
import { runAgent } from '../../extension/lib/agent.js';
import { BROWSER_TOOLS } from '../../extension/lib/tools.js';

test('agent injecte son prompt système, exécute les outils et termine le tour', async () => {
  const calls = [];
  const client = { async chat(options) {
    calls.push(options);
    if (calls.length === 1) return { content: '', toolCalls: [{ id: 'c1', function: { name: 'list_tabs', arguments: '{}' } }] };
    return { content: 'Voici les onglets.', toolCalls: [] };
  } };
  const events = [];
  const result = await runAgent({
    client,
    model: 'mammouth-recommended',
    messages: [{ role: 'user', content: 'Quels onglets sont ouverts ?' }],
    tools: BROWSER_TOOLS,
    executor: { async execute(name) { assert.equal(name, 'list_tabs'); return [{ id: 4, title: 'Accueil' }]; } },
    settings: { mode: 'ask', allowedSites: [] },
    activeTab: { id: 4, title: 'Accueil', url: 'https://example.com' },
    signal: new AbortController().signal,
    onEvent: event => events.push(event)
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].messages[0].role, 'system');
  assert.match(calls[0].messages[0].content, /non fiable/);
  assert.equal(calls[1].messages.at(-1).role, 'tool');
  assert.equal(result.content, 'Voici les onglets.');
  assert.ok(events.some(event => event.type === 'tool_end'));
});

test('agent suspend une action jusqu’au consentement et transmet un refus comme résultat outil', async () => {
  let call = 0;
  const client = { async chat() {
    call += 1;
    if (call === 1) return { content: null, toolCalls: [{ id: 'c2', function: { name: 'click', arguments: '{"ref":"e1"}' } }] };
    return { content: 'Je n’ai pas cliqué.', toolCalls: [] };
  } };
  const result = await runAgent({
    client, model: 'mammouth-recommended', messages: [{ role: 'user', content: 'Clique.' }], tools: BROWSER_TOOLS,
    executor: { async execute() { throw new Error('ne doit pas être appelé'); } },
    settings: { mode: 'ask', allowedSites: [] }, activeTab: { id: 1, url: 'https://example.com' },
    signal: new AbortController().signal,
    requestApproval: async request => { assert.equal(request.tool, 'click'); return { allowed: false }; }
  });
  const toolMessage = result.messages.find(message => message.role === 'tool');
  assert.match(toolMessage.content, /refusée/);
});
