import { MammouthClient } from '../lib/mammouth-client.js';
import { loadSettings, saveSettings } from '../lib/settings.js';
import { LocalFiles } from '../lib/local-files.js';

const $ = selector => document.querySelector(selector);
const form = $('#settings-form');
const status = $('#status');
let settings;
let modelList = [];
const localFiles = new LocalFiles();
let localGrantHandles = [];

function tell(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function currentClient(key = $('#api-key').value.trim()) {
  return new MammouthClient({ apiKey: key, apiBase: 'https://api.mammouth.ai/v1' });
}

function renderModels(selected = $('#model').value) {
  const select = $('#model');
  select.replaceChildren();
  if (!modelList.some(model => model.id === 'mammouth-recommended')) modelList.unshift({ id: 'mammouth-recommended', label: 'Mammouth recommandé' });
  for (const model of modelList) {
    const option = document.createElement('option'); option.value = model.id; option.textContent = model.label || model.id; select.append(option);
  }
  select.value = modelList.some(model => model.id === selected) ? selected : 'mammouth-recommended';
}

async function loadModels() {
  tell('Chargement des modèles…');
  try {
    modelList = await currentClient().listModels();
    renderModels(settings?.model || $('#model').value);
    tell(`${modelList.length} modèles disponibles.`);
  } catch (error) { tell(error.message, true); }
}

async function renderLocalGrants() {
  const list = $('#file-grants');
  list.replaceChildren();
  const grants = await localFiles.listGrants();
  for (const grant of grants) {
    const item = document.createElement('li');
    const label = document.createElement('span');
      const access = grant.kind === 'directory' && grant.accessMode === 'readwrite' ? 'lecture/écriture' : 'lecture seule';
      const state = `${access}, ${grant.permission === 'granted' ? 'autorisé' : 'autorisation Chrome requise à l’usage'}`;
    label.textContent = `${grant.kind === 'directory' ? 'Dossier' : 'Fichier'} : ${grant.name} — ${state}`;
    const actions = document.createElement('span'); actions.className = 'grant-actions';
    if (grant.permission !== 'granted') {
      const authorize = document.createElement('button');
      authorize.type = 'button'; authorize.textContent = 'Réautoriser';
      authorize.addEventListener('click', async () => {
        try { await localFiles.requestGrant(grant.id, grant.kind === 'directory' && grant.accessMode === 'readwrite' ? 'readwrite' : 'read'); await renderLocalGrants(); tell('Accès accordé par Chrome.'); }
        catch (error) { tell(error.message, true); }
      });
      actions.append(authorize);
    }
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = 'Révoquer';
    remove.addEventListener('click', async () => { await localFiles.removeGrant(grant.id); await renderLocalGrants(); tell('Autorisation locale retirée.'); });
    actions.append(remove); item.append(label, actions); list.append(item);
  }
  if (!grants.length) { const empty = document.createElement('li'); empty.textContent = 'Aucun fichier ni dossier autorisé.'; list.append(empty); }
}

async function initialize() {
  settings = await loadSettings();
  $('#api-key').value = settings.apiKey;
  $('#mode').value = settings.mode;
  $('#include-page').checked = settings.includePage;
  $('#include-history').checked = settings.includeHistory;
  $('#retain-page-history').checked = settings.retainPageHistory;
  $('#max-page').value = settings.maxPageChars;
  $('#model').value = settings.model;
  await loadModels();
  $('#model').value = settings.model;
  await renderLocalGrants();
}

$('#toggle-key').addEventListener('click', () => {
  const input = $('#api-key');
  input.type = input.type === 'password' ? 'text' : 'password';
  $('#toggle-key').textContent = input.type === 'password' ? 'Afficher' : 'Masquer';
});
$('#load-models').addEventListener('click', loadModels);
$('#grant-files').addEventListener('click', async () => {
  try {
    if (!('showOpenFilePicker' in window)) throw new Error('Le sélecteur de fichiers n’est pas disponible dans ce navigateur.');
    const handles = await window.showOpenFilePicker({ multiple: true });
    for (const handle of handles) await localFiles.addFile(handle);
    await renderLocalGrants();
    tell(`${handles.length} fichier(s) autorisé(s).`);
  } catch (error) { if (error.name !== 'AbortError') tell(error.message, true); }
});
async function pickFolder(accessMode) {
  try {
    if (!('showDirectoryPicker' in window)) throw new Error('Le sélecteur de dossiers n’est pas disponible dans ce navigateur.');
    const handle = await window.showDirectoryPicker({ mode: accessMode === 'readwrite' ? 'readwrite' : 'read' });
    await localFiles.addDirectory(handle, accessMode);
    await renderLocalGrants();
    tell(`Dossier « ${handle.name} » autorisé en ${accessMode === 'readwrite' ? 'lecture/écriture' : 'lecture seule'}.`);
  } catch (error) { if (error.name !== 'AbortError') tell(error.message, true); }
}
$('#grant-folder').addEventListener('click', () => pickFolder('read'));
$('#grant-folder-write').addEventListener('click', () => pickFolder('readwrite'));
form.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    settings = await saveSettings({
      apiKey: $('#api-key').value.trim(),
      model: $('#model').value || 'mammouth-recommended',
      mode: $('#mode').value,
      includePage: $('#include-page').checked,
      includeHistory: $('#include-history').checked,
      retainPageHistory: $('#retain-page-history').checked,
      maxPageChars: Math.max(2000, Math.min(50000, Number($('#max-page').value) || 18000))
    });
    tell('Paramètres enregistrés sur cet appareil.');
  } catch (error) { tell(error.message, true); }
});
$('#test-connection').addEventListener('click', async () => {
  const key = $('#api-key').value.trim();
  if (!key) { tell('Saisissez votre clé API avant le test.', true); return; }
  tell('Vérification de la clé et de l’API…');
  try {
    const models = await currentClient(key).listModels();
    modelList = models; renderModels($('#model').value);
    tell(`Connexion réussie. ${models.length} modèles accessibles.`);
  } catch (error) { tell(error.message, true); }
});
$('#remove-key').addEventListener('click', async () => {
  $('#api-key').value = '';
  settings = await saveSettings({ apiKey: '' });
  tell('Clé API effacée du stockage local.');
});
initialize().catch(error => tell(error.message, true));
