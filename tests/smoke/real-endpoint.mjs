import assert from 'node:assert/strict';
import { MammouthClient } from '../../extension/lib/mammouth-client.js';

const client = new MammouthClient({ apiKey: '' });
const models = await client.listModels();
assert.ok(models.some(model => model.id === 'mammouth-recommended'));
assert.ok(models.every(model => !/embedding|image/i.test(model.id)));
const response = await fetch('https://api.mammouth.ai/v1/models');
assert.equal(response.status, 401, 'endpoint authentifié doit refuser une requête sans clé');
const body = await response.json();
assert.equal(body.error?.code, 'missing_api_key');
console.log(`Smoke OK — API officielle, ${models.length} modèles publics, /v1/models exige une clé.`);
