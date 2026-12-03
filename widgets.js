// Study widgets: interactive flashcards, quizzes, charts, function plots, timelines and flow
// diagrams, drawn from small JSON blocks the model writes in its answer (```flashcards … ```).
//
// Safety: the model supplies data only. Every widget is built here with DOM/SVG APIs and
// textContent, never innerHTML, and no model-written code runs: plot formulas go through a
// small math parser (numbers, x, + − × ÷ ^, and a fixed list of functions), not eval. Input is
// validated and capped; anything malformed falls back to showing the block as code.
//
// Look: cards after OpenAI's Apps SDK UI (MIT) inline-card guidelines (title and subtitle
// header, quiet system colours, actions at the foot, a carousel for many items). Motion and
// palette after 3Blue1Brown's Manim (MIT): axes draw themselves, then curves trace in, bars
// grow, points pop and labels "Write" in with a small stagger, all on Manim's smooth easing,
// and "Indicate" / "Wiggle" on quiz answers. Motion starts when a widget scrolls into view,
// can be replayed, and is off under prefers-reduced-motion.

import { mathText } from './math.js';

export const WIDGETS = ['flashcards', 'quiz', 'chart', 'plot', 'timeline', 'flow'];
const LIMITS = { cards: 60, questions: 30, choices: 6, points: 60, series: 5, items: 40, text: 600, fns: 4, expr: 160, marks: 12 };

const h = (tag, cls, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) n.append(k);
  return n;
};
const btn = (cls, label, onClick, aria) => {
  const b = h('button', cls, label);
  b.type = 'button';
  if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('click', onClick);
  return b;
};
/** replaceChildren that skips empty slots (null, false, undefined), which would otherwise print as text. */
const fill = (el, ...kids) => el.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false));
const str = (v, max = LIMITS.text) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const stagger = (el, i) => { el.style.setProperty('--i', String(i)); return el; };
const fmt = (v) => {
  if (!Number.isFinite(v)) return '';
  const a = Math.abs(v);
  if (a >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
  if (a >= 1e4) return `${Math.round(v / 100) / 10}k`;
  return String(Math.round(v * 100) / 100);
};

/** Parse and render one widget block, or return null so the caller shows it as code. */
export function renderWidget(kind, source) {
  let data;
  try { data = JSON.parse(source); } catch { return null; }
  try { return { flashcards, quiz, chart, plot, timeline, flow }[kind]?.(data) ?? null; } catch { return null; }
}

/** While an answer streams, an unfinished block shows this instead of raw JSON. */
export function widgetPlaceholder(kind) {
  const what = { flashcards: 'flashcards', quiz: 'a quiz', chart: 'a chart', plot: 'a graph', timeline: 'a timeline', flow: 'a diagram' }[kind] || 'something';
  return h('div', 'widget building', h('span', 'shimmer', `Building ${what}…`));
}

/** An inline card: header (title, subtitle, replay), body, optional footer. Plays when seen. */
function card(kind, { title, subtitle, replay = false }, ...body) {
  const head = h('header', 'w-head', h('div', 'w-titles', title ? h('h4', 'w-title', title) : null, subtitle ? h('span', 'w-sub', subtitle) : null));
  const box = h('section', `widget w-${kind}`, head, ...body);
  box.setAttribute('aria-label', title || kind);
  if (replay) head.append(btn('w-replay', '↻', () => play(box, true), 'Replay animation'));
  queueMicrotask(() => watch(box));
  return box;
}

// Start the draw-in when the widget first scrolls into view (not all at once in a long chat).
let seen = null;
function watch(box) {
  if (!('IntersectionObserver' in globalThis)) { play(box); return; }
  // Backup for pages that are not painting frames (the observer only reports on painted frames):
  // a widget that is already on screen a moment later starts anyway.
  setTimeout(() => {
    const r = box.getBoundingClientRect();
    if (!box.classList.contains('play') && box.isConnected && r.bottom > 0 && r.top < innerHeight) play(box);
  }, 800);
  seen ??= new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { play(e.target); seen.unobserve(e.target); }
  }, { threshold: 0.25 });
  seen.observe(box);
}
function play(box, again = false) {
  if (again) { box.classList.remove('play'); void box.offsetWidth; } // restart CSS animations
  box.classList.add('play');
}

// ── Flashcards: a carousel of flip cards ────────────────────────────
function flashcards(data) {
  const all = (Array.isArray(data) ? data : data.cards || []).slice(0, LIMITS.cards)
    .map((c) => ({ front: str(c.front ?? c.q ?? c.term), back: str(c.back ?? c.a ?? c.definition) }))
    .filter((c) => c.front && c.back);
  if (!all.length) return null;
  let deck = [...all], i = 0, flipped = false;
  const learning = new Set();
  const front = h('div', 'fc-face fc-front'), back = h('div', 'fc-face fc-back');
  const face = btn('fc-card', '', () => flip(), 'Flip card');
  face.append(h('div', 'fc-inner', front, back));
  const count = h('span', 'fc-count');
  const dots = h('div', 'fc-dots');
  const rate = h('div', 'fc-rate', btn('pill ghost', 'Still learning', () => mark(false)), btn('pill primary', 'Know it', () => mark(true)));
  const done = h('div', 'fc-done');
  const nav = h('div', 'w-foot',
    btn('w-nav', '‹', () => go(-1), 'Previous card'), count, btn('w-nav', '›', () => go(1), 'Next card'),
    h('span', 'w-spacer'), btn('pill ghost small', 'Shuffle', () => { deck = shuffle(deck); i = 0; show(); }));
  const flip = () => { flipped = !flipped; face.classList.toggle('flipped', flipped); face.setAttribute('aria-label', flipped ? 'Show front' : 'Flip card'); };
  const go = (d) => { i = (i + d + deck.length) % deck.length; show(); };
  const mark = (known) => {
    if (known) learning.delete(deck[i]); else learning.add(deck[i]);
    if (i < deck.length - 1) { i++; show(); return; }
    fill(done,
      h('strong', '', learning.size ? `${deck.length - learning.size} of ${deck.length} known.` : `All ${deck.length} known.`),
      learning.size ? btn('pill primary small', `Review ${learning.size} still learning`, () => { deck = [...learning]; learning.clear(); i = 0; fill(done); show(); }) : null,
      btn('pill ghost small', 'Start over', () => { deck = [...all]; learning.clear(); i = 0; fill(done); show(); }));
  };
  const show = () => {
    flipped = false; face.classList.remove('flipped');
    front.replaceChildren(mathText(deck[i].front)); back.replaceChildren(mathText(deck[i].back));
    count.textContent = `${i + 1} / ${deck.length}`;
    // Carousel dots (up to 24); longer decks rely on the counter.
    fill(dots, ...(deck.length <= 24 ? deck.map((_, k) => h('span', `dot${k === i ? ' on' : ''}${learning.has(deck[k]) ? ' learning' : ''}`)) : []));
  };
  face.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { go(1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { go(-1); e.preventDefault(); }
  });
  show();
  return card('flashcards', { title: str(data.title, 120) || 'Flashcards', subtitle: `${all.length} card${all.length === 1 ? '' : 's'} · click or Space to flip` },
    face, dots, rate, done, nav);
}

// ── Quiz: one question at a time, with a progress bar and a score ring ──
function quiz(data) {
  const qs = (Array.isArray(data) ? data : data.questions || []).slice(0, LIMITS.questions).map((q) => {
    const choices = (q.choices || q.options || []).slice(0, LIMITS.choices).map((c) => str(c, 240));
    const answer = Number.isInteger(q.answer) ? q.answer : choices.findIndex((c) => c === str(q.answer, 240));
    return { q: str(q.q ?? q.question), choices, answer, explain: str(q.explain ?? q.explanation) };
  }).filter((q) => q.q && q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length);
  if (!qs.length) return null;
  const answered = new Map(); // question index -> chosen index
  let order = qs.map((_, n) => n), pos = 0;
  const bar = h('div', 'qz-bar', h('span', 'qz-fill'));
  const stage = h('div', 'qz-stage');
  const foot = h('div', 'w-foot');
  const sub = h('span', 'w-sub');
  const right = () => [...answered].filter(([n, k]) => qs[n].answer === k).length;
  const progress = () => {
    const done = order.filter((n) => answered.has(n)).length;
    bar.firstChild.style.width = `${(done / order.length) * 100}%`;
    sub.textContent = `${right()} correct · ${answered.size} of ${qs.length} answered`;
  };
  const ask = () => {
    if (pos >= order.length) return finish();
    const n = order[pos], q = qs[n];
    const feedback = h('p', 'qz-feedback');
    const next = btn('pill primary small', pos === order.length - 1 ? 'See results' : 'Next', () => { pos++; ask(); });
    next.hidden = true;
    const opts = q.choices.map((c, k) => {
      const b = btn('qz-choice', '', () => choose(k));
      b.append(h('span', 'qz-key', String.fromCharCode(65 + k)), h('span', 'qz-label', mathText(c)));
      return stagger(b, k);
    });
    const choose = (k) => {
      if (answered.has(n)) return;
      answered.set(n, k);
      opts.forEach((b, j) => {
        b.disabled = true;
        if (j === q.answer) b.classList.add('right');
        if (j === k && k !== q.answer) b.classList.add('wrong');
      });
      const ok = k === q.answer;
      feedback.className = `qz-feedback ${ok ? 'ok' : 'no'}`;
      feedback.replaceChildren(mathText(`${ok ? 'Correct.' : `Not quite: it is “${q.choices[q.answer]}”.`}${q.explain ? ` ${q.explain}` : ''}`));
      next.hidden = false; next.focus();
      progress();
    };
    fill(stage, h('p', 'qz-count', `Question ${pos + 1} of ${order.length}`), h('p', 'qz-text', mathText(q.q)), h('div', 'qz-choices', ...opts), feedback);
    fill(foot, h('span', 'w-spacer'), next);
    play(stage, true);
  };
  const finish = () => {
    const score = right(), total = qs.length, missed = qs.map((_, n) => n).filter((n) => answered.get(n) !== qs[n].answer);
    const ring = svg('svg', { viewBox: '0 0 80 80', class: 'qz-ring', role: 'img', 'aria-label': `${score} of ${total} correct` });
    ring.append(svg('circle', { cx: 40, cy: 40, r: 32, class: 'track' }),
      svg('circle', { cx: 40, cy: 40, r: 32, class: 'value', pathLength: 1, style: `--v:${score / total}` }));
    const num = svg('text', { x: 40, y: 45, 'text-anchor': 'middle', class: 'qz-ring-num' }); num.textContent = `${score}/${total}`; ring.append(num);
    fill(stage, h('div', 'qz-result', ring, h('div', '', h('strong', '', score === total ? 'Perfect score.' : `${score} of ${total} correct`),
      h('span', 'w-sub', missed.length ? `${missed.length} to review` : 'Nothing to review'))));
    fill(foot, missed.length ? btn('pill primary small', `Review ${missed.length} missed`, () => { for (const n of missed) answered.delete(n); order = missed; pos = 0; ask(); }) : null,
      h('span', 'w-spacer'), btn('pill ghost small', 'Retry all', () => { answered.clear(); order = qs.map((_, n) => n); pos = 0; ask(); }));
    play(stage, true);
  };
  ask(); progress();
  return card('quiz', { title: str(data.title, 120) || 'Quiz', subtitle: '' }, bar, stage, foot, h('div', 'qz-sub', sub));
}

// ── Chart: bar or line, drawn Manim-style ───────────────────────────
function chart(data) {
  const labels = (data.labels || []).slice(0, LIMITS.points).map((l) => str(l, 40));
  const series = (data.series || (data.values ? [{ name: data.name || '', values: data.values }] : [])).slice(0, LIMITS.series)
    .map((s) => ({ name: str(s.name, 40), values: (s.values || []).slice(0, labels.length).map(Number) }))
    .filter((s) => s.values.length && s.values.every(Number.isFinite));
  if (!labels.length || !series.length) return null;
  const type = data.type === 'line' ? 'line' : 'bar';
  const W = 280, H = 170, L = 34, B = 24, T = 10, R = 8;
  const all = series.flatMap((s) => s.values);
  const [min, max] = niceRange(Math.min(0, ...all), Math.max(0, ...all));
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const step = (W - L - R) / labels.length;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'w-svg', role: 'img', 'aria-label': `${type} chart: ${str(data.title, 80)}` });
  axes(root, { L, R, T, B, W, H, ticks: ticks(min, max).map((v) => [y(v), fmt(v)]), zero: y(0) });
  series.forEach((s, si) => {
    if (type === 'bar') {
      const bw = (step * 0.72) / series.length;
      s.values.forEach((v, k) => {
        const r = svg('rect', { x: L + k * step + step * 0.14 + si * bw, y: Math.min(y(v), y(0)), width: Math.max(1, bw - 1.5), height: Math.max(1, Math.abs(y(v) - y(0))), rx: 2, class: `bar c${si}` });
        stagger(r, k + si * 2);
        tip(r, `${labels[k]}${s.name ? ` · ${s.name}` : ''}: ${fmt(v)}`);
        root.append(r);
      });
    } else {
      const pts = s.values.map((v, k) => [L + k * step + step / 2, y(v)]);
      root.append(stagger(svg('polyline', { points: pts.map((p) => p.join(',')).join(' '), class: `curve c${si}`, pathLength: 1 }), si));
      pts.forEach(([cx, cy], k) => { const c = svg('circle', { cx, cy, r: 3, class: `dot c${si}` }); stagger(c, k); tip(c, `${labels[k]}: ${fmt(s.values[k])}`); root.append(c); });
    }
  });
  const every = Math.ceil(labels.length / 7);
  labels.forEach((l, k) => { if (k % every) return; const t = svg('text', { x: L + k * step + step / 2, y: H - B + 14, class: 'tick-label write', 'text-anchor': 'middle' }); t.textContent = l.length > 8 ? `${l.slice(0, 7)}…` : l; root.append(stagger(t, k)); });
  return card('chart', { title: str(data.title, 120), subtitle: str(data.caption ?? data.subtitle, 160), replay: true }, root, legend(series.map((s) => s.name)));
}

// ── Plot: y = f(x) curves on axes, 3Blue1Brown-style ────────────────
function plot(data) {
  const fns = (data.functions || (data.expr ? [{ expr: data.expr, label: data.label }] : [])).slice(0, LIMITS.fns)
    .map((f) => ({ label: str(f.label ?? f.expr, 40), fn: compile(str(f.expr ?? f, LIMITS.expr)) })).filter((f) => f.fn);
  const marks = (data.points || []).slice(0, LIMITS.marks).map((p) => ({ x: Number(p.x), y: Number(p.y), label: str(p.label, 30) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!fns.length && !marks.length) return null;
  let [x0, x1] = Array.isArray(data.x) ? data.x.map(Number) : [-5, 5];
  if (!(Number.isFinite(x0) && Number.isFinite(x1) && x1 > x0)) [x0, x1] = [-5, 5];
  const N = 240;
  const samples = fns.map((f) => Array.from({ length: N + 1 }, (_, k) => { const x = x0 + ((x1 - x0) * k) / N; let v; try { v = f.fn(x); } catch { v = NaN; } return [x, v]; }));
  let [y0, y1] = Array.isArray(data.y) ? data.y.map(Number) : [NaN, NaN];
  if (!(Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0)) {
    // Auto range from the middle 90% of values, so asymptotes (tan, 1/x) do not flatten everything.
    const vals = [...samples.flat().map(([, v]) => v), ...marks.map((p) => p.y)].filter(Number.isFinite).sort((a, b) => a - b);
    if (!vals.length) return null;
    const lo = vals[Math.floor(vals.length * 0.05)], hi = vals[Math.ceil(vals.length * 0.95) - 1];
    [y0, y1] = niceRange(Math.min(lo, 0), Math.max(hi, 0));
  }
  const W = 280, H = 190, L = 30, R = 10, T = 10, B = 22;
  const sx = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R), sy = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'w-svg plot', role: 'img', 'aria-label': `Graph of ${fns.map((f) => f.label).join(', ')}` });
  // Background grid, then axes through the origin where it is in view (Manim's NumberPlane feel).
  for (const v of ticks(x0, x1)) root.append(svg('line', { x1: sx(v), x2: sx(v), y1: T, y2: H - B, class: 'grid' }));
  for (const v of ticks(y0, y1)) root.append(svg('line', { x1: L, x2: W - R, y1: sy(v), y2: sy(v), class: 'grid' }));
  const ax = Math.min(Math.max(sy(0), T), H - B), ay = Math.min(Math.max(sx(0), L), W - R);
  root.append(svg('line', { x1: L, x2: W - R, y1: ax, y2: ax, class: 'axis-line', pathLength: 1 }), svg('line', { x1: ay, x2: ay, y1: H - B, y2: T, class: 'axis-line', pathLength: 1 }));
  for (const v of ticks(x0, x1)) if (Math.abs(v) > 1e-9) { const t = svg('text', { x: sx(v), y: Math.min(ax + 12, H - 6), class: 'tick-label write', 'text-anchor': 'middle' }); t.textContent = fmt(v); root.append(t); }
  for (const v of ticks(y0, y1)) if (Math.abs(v) > 1e-9) { const t = svg('text', { x: Math.max(ay - 4, 14), y: sy(v) + 3, class: 'tick-label write', 'text-anchor': 'end' }); t.textContent = fmt(v); root.append(t); }
  samples.forEach((pts, fi) => {
    // Break the path at gaps and jumps (asymptotes) instead of drawing vertical lines through them.
    let d = '', pen = false, prev = null;
    for (const [x, v] of pts) {
      const ok = Number.isFinite(v) && v > y0 - (y1 - y0) * 2 && v < y1 + (y1 - y0) * 2;
      const jump = prev !== null && Math.abs(v - prev) > (y1 - y0) * 1.5;
      if (!ok || jump) pen = false;
      if (ok) { d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(Math.max(Math.min(v, y1 + (y1 - y0)), y0 - (y1 - y0))).toFixed(1)}`; pen = true; }
      prev = ok ? v : null;
    }
    if (d) root.append(stagger(svg('path', { d, class: `curve c${fi}`, pathLength: 1 }), fi));
  });
  const clip = svg('clipPath', { id: `clip${Math.random().toString(36).slice(2)}` });
  clip.append(svg('rect', { x: L, y: T, width: W - L - R, height: H - T - B }));
  root.prepend(clip);
  root.querySelectorAll('path.curve').forEach((p) => p.setAttribute('clip-path', `url(#${clip.id})`));
  marks.forEach((p, k) => {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return;
    root.append(stagger(svg('circle', { cx: sx(p.x), cy: sy(p.y), r: 3.5, class: 'dot mark' }), k + 3));
    if (p.label) { const t = svg('text', { x: sx(p.x) + 6, y: sy(p.y) - 6, class: 'point-label write' }); t.textContent = p.label; root.append(stagger(t, k + 4)); }
  });
  return card('plot', { title: str(data.title, 120), subtitle: str(data.caption ?? data.subtitle, 160), replay: true }, root, legend(fns.map((f) => f.label), true));
}

// ── Timeline: the line draws down, events pop in turn ───────────────
function timeline(data) {
  const items = (Array.isArray(data) ? data : data.items || data.events || []).slice(0, LIMITS.items)
    .map((e) => ({ when: str(e.when ?? e.date ?? e.time, 60), what: str(e.what ?? e.title ?? e.event, 160), detail: str(e.detail ?? e.description) }))
    .filter((e) => e.what);
  if (!items.length) return null;
  return card('timeline', { title: str(data.title, 120), subtitle: `${items.length} event${items.length === 1 ? '' : 's'}`, replay: true },
    h('ol', 'tl-list', ...items.map((e, k) => stagger(h('li', `tl-item c${k % 5}`, h('span', 'tl-when', e.when), h('strong', 'tl-what', mathText(e.what)), e.detail ? h('span', 'tl-detail', mathText(e.detail)) : null), k))));
}

// ── Flow: steps appear one after another, joined by arrows that draw in ──
function flow(data) {
  const steps = (Array.isArray(data) ? data : data.steps || data.nodes || []).slice(0, LIMITS.items)
    .map((s) => (typeof s === 'string' ? { label: str(s, 160) } : { label: str(s.label ?? s.title ?? s.step, 160), detail: str(s.detail ?? s.note) }))
    .filter((s) => s.label);
  if (!steps.length) return null;
  const parts = [];
  steps.forEach((s, k) => {
    if (k) {
      const arrow = svg('svg', { viewBox: '0 0 20 26', class: 'flow-arrow', 'aria-hidden': 'true' });
      arrow.append(svg('path', { d: 'M10 1 V21', class: 'draw', pathLength: 1 }), svg('path', { d: 'M4.5 16 L10 22 L15.5 16', class: 'draw head', pathLength: 1 }));
      parts.push(stagger(h('div', 'flow-link', arrow), k * 2 - 1));
    }
    parts.push(stagger(h('div', `flow-node c${k % 5}`, h('span', 'flow-n', String(k + 1)), h('span', 'flow-text', h('strong', '', mathText(s.label)), s.detail ? h('span', 'flow-detail', mathText(s.detail)) : null)), k * 2));
  });
  return card('flow', { title: str(data.title, 120), subtitle: `${steps.length} step${steps.length === 1 ? '' : 's'}`, replay: true }, h('div', 'flow-list', ...parts));
}

// ── Shared drawing helpers ──────────────────────────────────────────
function axes(root, { L, R, T, B, W, H, ticks: tk, zero }) {
  for (const [yy, label] of tk) {
    root.append(svg('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'grid' }));
    const t = svg('text', { x: L - 5, y: yy + 3, class: 'tick-label write', 'text-anchor': 'end' }); t.textContent = label; root.append(t);
  }
  root.append(svg('line', { x1: L, x2: W - R, y1: zero, y2: zero, class: 'axis-line', pathLength: 1 }),
    svg('line', { x1: L, x2: L, y1: H - B, y2: T, class: 'axis-line', pathLength: 1 }));
}
function legend(names, always = false) {
  const named = names.map((n, i) => [n, i]).filter(([n]) => n);
  if (!named.length || (named.length < 2 && !always)) return null;
  return h('div', 'w-legend', ...named.map(([n, i]) => h('span', `key c${i}`, n)));
}
function tip(el, text) { const t = svg('title'); t.textContent = text; el.append(t); }
/** Round a range out to friendly numbers (0–60 rather than 0–57.3). */
function niceRange(lo, hi) {
  if (lo === hi) { lo -= 1; hi += 1; }
  const step = niceStep((hi - lo) / 4);
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(Math.abs(raw) || 1)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
function ticks(lo, hi) {
  const step = niceStep((hi - lo) / 4), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9 && out.length < 12; v += step) out.push(Math.round(v / step) * step);
  return out;
}
function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/**
 * A small, safe math compiler for plot formulas: numbers, x, pi, e, + - * / ^, parentheses,
 * implicit multiplication (2x, 3(x+1), x sin(x)) and a fixed list of Math functions. Builds a
 * closure tree; never uses eval or Function. Returns null for anything it does not understand.
 */
export function compile(src) {
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign };
  const CONST = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };
  const text = String(src || '').replace(/^\s*y\s*=\s*/i, '').replace(/\*\*/g, '^').replace(/π/g, 'pi').replace(/·|×/g, '*').replace(/−/g, '-');
  if (!text || text.length > LIMITS.expr) return null;
  const toks = text.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z_][a-z0-9_]*|[-+*/^(),]|\S/gi) || [];
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  const startsAtom = (t) => t !== undefined && (/^[\d.]/.test(t) || /^[a-z_]/i.test(t) || t === '(');
  function expr() { let a = term(); while (peek() === '+' || peek() === '-') { const op = take(), b = term(), l = a; a = op === '+' ? (x) => l(x) + b(x) : (x) => l(x) - b(x); } return a; }
  function term() {
    let a = unary();
    for (;;) {
      if (peek() === '*' || peek() === '/') { const op = take(), b = unary(), l = a; a = op === '*' ? (x) => l(x) * b(x) : (x) => l(x) / b(x); } else if (startsAtom(peek())) { const b = power(), l = a; a = (x) => l(x) * b(x); } // implicit ×
      else return a;
    }
  }
  function unary() { if (peek() === '-') { take(); const a = unary(); return (x) => -a(x); } if (peek() === '+') { take(); return unary(); } return power(); }
  function power() { const base = atom(); if (peek() === '^') { take(); const ex = unary(); return (x) => base(x) ** ex(x); } return base; }
  function atom() {
    const t = take();
    if (t === undefined) throw new Error('end');
    if (t === '(') { const a = expr(); if (take() !== ')') throw new Error(')'); return a; }
    if (/^[\d.]/.test(t)) { const v = Number(t); if (!Number.isFinite(v)) throw new Error('num'); return () => v; }
    const name = t.toLowerCase();
    if (name === 'x') return (x) => x;
    // Own properties only: inherited names such as constructor or __proto__ are not functions here.
    if (Object.hasOwn(CONST, name)) { const v = CONST[name]; return () => v; }
    if (Object.hasOwn(FN, name)) { const f = FN[name]; const arg = peek() === '(' ? atom() : power(); return (x) => f(arg(x)); }
    if (name === 'min' || name === 'max' || name === 'pow') {
      if (take() !== '(') throw new Error('(');
      const a = expr(); if (take() !== ',') throw new Error(','); const b = expr(); if (take() !== ')') throw new Error(')');
      const f = name === 'pow' ? Math.pow : Math[name];
      return (x) => f(a(x), b(x));
    }
    throw new Error(`unknown ${t}`);
  }
  try {
    const f = expr();
    if (i !== toks.length) return null;
    if (typeof f(1) !== 'number') return null; // must evaluate to a number without throwing
    return f;
  } catch { return null; }
}
