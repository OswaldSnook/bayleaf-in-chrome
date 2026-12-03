// Skills: short instruction files the model can load on demand. Same format as
// BayLeaf Chat skills (chat/skills/*/skill.md): YAML-ish frontmatter with
// `name` and `description`, then Markdown. Sources, all chosen by the person or
// shipped with the extension, never by a web page:
//   - bundled files in skills/ (read-only),
//   - files the person imports in Settings (chrome.storage.local),
//   - BayLeaf's own agent documentation at https://api.bayleaf.dev/llms.txt.

export const BUNDLED = ['canvas', 'bayleaf', 'learning', 'study'];
export const MAX_SKILL_CHARS = 40000;
export const MAX_IMPORTED = 20;
export const LLMS_URL = 'https://api.bayleaf.dev/llms.txt';

/** Parse "---\nname: x\ndescription: y\n---\nbody". Throws on anything unusable. */
export function parseSkill(text, fallbackName = '') {
  const src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  if (src.length > MAX_SKILL_CHARS) throw new Error(`Skill is larger than ${MAX_SKILL_CHARS / 1000} KB.`);
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  if (m) {
    for (const line of m[1].split('\n')) {
      const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
      if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  const body = (m ? m[2] : src).trim();
  const name = slug(meta.name || meta.id || fallbackName);
  if (!name) throw new Error('Skill needs a name (frontmatter "name:" or a file name).');
  if (!body) throw new Error('Skill has no instructions.');
  const description = (meta.description || body.split('\n').find((l) => l.trim()) || '').slice(0, 300);
  return { name, description, body };
}

export const slug = (s) => String(s || '').toLowerCase().replace(/\.md$/, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

/** Load bundled skills from the extension package. */
export async function loadBundled(getUrl) {
  const out = [];
  for (const name of BUNDLED) {
    try {
      const r = await fetch(getUrl(`skills/${name}.md`));
      out.push({ ...parseSkill(await r.text(), name), source: 'bundled' });
    } catch { /* a missing bundled file should not break the panel */ }
  }
  return out;
}

/** Split llms.txt into sections by Markdown heading, for on-demand reading. */
export function llmsSections(text) {
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of String(text).split('\n')) {
    if (/^```/.test(line)) inFence = !inFence;
    const h = !inFence && line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      current = { title: h[2].trim(), level: h[1].length, lines: [line] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return sections.map((s) => ({ title: s.title, level: s.level, text: s.lines.join('\n').trim() }));
}

/** Contents listing, or the best-matching section (case-insensitive substring). */
export function llmsLookup(sections, query) {
  if (!query) {
    return 'BayLeaf API documentation sections (call bayleaf_docs with a section title):\n' +
      sections.filter((s) => s.level <= 3).map((s) => `${'  '.repeat(s.level - 1)}- ${s.title}`).join('\n');
  }
  const q = String(query).toLowerCase();
  const hit = sections.find((s) => s.title.toLowerCase() === q) || sections.find((s) => s.title.toLowerCase().includes(q));
  if (!hit) return `No section matches "${query}". Call bayleaf_docs with no section to list them.`;
  // Include subsections until the next heading at the same or a higher level.
  const start = sections.indexOf(hit);
  const parts = [hit.text];
  for (let i = start + 1; i < sections.length && sections[i].level > hit.level; i++) parts.push(sections[i].text);
  return parts.join('\n\n').slice(0, 16000);
}
