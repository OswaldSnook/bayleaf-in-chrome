// Study widgets in a real browser: render, interact, animate and stay safe. Open test/widgets.html
// over HTTP; the title becomes ALL PASS or FAILURES and the widgets stay on the page to look at.
import { renderMarkdown } from '../markdown.js';
import { compile } from '../widgets.js';
import { loadMath } from '../math.js';

const results = [];
// KaTeX loads lazily: nothing should have pulled it in yet.
const katexEarly = performance.getEntriesByType('resource').some((r) => /katex\.mjs/.test(r.name));
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${detail}`}`);
const out = document.getElementById('out');
const fence = (kind, obj) => `\`\`\`${kind}\n${typeof obj === 'string' ? obj : JSON.stringify(obj)}\n\`\`\``;
const add = (md) => { const box = document.createElement('div'); box.append(renderMarkdown(md)); out.append(box); return box; };
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const tick = () => new Promise((r) => setTimeout(r, 50));

// Flashcards: carousel, flip, rate, review pass
const fc = add(`Here are your cards:\n\n${fence('flashcards', { title: 'Terms', cards: [{ front: 'Mitochondria', back: 'Makes ATP' }, { front: 'Ribosome', back: 'Makes proteins' }, { front: '<img src=x onerror=alert(1)>', back: 'text only' }] })}`);
const face = fc.querySelector('.fc-card');
check('flashcards render with a header', face && fc.querySelector('.fc-front').textContent === 'Mitochondria' && /3 cards/.test(fc.querySelector('.w-sub').textContent));
check('carousel dots, current one marked', fc.querySelectorAll('.fc-dots .dot').length === 3 && fc.querySelector('.fc-dots .dot.on'));
click(face);
check('card flips', face.classList.contains('flipped'));
const [still, know] = fc.querySelectorAll('.fc-rate button');
click(know); click(still); click(know);
check('end of deck offers review', /2 of 3 known/.test(fc.querySelector('.fc-done').textContent), fc.querySelector('.fc-done').textContent);
click(fc.querySelector('.fc-done .primary'));
check('review pass has only the missed card', fc.querySelector('.fc-count').textContent === '1 / 1', fc.querySelector('.fc-count').textContent);
check('markup in data stays text', !document.querySelector('img[src="x"]'));

// Quiz: one question at a time, feedback, progress, score ring, review missed
const qz = add(fence('quiz', { questions: [
  { q: 'Which organelle makes ATP?', choices: ['Nucleus', 'Mitochondria', 'Ribosome', 'Golgi'], answer: 1, explain: 'Respiration.' },
  { q: '2 + 2?', choices: ['3', '4'], answer: 1 },
] }));
check('quiz shows one question with lettered choices', qz.querySelectorAll('.qz-text').length === 1 && qz.querySelector('.qz-key').textContent === 'A');
click(qz.querySelectorAll('.qz-choice')[1]);
check('right answer marked and explained', qz.querySelectorAll('.qz-choice')[1].classList.contains('right') && /Correct\. Respiration/.test(qz.querySelector('.qz-feedback').textContent));
check('progress bar moves', parseFloat(qz.querySelector('.qz-fill').style.width) === 50, qz.querySelector('.qz-fill').style.width);
click([...qz.querySelectorAll('.w-foot button')].find((b) => /Next/.test(b.textContent)));
check('next question', /2 \+ 2/.test(qz.querySelector('.qz-text').textContent));
click(qz.querySelectorAll('.qz-choice')[0]);
check('wrong answer marked, right one shown', qz.querySelectorAll('.qz-choice')[0].classList.contains('wrong') && qz.querySelectorAll('.qz-choice')[1].classList.contains('right'));
click([...qz.querySelectorAll('.w-foot button')].find((b) => /See results/.test(b.textContent)));
check('score ring with the score', qz.querySelector('.qz-ring') && /1\/2/.test(qz.querySelector('.qz-ring-num').textContent));
click([...qz.querySelectorAll('.w-foot button')].find((b) => /Review 1 missed/.test(b.textContent)));
check('review missed asks only the missed question', /2 \+ 2/.test(qz.querySelector('.qz-text').textContent) && /of 1/.test(qz.querySelector('.qz-count').textContent));
check('answer given as text works too', add(fence('quiz', [{ q: 'Sky?', choices: ['Blue', 'Green'], answer: 'Blue' }])).querySelectorAll('.qz-choice').length === 2);

// Chart and plot
const ch = add(fence('chart', { title: 'Enrollment', type: 'bar', labels: ['2022', '2023', '2024'], series: [{ name: 'A', values: [1, 2, 3] }, { name: 'B', values: [3, 2, 1] }] }));
check('bar chart draws a bar per value, Manim colours', ch.querySelectorAll('rect.bar').length === 6 && ch.querySelector('rect.bar.c1'));
check('nice axis range', [...ch.querySelectorAll('.tick-label')].some((t) => t.textContent === '4') || [...ch.querySelectorAll('.tick-label')].some((t) => t.textContent === '3'));
check('line chart draws a curve', add(fence('chart', { type: 'line', labels: ['a', 'b'], series: [{ values: [5, 9] }] })).querySelectorAll('polyline.curve').length === 1);
check('chart rejects non-numbers', add(fence('chart', { labels: ['a'], series: [{ values: ['x'] }] })).querySelector('pre'));
const pl = add(fence('plot', { title: 'Waves', x: [-6.28, 6.28], functions: [{ expr: 'sin(x)', label: 'sin x' }, { expr: '0.5x', label: 'x/2' }], points: [{ x: 0, y: 0, label: 'origin' }] }));
check('plot draws each function and the marked point', pl.querySelectorAll('path.curve').length === 2 && pl.querySelector('.point-label')?.textContent === 'origin');
check('plot breaks at asymptotes', (add(fence('plot', { functions: ['tan(x)'] })).querySelector('path.curve')?.getAttribute('d').match(/M/g) || []).length > 1);
check('plot refuses code', add(fence('plot', { functions: [{ expr: 'alert(1)' }] })).querySelector('pre'));
check('formula parser', compile('sin(x)^2 + cos(x)^2')(0.7).toFixed(6) === '1.000000' && compile('2x+1')(2) === 5 && ['constructor', 'toString', '__proto__', 'constructor(x)', 'alert(1)', 'x.y'].every((e) => compile(e) === null));

// Timeline and flow
check('timeline', add(fence('timeline', { items: [{ when: '1965', what: 'Opens' }, { when: '2026', what: 'Now' }] })).querySelectorAll('.tl-item').length === 2);
const fl = add(fence('flow', { steps: ['Read', { label: 'Summarize', detail: 'in your words' }, 'Quiz'] }));
check('flow nodes joined by drawn arrows', fl.querySelectorAll('.flow-node').length === 3 && fl.querySelectorAll('.flow-arrow').length === 2);

// Motion: plays when visible, replays on demand
ch.scrollIntoView({ block: 'center' });
await new Promise((r) => setTimeout(r, 1000));
check('widgets in view start playing', ch.querySelector('.widget').classList.contains('play') || !('IntersectionObserver' in window), 'chart not playing');
const rb = pl.querySelector('.w-replay');
click(rb); await tick();
check('replay restarts the animation', pl.querySelector('.widget').classList.contains('play'));


// Streaming: the same per-answer cache returns the same widget node, state intact
{
  const nodes = new Map();
  const md = `Cards:\n\n${fence('flashcards', { cards: [{ front: 'A', back: 'B' }, { front: 'C', back: 'D' }] })}\n\nMore text…`;
  const first = renderMarkdown(md, nodes).querySelector('.w-flashcards');
  first.querySelector('.fc-card').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const second = renderMarkdown(`${md} and more`, nodes).querySelector('.w-flashcards');
  check('streamed re-render reuses the widget, keeping its state', first === second && second.querySelector('.fc-card').classList.contains('flipped'));
  const twice = renderMarkdown('\\(x\\) and again \\(x\\)', new Map());
  check('the same formula twice gets two nodes', twice.querySelectorAll('.math-inline').length === 2);
}

// Code blocks: header, copy, colours, exact text, markup stays text
{
  const py = 'def area(r):\n    # circle\n    return 3.14 * r ** 2  # "pi"\nprint(area(2), "<script>alert(1)</script>")';
  const cb = add('```python\n' + py + '\n```');
  check('code block header with language and Copy', cb.querySelector('.code-lang')?.textContent === 'python' && /Copy/.test(cb.querySelector('.code-copy')?.textContent));
  check('code text is exactly the source', cb.querySelector('pre code').textContent === py);
  check('keywords, strings, numbers and comments coloured', ['tok-keyword', 'tok-string', 'tok-number', 'tok-comment'].every((c) => cb.querySelector(`.${c}`)));
  check('markup in code stays text', !document.querySelector('script:not([type]):not([src])') && /<script>/.test(cb.textContent));
  check('plain output is not coloured', !add('```text\nif x then 1\n```').querySelector('[class^=tok-]'));
}

// Maths (KaTeX): loaded on demand, then delimiters, multi-line display, currency, safety, widgets, width
check('KaTeX not loaded at start', !katexEarly);
await loadMath();
const mx = add(['From the problem, solve \\(2\\sin^2 x-3\\sin x+1=0\\) for \\(x\\in[0,2\\pi)\\).',
  'Let \\(u=\\sin x\\):', '', '\\[ 2u^2-3u+1=(2u-1)(u-1)=0 \\]', '',
  '- \\(\\sin x=\\frac12:\\quad x=\\frac{\\pi}{6},\\frac{5\\pi}{6}\\)', '',
  '\\[', '\\boxed{x=\\frac{\\pi}{6},\\ \\frac{\\pi}{2},\\ \\frac{5\\pi}{6}}', '\\]', '',
  'Also $E=mc^2$ and $$\\int_0^1 x^2\\,dx=\\tfrac13$$ but it costs $5 and $10 today.'].join('\n'));
const annotations = () => [...mx.querySelectorAll('annotation')].map((a) => a.textContent).join(' ');
check('inline \\( \\) maths renders', mx.querySelectorAll('.math-inline .katex').length >= 4, mx.querySelectorAll('.math-inline').length);
check('display \\[ \\] maths renders', mx.querySelectorAll('.math-block .katex-display').length >= 2, mx.querySelectorAll('.math-block').length);
check('multi-line \\[ … \\] with \\boxed', /\\boxed/.test(annotations()), annotations().slice(0, 80));
check('$…$ and $$…$$ render', /E=mc\^2/.test(annotations()) && /int_0\^1/.test(annotations()));
check('currency stays text', /costs \$5 and \$10 today/.test(mx.textContent.replace(/\s+/g, ' ')), mx.textContent.slice(-60));
const looseText = [...mx.querySelectorAll('p, li')].map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')).join(' ');
check('no raw delimiters left', !/\\\(|\\\[|\\frac/.test(looseText), looseText.slice(0, 80));
check('maths has MathML for screen readers', mx.querySelector('.katex-mathml math'));
const evil = add('Click \\(\\href{https://evil.example}{\\text{here}}\\) or \\(\\htmlClass{x}{y}\\) or \\(\\url{https://evil.example}\\)');
check('\\href, \\url and \\htmlClass make no links or classes', !evil.querySelector('a') && !evil.querySelector('.x'));
const t0 = performance.now();
add('\\(\\def\\a{\\b\\b}\\def\\b{\\c\\c}\\def\\c{\\d\\d}\\def\\d{\\e\\e}\\def\\e{\\f\\f}\\def\\f{xx}\\a\\a\\a\\a\\a\\a\\a\\a\\a\\a\\)');
check('macro bomb is capped quickly', performance.now() - t0 < 500, `${Math.round(performance.now() - t0)}ms`);
check('broken TeX shows as text, no throw', add('\\(\\frac{1}{\\)').textContent.length > 0);
const qm = add(fence('quiz', { questions: [{ q: 'Solve \\(x^2=4\\) for \\(x>0\\).', choices: ['\\(x=2\\)', '\\(x=-2\\)'], answer: 0, explain: 'Since \\(\\sqrt4=2\\).' }] }));
check('maths inside quiz questions and choices', qm.querySelectorAll('.qz-text .katex').length === 2 && qm.querySelectorAll('.qz-choice .katex').length === 2);
add(`\\[ ${'a+'.repeat(120)}b \\]`); // a very wide formula, for the width check below
// Safety and fallbacks
check('broken JSON shows as code', add(fence('quiz', '{"questions": [')).querySelector('pre'));
check('unknown kind shows as code', add(fence('python', 'print(1)')).querySelector('pre'));
check('unfinished block shows a placeholder while streaming', /Building flashcards/.test(add('```flashcards\n{"cards": [').textContent));
check('caps: at most 60 cards', add(fence('flashcards', { cards: Array.from({ length: 80 }, (_, i) => ({ front: `f${i}`, back: 'b' })) })).querySelector('.fc-count').textContent === '1 / 60');
check('no stray "null" text', !/null/.test(out.textContent.replace(/{[^}]*}/g, '')), out.textContent.match(/.{20}null.{10}/)?.[0]);
check('no inline handlers anywhere', ![...out.querySelectorAll('*')].some((el) => [...el.attributes].some((a) => /^on/i.test(a.name))));
check('nothing wider than the panel', document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1, `${document.documentElement.scrollWidth}`);

{ // quotes and italics (a transcript quote came out as raw "> ..." and *hope*)
  const q = add('At **[9:28]**, she says:\n\n> "...assuming just hoping that\n> something can be *recycled*."\n\nYou *hope* it is; snake_case_name and 2 * 3 * 4 stay as they are.');
  const bq = q.querySelector('blockquote');
  check('> lines become one blockquote', bq && /assuming just hoping that something/.test(bq.textContent) && !bq.textContent.includes('>'), q.innerHTML.slice(0, 200));
  check('*italic* inside and outside quotes', bq?.querySelector('em')?.textContent === 'recycled' && [...q.querySelectorAll('p > em')].some((e) => e.textContent === 'hope'));
  check('snake_case and arithmetic stars are left alone', /snake_case_name and 2 \* 3 \* 4/.test(q.textContent) && q.querySelectorAll('em').length === 2, q.innerHTML);
}
document.title = results.every((r) => r.startsWith('PASS')) ? 'ALL PASS' : 'FAILURES';
const pre = document.createElement('pre');
pre.id = 'results';
pre.textContent = results.join('\n');
document.body.prepend(pre);
