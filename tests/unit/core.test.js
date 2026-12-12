import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseSSE } from '../../extension/lib/sse.js';
import { MammouthClient, MammouthApiError } from '../../extension/lib/mammouth-client.js';
import { renderMarkdown } from '../../extension/lib/markdown.js';
import { decisionFor, parseToolArguments } from '../../extension/lib/policy.js';
import { normalizeWebUrl, isScriptableUrl } from '../../extension/lib/url.js';
import { BROWSER_TOOLS } from '../../extension/lib/tools.js';

const streamFrom = chunks => new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close(); } });

test('configuration et manifest utilisent uniquement le domaine Mammouth orthographié avec u', async () => {
  const files = ['../../extension/manifest.json', '../../extension/lib/config.js', '../../extension/lib/mammouth-client.js'];
  const sources = await Promise.all(files.map(file => readFile(new URL(file, import.meta.url), 'utf8')));
  const formerTypo = ['api', 'mammoth', 'ai'].join('.');
  assert.ok(sources.every(source => !source.includes(formerTypo)));
  assert.ok(sources.some(source => source.includes('api.mammouth.ai')));
  const manifest = JSON.parse(sources[0]);
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('<all_urls>'));
  assert.equal(manifest.content_security_policy.extension_pages.includes('https://api.mammouth.ai'), true);
});

test('parseSSE gère CRLF fragmenté, commentaires, multi-data et DONE', async () => {
  const events = [];
  for await (const item of parseSSE(streamFrom([':ping\r', '\ndata: one\r\ndata: two\r\n\r\nevent: done\ndata: fin\n\n']))) events.push(item);
  assert.deepEqual(events, [{ event: '', data: 'one\ntwo' }, { event: 'done', data: 'fin' }]);
});

test('client Mammouth accumule les deltas de texte et appels outils', async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"Bon"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"read_","arguments":"{\\\"tab_id\\\":"}}]}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"jour"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"page","arguments":"1}"}}]},"finish_reason":"tool_calls"}]}\n\n',
    'data: [DONE]\n\n'
  ];
  let request;
  const client = new MammouthClient({ apiKey: 'test-key', fetchImpl: async (url, options) => {
    request = { url, options };
    return new Response(streamFrom(chunks), { headers: { 'content-type': 'text/event-stream' } });
  } });
  const deltas = [];
  const result = await client.chat({ model: 'mammouth-recommended', messages: [{ role: 'user', content: 'salut' }], tools: BROWSER_TOOLS, onDelta: value => deltas.push(value) });
  assert.equal(request.url, 'https://api.mammouth.ai/v1/chat/completions');
  assert.equal(request.options.headers.Authorization, 'Bearer test-key');
  assert.equal(JSON.parse(request.options.body).tools.length, BROWSER_TOOLS.length);
  assert.equal(result.content, 'Bonjour');
  assert.equal(result.toolCalls[0].function.name, 'read_page');
  assert.equal(result.toolCalls[0].function.arguments, '{"tab_id":1}');
  assert.equal(deltas.join(''), 'Bonjour');
});

test('client mappe une clé invalide sans exposer de détails réseau', async () => {
  const client = new MammouthClient({ apiKey: 'bad', fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'invalid_api_key' } }), { status: 401, headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(client.listModels(), error => error instanceof MammouthApiError && error.status === 401 && error.message.includes('Clé API'));
});

test('markdown échappe HTML et refuse les liens javascript', () => {
  const html = renderMarkdown('# Bonjour\n\n<script>alert(1)</script> [lien](javascript:alert(1))\n\n[site](https://example.com)');
  assert.ok(html.includes('<h1>Bonjour</h1>'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('href="https://example.com/"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test('policy autorise la lecture, demande accord par défaut, suit mode et whitelist', () => {
  assert.equal(decisionFor('read_page', 'ask').action, 'allow');
  assert.equal(decisionFor('click', 'ask', 'https://example.com').action, 'ask');
  assert.equal(decisionFor('click', 'autonomous', 'https://example.com').action, 'allow');
  assert.equal(decisionFor('navigate', 'ask', 'https://example.com', ['example.com']).action, 'allow');
  assert.equal(decisionFor('unknown_tool', 'autonomous').action, 'block');
});

test('normalisation URL bloque les schémas actifs et pages non scriptables', () => {
  assert.equal(normalizeWebUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeWebUrl('http://localhost:3000/test'), 'http://localhost:3000/test');
  assert.throws(() => normalizeWebUrl('javascript:alert(1)'));
  assert.equal(isScriptableUrl('chrome://extensions'), false);
  assert.equal(isScriptableUrl('https://example.com'), true);
});

test('les outils browser déclarent bien les fonctions demandées', () => {
  const names = BROWSER_TOOLS.map(tool => tool.function.name);
  for (const expected of ['list_tabs', 'read_page', 'read_tabs', 'get_selection', 'click', 'fill_form', 'navigate']) assert.ok(names.includes(expected));
  assert.equal(new Set(names).size, names.length);
});


test('parseToolArguments refuse tableaux et JSON malformé', async () => {
  const { parseToolArguments: parse } = await import('../../extension/lib/policy.js');
  assert.deepEqual(parse('{"ok":true}'), { ok: true });
  assert.throws(() => parse('[]'));
  assert.throws(() => parse('{'));
});
