// Exercises page.js in a real browser (layout matters). Serve extension/ over HTTP and open
// test/fixture.html; results appear in #results and the title becomes ALL PASS or FAILURES.
import { snapshotPage, describeRef, clickRef, typeRef, selectRef, readText, findOnPage, pointAt, hideWorking, canvasFetch } from '../page.js';

const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${detail}`}`);
const ref = (snap, pattern) => Number(snap.split('\n').find((l) => pattern.test(l))?.match(/^\[(\d+)\]/)?.[1]);

const snap = snapshotPage(14000);
check('heading listed', snap.includes('# Fixture'), snap);
check('hidden button skipped', !snap.includes('"Hidden"'), snap);
check('link children not double-counted', (snap.split('Visible text excerpt')[0].match(/Syllabus/g) || []).length === 1, snap);
check('password flagged', /password: never fill/.test(snap), snap);
const q = ref(snap, /input:text "Search"/), pw = ref(snap, /input:password/), term = ref(snap, /select "Term"/);
const submit = ref(snap, /button "Submit"/), more = ref(snap, /button "Show more"/);
check('refs found', [q, pw, term, submit, more].every(Number.isInteger), snap);
check('submit detected', describeRef(submit)?.submitsForm === true);
check('plain button not a submit', describeRef(more)?.submitsForm === false);
check('password refused', /Refused/.test(typeRef(pw, 'hunter2', false)) && document.getElementById('pw').value === '');
selectRef(term, 'Winter');
check('select by text', document.getElementById('term').value === 'w');
clickRef(more);
check('click', document.getElementById('out').textContent === 'clicked');
typeRef(q, 'otters', true);
check('type + submit', document.getElementById('out').textContent === 'submitted:otters', document.getElementById('out').textContent);
check('submitted exactly once', document.getElementById('submits').textContent === '1', document.getElementById('submits').textContent);
const shadowRef = ref(snap, /button "Shadow action"/);
check('shadow DOM button listed', Number.isInteger(shadowRef), snap);
clickRef(shadowRef);
check('shadow DOM button clicked by ref', document.getElementById('out').textContent === 'shadow clicked', document.getElementById('out').textContent);
const down = ref(snap, /button "Press down"/);
clickRef(down);
check('mousedown-only button responds', document.getElementById('out').textContent === 'pressed', document.getElementById('out').textContent);
check('ref injection is harmless', /No element/.test(clickRef('1"] , body, x[y="')));
const escape = await canvasFetch('/api/../login', 'GET');
check('Canvas tab mode stays under /api/', /stay under \/api/.test(escape?.error || ''), JSON.stringify(escape));
check('read_text', readText(5000).includes('Some reading text'));
check('stale ref', /No element/.test(clickRef(999)));
const found = findOnPage('syllabus', 10);
check('find returns a ref', /\[\d+\] a "Syllabus link" -> \/syllabus/.test(found), found);
check('find misses cleanly', /Nothing on this page matches/.test(findOnPage('zebra crossing', 10)));
const idled = await pointAt(null, 'looking');
check('cursor pops up idle', idled?.x > 0 && Boolean(document.getElementById('bayleaf-cursor')));
const moved = await pointAt(more, 'click');
const cursorHost = document.getElementById('bayleaf-cursor');
check('cursor shows and moves', moved?.x > 0 && Boolean(cursorHost));
check('cursor takes no space', cursorHost && cursorHost.getBoundingClientRect().width === 0);
hideWorking();
check('cursor removed with frame', !document.getElementById('bayleaf-cursor'));

document.title = results.every((r) => r.startsWith('PASS')) ? 'ALL PASS' : 'FAILURES';
document.body.insertAdjacentHTML('beforeend', `<pre id="results">${results.join('\n')}</pre>`);
