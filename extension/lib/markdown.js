const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function safeHref(raw) {
  const value = raw.replace(/&amp;/g, '&').trim();
  try {
    const url = new URL(value, 'https://mammouth.ai');
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? escapeHtml(url.href) : null;
  } catch { return null; }
}

function inline(source) {
  const codes = [];
  let text = source.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE${codes.length}\u0000`;
    codes.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });
  const links = [];
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, raw) => {
    const token = `\u0000LINK${links.length}\u0000`;
    const href = safeHref(raw);
    links.push(href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : escapeHtml(label));
    return token;
  });
  text = escapeHtml(text);
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => codes[Number(index)] || '');
  return text.replace(/\u0000LINK(\d+)\u0000/g, (_, index) => links[Number(index)] || '');
}

export function renderMarkdown(input) {
  const source = String(input || '').replace(/\r\n?/g, '\n');
  const lines = source.split('\n');
  const html = [];
  let paragraph = [];
  let listType = '';
  let codeFence = false;
  let codeLanguage = '';
  let codeLines = [];
  const flushParagraph = () => {
    if (paragraph.length) html.push(`<p>${paragraph.map(inline).join('<br>')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (listType) html.push(`</${listType}>`);
    listType = '';
  };
  for (const line of lines) {
    const fence = line.match(/^\s*```([\w-]*)\s*$/);
    if (fence) {
      flushParagraph(); flushList();
      if (!codeFence) { codeFence = true; codeLanguage = fence[1]; codeLines = []; }
      else {
        const lang = /^[a-z0-9-]+$/i.test(codeLanguage) ? ` class="language-${escapeHtml(codeLanguage)}"` : '';
        html.push(`<pre><code${lang}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeFence = false;
      }
      continue;
    }
    if (codeFence) { codeLines.push(line); continue; }
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const item = line.match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
    if (item) {
      flushParagraph();
      const type = /^\d/.test(item[1]) ? 'ol' : 'ul';
      if (listType !== type) { flushList(); listType = type; html.push(`<${type}>`); }
      html.push(`<li>${inline(item[2])}</li>`);
      continue;
    }
    if (/^\s*>/.test(line)) {
      flushParagraph(); flushList();
      html.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*_])\1\1+\s*$/.test(line)) { flushParagraph(); flushList(); html.push('<hr>'); continue; }
    flushList(); paragraph.push(line);
  }
  flushParagraph(); flushList();
  if (codeFence) html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  return html.join('\n');
}
