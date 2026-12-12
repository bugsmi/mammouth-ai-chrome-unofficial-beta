export const ACTION_TOOLS = new Set(['click', 'fill_form', 'press_key', 'navigate', 'open_tab']);
export const READ_TOOLS = new Set(['list_tabs', 'read_page', 'read_tabs', 'get_selection', 'find_elements', 'scroll', 'wait', 'switch_tab']);
export const LOCAL_FILE_TOOLS = new Set(['list_local_files', 'read_local_file', 'write_local_file']);

export function decisionFor(toolName, mode = 'ask', url = '', allowedSites = []) {
  if (LOCAL_FILE_TOOLS.has(toolName)) return { action: 'ask', reason: 'Le nom ou le contenu des fichiers sera transmis au modèle.' };
  if (READ_TOOLS.has(toolName)) return { action: 'allow', reason: 'Lecture sans modification.' };
  if (!ACTION_TOOLS.has(toolName)) return { action: 'block', reason: 'Outil non autorisé.' };
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch {}
  if (host && allowedSites.some(site => site.toLowerCase() === host)) {
    return { action: 'allow', reason: `Site autorisé : ${host}.` };
  }
  if (mode === 'autonomous') return { action: 'allow', reason: 'Mode autonome activé.' };
  return { action: 'ask', reason: 'Cette action modifie la page.' };
}

export function parseToolArguments(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new Error('Arguments d’outil invalides (JSON attendu).');
  }
}

export function describeAction(name, args = {}) {
  const target = args.ref || args.query || args.text || '';
  const safe = String(target).slice(0, 100);
  const labels = {
    click: `Cliquer sur ${safe ? `« ${safe} »` : 'un élément'}`,
    fill_form: 'Remplir des champs du formulaire',
    press_key: `Appuyer sur ${args.key || 'une touche'}`,
    navigate: `Naviguer vers ${args.url || args.direction || 'une page'}`,
    open_tab: `Ouvrir ${args.url || 'un nouvel onglet'}`,
    switch_tab: `Basculer vers l’onglet ${args.tab_id ?? ''}`,
    list_local_files: args.folder ? `Lister le contenu du dossier « ${args.folder} »` : 'Lister les sélections locales autorisées',
    read_local_file: `Lire le fichier local « ${args.file || `${args.folder || ''}/${args.path || ''}`} » et transmettre son contenu à Mammouth`,
    write_local_file: `Écrire le fichier « ${args.folder || ''}/${args.path || ''} » sur votre ordinateur`
  };
  return labels[name] || `Exécuter ${name}`;
}
