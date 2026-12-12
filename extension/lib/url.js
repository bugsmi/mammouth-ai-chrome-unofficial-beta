export function normalizeWebUrl(input) {
  const value = String(input || '').trim();
  if (!value) throw new Error('URL manquante.');
  let url;
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`); }
  catch { throw new Error('URL invalide.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Seules les URL http et https sont autorisées.');
  if (url.username || url.password) throw new Error('Les identifiants intégrés à une URL sont refusés.');
  return url.href;
}

export function isScriptableUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    return !(url.hostname === 'chromewebstore.google.com' || url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore'));
  } catch { return false; }
}
