import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const extensionDir = path.join(root, 'extension');
const server = http.createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end('<!doctype html><html><head><title>Fixture Mammouth</title></head><body><main><h1>Formulaire de test</h1><label for="name">Nom</label><input id="name"><label for="secret">Mot de passe</label><input id="secret" type="password"><button id="submit">Envoyer</button></main></body></html>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const fixtureUrl = `http://127.0.0.1:${server.address().port}/fixture`;
const browser = await puppeteer.launch({ headless: true, enableExtensions: [extensionDir], args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const workerTarget = await browser.waitForTarget(target => target.type() === 'service_worker' && target.url().startsWith('chrome-extension://'), { timeout: 20000 });
  const extensionId = new URL(workerTarget.url()).hostname;
  assert.match(extensionId, /^[a-p]{32}$/);
  const options = await browser.newPage();
  let modelRequests = 0;
  await options.setRequestInterception(true);
  options.on('request', request => {
    if (request.url().includes('/public/models')) {
      modelRequests += 1;
      request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'mammouth-recommended' }, { id: 'gpt-4.1' }, { id: 'text-embedding-3-small' }] }) });
    } else if (request.url().includes('/v1/models')) {
      const auth = request.headers().authorization;
      assert.equal(auth, 'Bearer e2e-only-key');
      modelRequests += 1;
      request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'mammouth-recommended' }] }) });
    } else request.continue();
  });
  await options.goto(`chrome-extension://${extensionId}/options/index.html`, { waitUntil: 'domcontentloaded' });
  await options.waitForSelector('#api-key');
  await options.waitForFunction(() => document.querySelector('#model option[value="mammouth-recommended"]'));
  assert.equal(await options.$eval('.endpoint code', element => element.textContent), 'https://api.mammouth.ai/v1/chat/completions');
  await options.$eval('#api-key', (element, value) => { element.value = value; }, 'e2e-only-key');
  await options.click('#test-connection');
  await options.waitForFunction(() => document.querySelector('#status').textContent.includes('Connexion réussie'));
  assert.ok(modelRequests > 0, 'test de connexion doit appeler /v1/models');
  await options.click('button[type="submit"]');
  await options.waitForFunction(() => document.querySelector('#status').textContent.includes('enregistrés'));
  const storedKey = await options.evaluate(async () => (await chrome.storage.local.get('mammouthSettings')).mammouthSettings.apiKey);
  assert.equal(storedKey, 'e2e-only-key');
  await options.evaluate(async () => { const settings = (await chrome.storage.local.get('mammouthSettings')).mammouthSettings; settings.apiKey = ''; await chrome.storage.local.set({ mammouthSettings: settings }); });

  const page = await browser.newPage();
  await page.goto(fixtureUrl);
  const panel = await browser.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel/index.html`);
  await panel.waitForSelector('#message-input');
  assert.equal(await panel.title(), 'Mammouth AI');
  const target = await panel.evaluate(async url => (await chrome.tabs.query({ url }))[0], fixtureUrl);
  assert.ok(target?.id, 'fixture tab should be discoverable by the extension page');
  const injected = await panel.evaluate(async tabId => {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content/page-agent.js'] });
    const result = await chrome.scripting.executeScript({ target: { tabId }, func: () => globalThis.__mammouthPageAgent.run('readPage', { mode: 'all' }) });
    return result[0].result;
  }, target.id);
  assert.equal(injected.title, 'Fixture Mammouth');
  const nameField = injected.elements.find(element => element.name === 'Nom');
  const passwordField = injected.elements.find(element => element.name === 'Mot de passe');
  assert.ok(nameField?.ref);
  assert.equal(passwordField.value, '[masqué]');
  const fill = await panel.evaluate(async (tabId, ref) => (await chrome.scripting.executeScript({
    target: { tabId }, func: fieldRef => globalThis.__mammouthPageAgent.run('fillForm', { fields: [{ ref: fieldRef, value: 'Utilisateur test' }] }), args: [ref]
  }))[0].result, target.id, nameField.ref);
  assert.equal(fill.ok, true);
  assert.equal(await page.$eval('#name', element => element.value), 'Utilisateur test');
  const passwordFill = await panel.evaluate(async (tabId, ref) => (await chrome.scripting.executeScript({
    target: { tabId }, func: async fieldRef => {
      try { return await globalThis.__mammouthPageAgent.run('fillForm', { fields: [{ ref: fieldRef, value: 'secret' }] }); }
      catch (error) { return { error: error.message }; }
    }, args: [ref]
  }))[0].result, target.id, passwordField.ref);
  assert.match(passwordFill.error, /sensible/);
  console.log(`E2E OK — extension ${extensionId}, test API /v1/models, stockage local, lecture et formulaire.`);
} finally {
  await browser.close();
  server.close();
}
