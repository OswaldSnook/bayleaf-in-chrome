// A tiny syntax highlighter for code blocks in answers: comments, strings, numbers and
// keywords for the common languages students meet (Python, JavaScript/TypeScript, Java, C/C++,
// C#, Go, Rust, R, SQL, shell, HTML/CSS, JSON). It builds spans with textContent only, so code
// is always shown as text. No dependency: the usual libraries are 100 KB or more.

const KEYWORDS = new Set(`
and as assert async await break case catch class const continue def default del delete do elif else enum except export
extends false final finally fn for from func function go if impl import in interface is lambda let loop match mod mut new
nil none None not null or package pass private protected pub public raise return self static struct super switch this
throw true True False try type typeof use var void while with yield int float double char bool boolean string str long
select from where insert into values update set delete create table join left right inner outer on group by order having
limit as distinct union all and or not null is like between case when then end begin echo fi then done esac local export
library function repeat next break TRUE FALSE NULL NA`.trim().split(/\s+/));

const COMMENT_HASH = /^(py|python|sh|bash|shell|zsh|r|rb|ruby|yaml|yml|toml|perl|pl|make|makefile|dockerfile|ps1|powershell)$/i;
const COMMENT_DASH = /^(sql|lua|haskell|hs)$/i;

/** Highlighted code as a fragment of text nodes and spans. Plain text for unknown or huge input. */
export function highlight(code, lang = '') {
  const frag = document.createDocumentFragment();
  const text = String(code);
  if (!lang || /^(text|txt|plain|plaintext|output|console)$/i.test(lang) || text.length > 20000) { frag.append(text); return frag; }
  const hash = COMMENT_HASH.test(lang), dash = COMMENT_DASH.test(lang), markup = /^(html|xml|svg|vue)$/i.test(lang);
  const parts = [
    String.raw`\/\*[\s\S]*?\*\/`, // block comment
    markup ? String.raw`<!--[\s\S]*?-->` : null,
    hash ? String.raw`#[^\n]*` : String.raw`\/\/[^\n]*`,
    dash ? String.raw`--[^\n]*` : null,
    String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''`, // Python docstrings
    String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60`, // strings
    String.raw`\b(?:0x[\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b`, // numbers
    String.raw`\b[A-Za-z_][\w]*\b`, // words (keywords checked below)
  ].filter(Boolean);
  const re = new RegExp(parts.join('|'), 'gi');
  let last = 0;
  for (const m of text.matchAll(re)) {
    const t = m[0];
    let cls = '';
    if (/^(\/\*|\/\/|<!--|#|--)/.test(t)) cls = 'tok-comment';
    else if (/^["'\x60]/.test(t)) cls = 'tok-string';
    else if (/^\d|^0x/i.test(t)) cls = 'tok-number';
    else if (KEYWORDS.has(t) || KEYWORDS.has(t.toLowerCase()) && /sql/i.test(lang)) cls = 'tok-keyword';
    else if (text[m.index + t.length] === '(') cls = 'tok-call';
    if (!cls) continue;
    if (m.index > last) frag.append(text.slice(last, m.index));
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = t;
    frag.append(span);
    last = m.index + t.length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}
