// Math in answers and study widgets, rendered with KaTeX (vendor/katex, MIT, bundled because
// the extension runs only its own files). Recognised delimiters, as models write them:
//   inline   \( … \)   and   $ … $   (not currency: "$5 and $10" stays text)
//   display  \[ … \]   and   $$ … $$
// Safety: trust is off (no \href, \url, \htmlClass, \includegraphics…), macro expansion and
// sizes are capped, errors render as the original text, and KaTeX builds DOM nodes itself.
// Output includes MathML, so screen readers can read the maths.
//
// Speed: KaTeX (about 600 KB) is loaded on first use or when the panel is idle, not at start.
// Until it arrives a formula shows its source, then is typeset in place.

const OPTIONS = { throwOnError: false, trust: false, strict: 'ignore', maxSize: 40, maxExpand: 300, output: 'htmlAndMathml' };
const MAX_TEX = 2000;
let katex = null, loading = null;
const waiting = new Map(); // element -> [tex, display], typeset when KaTeX arrives

/** Load KaTeX (once). Call early, when idle, so the first formula is already fast. */
export function loadMath() {
  loading ??= import('./vendor/katex/katex.mjs').then((m) => {
    katex = m.default;
    for (const [el, [tex, display]] of waiting) draw(el, tex, display);
    waiting.clear();
  }).catch(() => { loading = null; });
  return loading;
}

function draw(el, tex, display) {
  el.classList.remove('math-pending');
  try { katex.render(tex, el, { ...OPTIONS, displayMode: display }); } catch { el.textContent = tex; }
}

/** One formula as a DOM node (a block for display maths). */
export function mathNode(tex, display = false) {
  const el = document.createElement(display ? 'div' : 'span');
  el.className = display ? 'math-block' : 'math-inline';
  const src = String(tex).trim();
  if (!src || src.length > MAX_TEX) { el.textContent = display ? `\\[${src}\\]` : `\\(${src}\\)`; return el; }
  if (katex) { draw(el, src, display); return el; }
  el.classList.add('math-pending');
  el.textContent = src;
  waiting.set(el, [src, display]);
  loadMath();
  return el;
}

// $$…$$ and \[…\] first, then \(…\), then $…$ with currency guards: no space just inside the
// dollars and no digit right after the closing one.
export const MATH_RE = /\$\$([^$]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?!\d)/g;

/** Plain text with any maths in it, as nodes (for widget text, which is otherwise textContent). */
export function mathText(text) {
  const s = String(text ?? '');
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of s.matchAll(MATH_RE)) {
    if (m.index > last) frag.append(s.slice(last, m.index));
    frag.append(mathNode(m[1] ?? m[2] ?? m[3] ?? m[4], m[1] !== undefined || m[2] !== undefined));
    last = m.index + m[0].length;
  }
  if (last < s.length) frag.append(s.slice(last));
  return frag;
}

/** Does a line open a display block (\[ or $$) that may run over several lines? */
export function displayOpen(line) {
  const t = line.trim();
  if (t.startsWith('$$')) return { close: '$$', rest: t.slice(2) };
  if (t.startsWith('\\[')) return { close: '\\]', rest: t.slice(2) };
  return null;
}
