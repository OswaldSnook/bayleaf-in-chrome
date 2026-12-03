// A small, safe Markdown subset for model answers: paragraphs, headings, lists, tables,
// fenced code blocks, maths (\( \), \[ \], $ $, $$ $$ via KaTeX), > quotes, **bold**, *italic*, `code` and http(s)
// links. Builds DOM nodes; never uses innerHTML.
import { WIDGETS, renderWidget, widgetPlaceholder } from './widgets.js';
import { mathNode, MATH_RE, displayOpen } from './math.js';
import { highlight } from './highlight.js';

// While an answer streams it is re-rendered every frame. A per-answer cache (a Map from the
// caller) hands back the same widget and formula nodes each time, so a widget keeps its state
// (a flipped card, a chosen answer), animations do not restart and maths is typeset once.
let cache = null;
function reuse(key, make) {
  if (!cache) return make();
  const hit = cache.get(key);
  if (hit && !cache.used.has(key)) { cache.used.add(key); return hit; }
  const node = make();
  if (node && !hit) { cache.set(key, node); cache.used.add(key); } // a repeat in one answer gets its own node
  return node;
}

/** Markdown to DOM. Pass the same Map for every render of one answer (streaming, then final). */
export function renderMarkdown(text, nodeCache = null) {
  cache = nodeCache;
  if (cache) cache.used = new Set();
  try { return render(text); } finally { cache = null; }
}

function render(text) {
  const frag = document.createDocumentFragment();
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  let list = null, para = [];
  const flushPara = () => { if (para.length) { frag.append(el('p', inline(para.join(' ')))); para = []; } };
  const flushList = () => { if (list) { frag.append(list); list = null; } };
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].trimEnd();
    // ```lang ... ``` is shown verbatim, except study widgets (```flashcards, ```quiz, …),
    // which become interactive once the block is complete.
    if (/^\s*```/.test(line)) {
      flushPara(); flushList();
      const lang = (line.match(/^\s*```\s*([\w-]+)/)?.[1] || '').toLowerCase();
      const body = [];
      for (n++; n < lines.length && !/^\s*```/.test(lines[n]); n++) body.push(lines[n]);
      if (WIDGETS.includes(lang)) {
        const closed = n < lines.length;
        const source = body.join('\n');
        const widget = closed ? reuse(`w:${lang}\n${source}`, () => renderWidget(lang, source)) : widgetPlaceholder(lang);
        if (widget) { frag.append(widget); continue; }
      }
      const source = body.join('\n'), closed = n < lines.length;
      frag.append(closed ? reuse(`c:${lang}\n${source}`, () => codeBlock(source, lang)) : codeBlock(source, lang));
      continue;
    }
    // Display maths: \[ … \] or $$ … $$, on one line or spread over several
    const open = displayOpen(line);
    if (open) {
      const start = n;
      let tex = open.rest, after = '', closed = false;
      for (;;) {
        const at = tex.indexOf(open.close);
        if (at >= 0) { after = tex.slice(at + open.close.length); tex = tex.slice(0, at); closed = true; break; }
        if (++n >= lines.length) break;
        tex += `\n${lines[n]}`;
      }
      if (closed) {
        flushPara(); flushList();
        frag.append(reuse(`m1:${tex}`, () => mathNode(tex, true)));
        if (after.trim()) para.push(after.trim());
        continue;
      }
      n = start; // still streaming in: show the line as text for now
    }
    // | a | b |  followed by  |---|---|  starts a table
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[n + 1] || '')) {
      flushPara(); flushList();
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const table = document.createElement('table');
      table.append(el('thead', [el('tr', cells(line).map((c) => el('th', inline(c))))]));
      const body = document.createElement('tbody');
      n += 2;
      while (n < lines.length && /^\s*\|.*\|\s*$/.test(lines[n])) { body.append(el('tr', cells(lines[n]).map((c) => el('td', inline(c))))); n++; }
      n--;
      table.append(body);
      frag.append(el('div', [table]));
      frag.lastChild.className = 'table';
      continue;
    }
    // > quoted lines (a transcript quote, a cited passage) become one blockquote
    if (/^\s*>/.test(line)) {
      flushPara(); flushList();
      const quoted = [];
      for (; n < lines.length && /^\s*>/.test(lines[n]); n++) quoted.push(lines[n].replace(/^\s*>\s?/, ''));
      n--;
      frag.append(el('blockquote', [render(quoted.join('\n'))]));
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/), numbered = line.match(/^\s*\d+[.)]\s+(.*)$/), heading = line.match(/^#{1,4}\s+(.*)$/);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (heading) { flushPara(); flushList(); frag.append(el('h3', inline(heading[1]))); continue; }
    if (bullet || numbered) {
      flushPara();
      const tag = bullet ? 'ul' : 'ol';
      if (list?.tagName.toLowerCase() !== tag) { flushList(); list = document.createElement(tag); }
      list.append(el('li', inline((bullet || numbered)[1])));
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList();
  return frag;
}

/** A code block with a header: the language and a Copy button (after Vercel AI Elements' CodeBlock). */
function codeBlock(source, lang) {
  const code = document.createElement('code');
  code.append(highlight(source, lang));
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'code-copy';
  copy.textContent = 'Copy';
  copy.setAttribute('aria-label', `Copy ${lang || 'code'}`);
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(source); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
  });
  const head = el('div', [Object.assign(document.createElement('span'), { className: 'code-lang', textContent: lang || 'code' }), copy]);
  head.className = 'code-head';
  const box = el('div', [head, el('pre', [code])]);
  box.className = 'codeblock';
  return box;
}

function el(tag, children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}

/** Inline content: maths first (its * and _ are not Markdown), then the rest. */
function inline(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(MATH_RE)) {
    if (m.index > last) out.push(...inlineMarkdown(text.slice(last, m.index)));
    const tex = m[1] ?? m[2] ?? m[3] ?? m[4], display = m[1] !== undefined || m[2] !== undefined;
    out.push(reuse(`m${display ? 1 : 0}:${tex}`, () => mathNode(tex, display)));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(...inlineMarkdown(text.slice(last)));
  return out;
}

function inlineMarkdown(text) {
  const out = [];
  // *italic* needs a non-space inside both stars (so "2 * 3 * 4" stays maths-ish text); _italic_ needs
  // word edges (so snake_case_names are left alone).
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|\*(?!\s)([^*\n]+?)(?<!\s)\*|(?<![\w\\])_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(el('strong', [m[1]]));
    else if (m[2]) out.push(el('code', [m[2]]));
    else if (m[6] || m[7]) out.push(el('em', inlineMarkdown(m[6] || m[7])));
    else out.push(link(m[3] ?? m[5], m[4] ?? m[5]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function link(label, href) {
  const a = document.createElement('a');
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = href;
  // Model-written link text can disguise the destination, so show the real host.
  let host = '';
  try { host = new URL(href).hostname.replace(/^www\./, ''); } catch { /* regex only admits http(s) */ }
  a.textContent = label === href || label.includes(host) ? label : `${label} (${host})`;
  return a;
}
