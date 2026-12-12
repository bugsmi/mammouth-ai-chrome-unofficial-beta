const DB_NAME = 'mammouth-local-file-grants';
const DB_VERSION = 1;
const STORE_NAME = 'grants';
const FILE_TOOLS = [
  { type: 'function', function: { name: 'list_local_files', description: 'Lister les fichiers/dossiers explicitement sélectionnés par l’utilisateur (sans argument), ou lister le contenu d’un dossier par grant_id. Les noms ne sont partagés qu’après approbation ponctuelle.', parameters: { type: 'object', properties: { grant_id: { type: 'string', description: 'Identifiant opaque renvoyé par le listing des sélections.' }, path: { type: 'string', description: 'Sous-dossier relatif optionnel.' } }, additionalProperties: false } } },
  { type: 'function', function: { name: 'read_local_file', description: 'Lire un fichier texte dans une sélection individuelle ou un dossier explicitement autorisé. Indiquer grant_id et, pour un dossier, path relatif. Le texte est transmis à Mammouth uniquement après accord ponctuel.', parameters: { type: 'object', properties: { grant_id: { type: 'string', description: 'Identifiant opaque de la sélection.' }, path: { type: 'string', description: 'Chemin relatif du fichier dans un dossier ; omettre pour un fichier choisi individuellement.' }, max_chars: { type: 'integer', description: 'Maximum 50000 caractères.' } }, required: ['grant_id'], additionalProperties: false } } },
  { type: 'function', function: { name: 'write_local_file', description: 'Créer ou remplacer un fichier texte dans un dossier explicitement autorisé en lecture/écriture. Chaque écriture exige un accord ponctuel, même en mode autonome. Le chemin doit rester relatif au dossier sélectionné.', parameters: { type: 'object', properties: { grant_id: { type: 'string', description: 'Identifiant opaque d’un dossier autorisé.' }, path: { type: 'string', description: 'Chemin relatif du fichier.' }, content: { type: 'string', description: 'Contenu texte à écrire.' } }, required: ['grant_id', 'path', 'content'], additionalProperties: false } } }
];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Stockage local indisponible.'));
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    let result;
    try { result = callback(transaction.objectStore(STORE_NAME)); } catch (error) { db.close(); reject(error); return; }
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error('Opération annulée.')); };
  });
}

export function safeRelativePath(input) {
  const value = String(input || '').replaceAll('\\', '/').trim();
  if (!value || value.startsWith('/') || /^[a-z]:/i.test(value) || value.includes('\0')) throw new Error('Chemin relatif invalide.');
  const parts = value.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || part.includes(':') || /[<>"|?*\u0000-\u001f]/.test(part))) throw new Error('Chemin hors du dossier autorisé ou caractères invalides.');
  return parts;
}

export class LocalFiles {
  constructor() { this.handles = new Map(); }

  async addFile(handle) {
    if (!handle || handle.kind !== 'file' || !handle.name || /[/\\]/.test(handle.name) || ['.', '..'].includes(handle.name)) throw new Error('Fichier sélectionné invalide.');
    return this.#save({ id: crypto.randomUUID(), kind: 'file', name: handle.name, handle, accessMode: 'read' });
  }

  async addDirectory(handle, accessMode = 'read') {
    if (!handle || handle.kind !== 'directory' || !['read', 'readwrite'].includes(accessMode)) throw new Error('Dossier sélectionné ou mode d’accès invalide.');
    return this.#save({ id: crypto.randomUUID(), kind: 'directory', name: handle.name, handle, accessMode });
  }

  async #save(record) {
    await transact('readwrite', store => store.put(record));
    this.handles.set(record.id, record);
    return { id: record.id, kind: record.kind, name: record.name };
  }

  async #get(id) {
    if (this.handles.has(id)) return this.handles.get(id);
    const db = await openDatabase();
    const record = await requestResult(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(id));
    db.close();
    if (!record) throw new Error('Sélection locale introuvable. Vérifiez les options de l’extension.');
    this.handles.set(id, record);
    return record;
  }

  async listGrants() {
    const db = await openDatabase();
    const records = await requestResult(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll());
    db.close();
    const result = [];
    for (const record of records) {
      const accessMode = record.kind === 'file' ? 'read' : (record.accessMode || 'read');
      let permission = 'prompt';
      try { permission = await record.handle.queryPermission({ mode: accessMode }); } catch {}
      result.push({ id: record.id, kind: record.kind, name: record.name, accessMode, permission });
    }
    return result;
  }

  async removeGrant(id) {
    this.handles.delete(id);
    await transact('readwrite', store => store.delete(id));
  }

  async requestGrant(id, mode = 'read') {
    const record = await this.#get(id);
    const permission = await record.handle.requestPermission({ mode });
    if (permission !== 'granted') throw new Error('Chrome n’a pas accordé l’accès demandé.');
    return permission;
  }

  async #assertPermission(record, mode) {
    if (mode === 'readwrite' && (record.kind !== 'directory' || record.accessMode !== 'readwrite')) throw new Error('Ce dossier est en lecture seule. Choisissez séparément un dossier avec accès écriture dans les options.');
    const permission = await record.handle.queryPermission({ mode });
    if (permission !== 'granted') throw new Error('Autorisation Chrome à renouveler dans les options de l’extension.');
  }

  async #resolveFile(record, relativePath) {
    const parts = safeRelativePath(relativePath);
    if (record.kind !== 'directory') throw new Error('Cette sélection n’est pas un dossier.');
    let directory = record.handle;
    for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
    return { directory, name: parts.at(-1) };
  }

  async preview(name, args = {}) {
    if (name === 'list_local_files') {
      if (!args.grant_id) return { text: 'Lister les noms des fichiers et dossiers sélectionnés dans les options ; cette liste sera transmise à Mammouth après approbation.' };
      const record = await this.#get(args.grant_id);
      await this.#assertPermission(record, 'read');
      if (record.kind !== 'directory') throw new Error('L’identifiant ne correspond pas à un dossier.');
      return { text: `Lister le contenu du dossier sélectionné « ${record.name} »${args.path ? `/${safeRelativePath(args.path).join('/')}` : ''}.` };
    }
    if (name === 'read_local_file') {
      const record = await this.#get(args.grant_id);
      await this.#assertPermission(record, 'read');
      let fileName = record.name;
      if (record.kind === 'directory') {
        if (!args.path) throw new Error('Un chemin relatif est requis dans le dossier sélectionné.');
        const resolved = await this.#resolveFile(record, args.path);
        const fileHandle = await resolved.directory.getFileHandle(resolved.name);
        fileName = fileHandle.name;
      }
      return { text: `Lire le fichier sélectionné « ${fileName} » et transmettre son contenu à Mammouth. Taille maximale : 5 Mo.` };
    }
    if (name === 'write_local_file') {
      const record = await this.#get(args.grant_id);
      await this.#assertPermission(record, 'readwrite');
      const parts = safeRelativePath(args.path);
      return { text: `Créer ou remplacer « ${record.name}/${parts.join('/')} » (${String(args.content || '').length} caractères). L’aperçu complet est affiché ci-dessous.` };
    }
    return null;
  }

  async execute(name, args = {}) {
    if (name === 'list_local_files') return this.#list(args);
    if (name === 'read_local_file') return this.#read(args);
    if (name === 'write_local_file') return this.#write(args);
    throw new Error('Outil local inconnu.');
  }

  async #list({ grant_id, path = '' } = {}) {
    if (!grant_id) {
      const grants = await this.listGrants();
      return { grants: grants.map(({ id, kind, name, accessMode }) => ({ id, kind, name, accessMode })) };
    }
    const record = await this.#get(grant_id);
    if (record.kind !== 'directory') throw new Error('Cette sélection n’est pas un dossier.');
    await this.#assertPermission(record, 'read');
    let directory = record.handle;
    if (path) for (const part of safeRelativePath(path)) directory = await directory.getDirectoryHandle(part);
    const files = [];
    for await (const [name, handle] of directory.entries()) {
      files.push({ name, kind: handle.kind });
      if (files.length >= 500) break;
    }
    return { folder: record.name, path, files, truncated: files.length >= 500 };
  }

  async #read({ grant_id, path, max_chars = 30000 }) {
    const record = await this.#get(grant_id);
    await this.#assertPermission(record, 'read');
    let file;
    let label;
    if (record.kind === 'file') {
      if (path) throw new Error('Ne fournissez pas de chemin pour un fichier sélectionné individuellement.');
      file = await record.handle.getFile();
      label = record.name;
    } else {
      if (!path) throw new Error('Un chemin relatif est requis dans un dossier sélectionné.');
      const resolved = await this.#resolveFile(record, path);
      const handle = await resolved.directory.getFileHandle(resolved.name);
      file = await handle.getFile();
      label = `${record.name}/${path}`;
    }
    if (file.size > 5_000_000) throw new Error('Fichier supérieur à 5 Mo refusé.');
    const extension = label.split('.').at(-1)?.toLowerCase() || '';
    if (file.type && !file.type.startsWith('text/') && !['md', 'markdown', 'json', 'jsonl', 'csv', 'tsv', 'xml', 'yaml', 'yml', 'toml', 'ini', 'log', 'txt', 'html', 'css', 'js', 'ts', 'py', 'sh', 'sql'].includes(extension)) throw new Error('Fichier binaire refusé.');
    const text = await file.text();
    if (text.includes('\0')) throw new Error('Fichier binaire refusé.');
    const cap = Math.max(1000, Math.min(50000, Number(max_chars) || 30000));
    return { name: label, type: file.type || 'text/plain', size: file.size, text: text.slice(0, cap), truncated: text.length > cap };
  }

  async #write({ grant_id, path, content }) {
    const record = await this.#get(grant_id);
    await this.#assertPermission(record, 'readwrite');
    const { directory, name } = await this.#resolveFile(record, path);
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable({ keepExistingData: false });
    try { await writable.write(String(content)); await writable.close(); }
    catch (error) { await writable.abort().catch(() => {}); throw error; }
    return { ok: true, path: `${record.name}/${path}`, characters_written: String(content).length };
  }
}

export { FILE_TOOLS };
export const LOCAL_FILE_TOOLS = new Set(FILE_TOOLS.map(tool => tool.function.name));
