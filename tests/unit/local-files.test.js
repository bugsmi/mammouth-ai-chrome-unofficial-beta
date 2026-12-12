import test from 'node:test';
import assert from 'node:assert/strict';
import { safeRelativePath, LOCAL_FILE_TOOLS, FILE_TOOLS } from '../../extension/lib/local-files.js';
import { decisionFor, describeAction } from '../../extension/lib/policy.js';
import { runAgent } from '../../extension/lib/agent.js';

test('chemins locaux sont confinés au dossier autorisé', () => {
  assert.deepEqual(safeRelativePath('notes/ideas.txt'), ['notes', 'ideas.txt']);
  for (const path of ['../secret.txt', '/etc/passwd', 'C:\\Users\\sample\\secret', 'notes/../secret.txt', 'notes/secret?.txt', 'notes/secret|pipe.txt']) assert.throws(() => safeRelativePath(path));
});

test('outils locaux sont distincts et les actions sont présentées clairement', () => {
  assert.deepEqual([...LOCAL_FILE_TOOLS].sort(), ['list_local_files', 'read_local_file', 'write_local_file']);
  assert.deepEqual(FILE_TOOLS.map(tool => tool.function.name).sort(), [...LOCAL_FILE_TOOLS].sort());
  assert.match(describeAction('read_local_file', { folder: 'Docs', path: 'notes.txt' }), /transmettre son contenu à Mammouth/);
  assert.match(describeAction('write_local_file', { folder: 'Docs', path: 'result.txt' }), /Écrire le fichier/);
  assert.equal(decisionFor('list_local_files', 'ask').action, 'ask');
  assert.equal(decisionFor('read_local_file', 'autonomous').action, 'ask');
  assert.equal(decisionFor('write_local_file', 'autonomous').action, 'ask');
});

test('toutes les actions locales restent en approbation obligatoire même en mode autonome', () => {
  for (const name of LOCAL_FILE_TOOLS) assert.equal(decisionFor(name, 'autonomous').action, 'ask');
});

test('agent requiert un accord ponctuel avant chaque lecture ou écriture locale', async () => {
  const seen = [];
  let request = 0;
  const client = { async chat() {
    request += 1;
    if (request === 1) return { content: null, toolCalls: [{ id: 'local-1', function: { name: 'read_local_file', arguments: '{"name":"draft.txt"}' } }] };
    return { content: 'Résumé prêt.', toolCalls: [] };
  } };
  const result = await runAgent({
    client, model: 'mammouth-recommended', messages: [{ role: 'user', content: 'Lis le fichier.' }], tools: FILE_TOOLS,
    executor: { localFiles: { async preview() { return { text: 'Lire le fichier choisi et transmettre son contenu à Mammouth.' }; } }, async execute(name, args) { seen.push([name, args]); return { text: 'texte autorisé' }; } },
    settings: { mode: 'autonomous', allowedSites: [] }, activeTab: null, signal: new AbortController().signal,
    requestApproval: async request => ({ allowed: true })
  });
  assert.equal(seen[0][0], 'read_local_file');
  assert.equal(result.content, 'Résumé prêt.');
});
