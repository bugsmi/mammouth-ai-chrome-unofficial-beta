import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseTargetTab } from '../../extension/lib/tab-target.js';

test('target prend la page active même si un autre onglet web est ouvert', () => {
  const result = chooseTargetTab([
    { id: 1, active: true, url: 'chrome://newtab/', title: 'Nouvel onglet' },
    { id: 2, active: false, url: 'https://example.com/', title: 'Page test', lastAccessed: 10 }
  ]);
  assert.equal(result.tab.id, 1);
  assert.equal(result.accessible, false);
});

test('sans onglet actif, target retient le dernier onglet web accessible', () => {
  const result = chooseTargetTab([
    { id: 1, active: false, url: 'https://one.example/', lastAccessed: 1 },
    { id: 2, active: false, url: 'https://two.example/', lastAccessed: 5 },
    { id: 3, active: false, url: 'chrome://extensions/', lastAccessed: 50 }
  ]);
  assert.equal(result.tab.id, 2);
  assert.equal(result.accessible, true);
});
