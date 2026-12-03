// Node unit checks for logic that needs no browser: `node extension/test/unit.mjs`.
import assert from 'node:assert/strict';
import { prettyModel, CURATED, DEFAULT_MODEL } from '../models.js';
import { compact } from '../agent.js';

// Short model names
assert.equal(prettyModel('openrouter:deepseek/deepseek-v4.1-flash-1017'), 'DeepSeek V4.1 Flash');
assert.equal(prettyModel('openrouter:z-ai/glm-5.3-flash'), 'GLM 5.3 Flash');
assert.equal(prettyModel('openrouter:xiaomi/mimo-v2.6-flash-mopd'), 'MiMo V2.6 Flash MoPD');
assert.equal(prettyModel('openrouter:meta-llama/llama-4.2-70b-instruct'), 'Llama 4.2 70B Instruct');
assert.equal(prettyModel('openrouter:acme/qwen3.8-27b-2507'), 'Qwen 3.8 27B'); // uncurated path, date dropped
assert.equal(CURATED[0].id, DEFAULT_MODEL);

// History compaction keeps the newest three tool results whole and one screenshot
const big = 'x'.repeat(5000);
const h = [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }];
for (let i = 0; i < 6; i++) h.push({ role: 'tool', tool_call_id: `c${i}`, content: big });
h.push({ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:a' } }] });
h.push({ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:b' } }] });
compact(h);
const tools = h.filter((m) => m.role === 'tool');
assert.deepEqual(tools.map((m) => m.content.length > 4000), [false, false, false, true, true, true]);
assert.ok(tools[0].content.endsWith('(older result trimmed)'));
assert.equal(h.at(-2).content, '(earlier screenshot omitted)');
assert.ok(Array.isArray(h.at(-1).content));
assert.equal(h.filter((m) => m.role === 'tool').length, 6, 'tool messages are trimmed, never dropped');
// An older user prompt with attached images keeps its words when the images are dropped
const h2 = [{ role: 'user', content: [{ type: 'text', text: 'compare these' }, { type: 'image_url', image_url: { url: 'data:x' } }] },
  { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:y' } }] }];
compact(h2);
assert.equal(h2[0].content, 'compare these\n(earlier images omitted)');

// Canvas: hosts, same-origin URLs, pagination never points off-host
const { allowedCanvasHost, canvasUrl, canvasResult, canvasDirect } = await import('../canvas.js');
assert.ok(allowedCanvasHost('canvas.ucsc.edu'));
assert.ok(allowedCanvasHost('ucsc.instructure.com'));
for (const bad of ['evil.com', 'canvas.ucsc.edu.evil.com', 'instructure.com.evil.com', 'a.b.instructure.com', '', 'canvas.ucsc.edu:8443']) {
  assert.ok(!allowedCanvasHost(bad), bad);
}
assert.equal(canvasUrl('canvas.ucsc.edu', 'courses?per_page=5').href, 'https://canvas.ucsc.edu/api/v1/courses?per_page=5');
assert.equal(canvasUrl('canvas.ucsc.edu', '/api/v1/users/self').href, 'https://canvas.ucsc.edu/api/v1/users/self');
assert.equal(canvasUrl('canvas.ucsc.edu', '//evil.com/x').host, 'canvas.ucsc.edu');
assert.throws(() => canvasUrl('canvas.ucsc.edu', '/api/../login'), /stay under \/api/);
assert.throws(() => canvasUrl('evil.com', 'courses'), /not allowed/);
assert.equal(canvasUrl('canvas.ucsc.edu', 'https://evil.com/api/v1/x').host, 'canvas.ucsc.edu'); // absolute URLs become paths on Canvas
const fake = (link, body = 'while(1);[1]') => new Response(body, { headers: link ? { Link: link } : {} });
assert.equal((await canvasResult(fake('<https://canvas.ucsc.edu/api/v1/courses?page=2>; rel="next"'), 'https://canvas.ucsc.edu')).next, '/api/v1/courses?page=2');
assert.equal((await canvasResult(fake('<https://evil.com/api/v1/x?page=2>; rel="next"'), 'https://canvas.ucsc.edu')).next, null);
assert.equal((await canvasResult(fake(null), 'https://canvas.ucsc.edu')).body, '[1]');
// Background mode never writes directly (needs CSRF from a tab); tab mode never calls directly
assert.equal(await canvasDirect({ canvasMode: 'background', canvasHost: 'canvas.ucsc.edu' }, 'courses/1', 'POST', {}), null);
assert.equal(await canvasDirect({ canvasMode: 'tab', canvasHost: 'canvas.ucsc.edu' }, 'courses'), null);
await assert.rejects(canvasDirect({ canvasMode: 'token', canvasHost: 'canvas.ucsc.edu', canvasToken: '' }, 'courses'), /No Canvas access token/);
// Token mode sends the token only to the Canvas host, without cookies
const seen = [];
globalThis.fetch = async (url, init) => { seen.push({ url: String(url), init }); return new Response('{"name":"T"}'); };
await canvasDirect({ canvasMode: 'token', canvasHost: 'canvas.ucsc.edu', canvasToken: 'test-token-value' }, 'users/self');
assert.equal(new URL(seen[0].url).host, 'canvas.ucsc.edu');
assert.equal(seen[0].init.headers.Authorization, 'Bearer test-token-value');
assert.equal(seen[0].init.credentials, 'omit');
await canvasDirect({ canvasMode: 'background', canvasHost: 'canvas.ucsc.edu' }, 'users/self');
assert.equal(seen[1].init.credentials, 'include');
assert.equal(seen[1].init.headers.Authorization, undefined);

// Session cookies: parsing, filtering, rule scope, request path
const { parseCookieInput, cookieRecord, cookieRule, COOKIE_RULE_ID } = await import('../canvas.js');
const bare = parseCookieInput('abc123--def%3D');
assert.equal(bare.header, 'canvas_session=abc123--def%3D');
assert.equal(bare.csrf, '');
const full = parseCookieInput('Cookie: _ga=GA1.2; canvas_session=sess; _csrf_token=tok%2Bx%3D; tracker=1');
assert.equal(full.header, 'canvas_session=sess; _csrf_token=tok%2Bx%3D'); // unrelated cookies dropped
assert.equal(full.csrf, 'tok+x=');
assert.deepEqual(full.names, ['canvas_session', '_csrf_token']);
assert.throws(() => parseCookieInput('_ga=1; other=2'), /No canvas_session/);
assert.throws(() => parseCookieInput('canvas_session=a\r\nX-Evil: 1'), /single line/);
assert.throws(() => parseCookieInput('canvas_session=a b'), /does not look like/);
assert.throws(() => parseCookieInput(''), /Paste/);
assert.throws(() => cookieRecord([{ name: '_csrf_token', value: 'x' }]), /no Canvas session/);
const rule = cookieRule('canvas.ucsc.edu', 'canvas_session=s', 'extid');
assert.equal(rule.id, COOKIE_RULE_ID);
assert.equal(rule.condition.urlFilter, '|https://canvas.ucsc.edu/api/');
assert.deepEqual(rule.condition.initiatorDomains, ['extid']); // only this extension's own requests
assert.deepEqual(rule.action.requestHeaders, [{ header: 'cookie', operation: 'set', value: 'canvas_session=s' }]);
// Cookie mode installs the rule before fetching and sends CSRF only on writes
const dnrCalls = [];
globalThis.chrome = { runtime: { id: 'extid' }, declarativeNetRequest: { updateSessionRules: async (u) => dnrCalls.push(u) } };
seen.length = 0;
const cookieSettings = { canvasMode: 'cookie', canvasHost: 'canvas.ucsc.edu', canvasCookie: full };
await canvasDirect(cookieSettings, 'users/self');
await canvasDirect(cookieSettings, 'courses/1/discussion_topics', 'POST', { title: 't' });
assert.equal(dnrCalls[0].addRules[0].action.requestHeaders[0].value, full.header);
assert.equal(seen[0].init.headers['X-CSRF-Token'], undefined);
assert.equal(seen[1].init.headers['X-CSRF-Token'], 'tok+x=');
assert.equal(seen[0].init.headers.Authorization, undefined);
// Leaving cookie mode removes the rule
const { syncCookieRule } = await import('../canvas.js');
await syncCookieRule({ canvasMode: 'background', canvasHost: 'canvas.ucsc.edu', canvasCookie: full });
assert.deepEqual(dnrCalls.at(-1), { removeRuleIds: [COOKIE_RULE_ID], addRules: [] });
await assert.rejects(canvasDirect({ canvasMode: 'cookie', canvasHost: 'canvas.ucsc.edu', canvasCookie: null }, 'courses'), /No Canvas session cookie/);

// Skills: BayLeaf Chat format, bundled files, limits
const { parseSkill, llmsSections, llmsLookup, BUNDLED } = await import('../skills.js');
const { readFileSync } = await import('node:fs');
// Inside the BayLeaf monorepo, also check a real BayLeaf Chat skill file parses; skipped when standalone.
const chatSkillUrl = new URL('../../chat/skills/canvas-api/skill.md', import.meta.url);
if ((await import('node:fs')).existsSync(chatSkillUrl)) assert.equal(parseSkill(readFileSync(chatSkillUrl, 'utf8')).name, 'canvas-api');
for (const name of BUNDLED) {
  const k = parseSkill(readFileSync(new URL(`../skills/${name}.md`, import.meta.url), 'utf8'), name);
  assert.equal(k.name, name);
  assert.ok(k.description.length > 20 && k.body.length > 100, name);
}
assert.equal(parseSkill('Just some notes\nmore', 'My Notes.md').name, 'my-notes');
assert.throws(() => parseSkill('---\nname: x\n---\n'), /no instructions/);
assert.throws(() => parseSkill('x'.repeat(50000), 'big'), /larger/);
const docs = llmsSections('# A\nintro\n## B\nbee\n```\n# not a heading\n```\n## C\nsee\n# D\ndee');
assert.deepEqual(docs.map((s) => s.title), ['A', 'B', 'C', 'D']);
assert.match(llmsLookup(docs, 'b'), /bee[\s\S]*not a heading/);
assert.match(llmsLookup(docs, 'A'), /intro[\s\S]*bee[\s\S]*see/); // a section includes its subsections
assert.doesNotMatch(llmsLookup(docs, 'A'), /dee/);
assert.match(llmsLookup(docs), /- A\n  - B/);


// Same-site check: shared hosting and country-code suffixes are not one site
const { siteOf, repairHistory } = await import('../agent.js');
assert.equal(siteOf('https://canvas.ucsc.edu/x'), 'ucsc.edu');
assert.equal(siteOf('https://news.ucsc.edu/'), 'ucsc.edu');
assert.notEqual(siteOf('https://evil.github.io/'), siteOf('https://you.github.io/'));
assert.notEqual(siteOf('https://attacker.co.uk/'), siteOf('https://bank.co.uk/'));
assert.equal(siteOf('https://www.bbc.co.uk/news'), 'bbc.co.uk');
assert.equal(siteOf('https://a.b.vercel.app/'), 'b.vercel.app');
assert.equal(siteOf('not a url'), '');
// A stopped task leaves every tool call answered, in place
const hist = [{ role: 'user', content: 'u' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'a' }, { id: 'b' }] }, { role: 'tool', tool_call_id: 'a', content: 'ok' }];
repairHistory(hist);
assert.deepEqual(hist.map((m) => m.role), ['user', 'assistant', 'tool', 'tool']);
assert.equal(hist[3].tool_call_id, 'b');
repairHistory(hist);
assert.equal(hist.length, 4, 'repair is idempotent');

// Guard against a bug class that bit four times: inside runTask, loop() runs from the top, so a
// const/let declared further down the function is not initialised yet when loop() reads it.
{
  const src = readFileSync(new URL('../agent.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export async function runTask('), src.indexOf('\n}\n', src.indexOf('export async function runTask(')));
  const late = body.slice(body.indexOf('return await loop();')).split('\n')
    .filter((l) => /^ {2}(const|let) /.test(l)); // two-space indent = runTask's own scope
  assert.deepEqual(late, [], `declare these before loop() runs (or make them function declarations): ${late.join(' | ')}`);
}

// The date the model sees is US Pacific, in the YYYY-MM-DD form Canvas filters take
{
  const { today } = await import('../agent.js');
  assert.equal(today(new Date('2026-12-02T06:30:00Z')), 'Tuesday, 2026-12-01'); // still Dec 1 in Santa Cruz
  assert.equal(today(new Date('2026-12-02T09:00:00Z')), 'Wednesday, 2026-12-02');
}

// Chat history: stored only in chrome.storage.local, capped, no images, long results trimmed
{
  const mem = new Map();
  globalThis.chrome = { ...(globalThis.chrome || {}), storage: { local: {
    get: async (k) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => mem.has(x)).map((x) => [x, structuredClone(mem.get(x))])),
    set: async (o) => { for (const [k, v] of Object.entries(o)) mem.set(k, structuredClone(v)); },
    remove: async (k) => { for (const x of (Array.isArray(k) ? k : [k])) mem.delete(x); },
  } } };
  const H = await import('../history.js');
  const big = 'p'.repeat(5000);
  const history = [{ role: 'system', content: 's' },
    { role: 'user', content: [{ type: 'text', text: 'look at this' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] },
    { role: 'assistant', content: '', tool_calls: [{ id: 'a' }] }, { role: 'tool', tool_call_id: 'a', content: big }];
  await H.saveChat({ id: 'c1', title: H.titleFor('What is due this week?'), createdAt: 1, model: 'm', canvas: true, history,
    log: [{ kind: 'user', text: 'What is due this week?' }, { kind: 'answer', text: 'Essay 2', prompt: 'What is due this week?' }] });
  const saved = await H.getChat('c1');
  assert.equal(saved.title, 'What is due this week?');
  assert.ok(!JSON.stringify(saved).includes('data:image'), 'images are never stored');
  assert.ok(saved.history.find((m) => m.role === 'tool').content.length < 1300, 'long tool results trimmed');
  assert.equal(saved.history.length, history.length, 'conversation shape kept, so it can be continued');
  assert.deepEqual((await H.listChats()).map((c) => [c.id, c.canvas]), [['c1', true]]);
  for (let i = 0; i < H.MAX_CHATS + 5; i++) await H.saveChat({ id: `n${i}`, title: `t${i}`, log: [{ kind: 'user', text: 'x' }], history: [] });
  const list = await H.listChats();
  assert.equal(list.length, H.MAX_CHATS, 'capped');
  assert.ok(!(await H.getChat('c1')), 'the oldest chat and its record are dropped');
  assert.equal(list[0].id, `n${H.MAX_CHATS + 4}`, 'newest first');
  await H.deleteChat(list[0].id);
  assert.equal((await H.listChats()).length, H.MAX_CHATS - 1);
  await H.clearChats();
  assert.equal((await H.listChats()).length, 0);
  assert.equal([...mem.keys()].filter((k) => k.startsWith('chat')).length, 0, 'clear all leaves nothing behind');
  assert.equal(H.titleFor('a'.repeat(100)).length, 58);
  assert.equal(H.whenLabel(Date.now()), 'Today');
  assert.equal(H.whenLabel(Date.now() - 86400000), 'Yesterday');
}
// Update check: version order, once a day, and only a plain tag linking back to this repo is trusted
{
  const U = await import('../updates.js');
  assert.equal(U.compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(U.compareVersions('v0.2.0', '0.2'), 0);
  assert.equal(U.compareVersions('0.2.0', '0.2.1'), -1);
  const store = {};
  let calls = 0, reply = { tag_name: 'v0.3.0', html_url: `${U.RELEASES}/tag/v0.3.0`, name: 'v0.3.0' };
  globalThis.chrome = { ...globalThis.chrome, storage: { local: {
    get: async (k) => (k in store ? { [k]: store[k] } : {}), set: async (o) => Object.assign(store, o) } } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { calls++; assert.equal(opts.credentials, 'omit'); assert.ok(url.startsWith('https://api.github.com/')); return { ok: true, json: async () => reply }; };
  const t = 1e12;
  assert.equal((await U.newerRelease({ current: '0.2.0', now: t })).version, '0.3.0');
  assert.equal(await U.newerRelease({ current: '0.3.0', now: t + 1000 }), null, 'same version: no banner');
  assert.equal(calls, 1, 'cached for a day');
  reply = { tag_name: 'v9.9.9', html_url: 'https://evil.example/x' };
  assert.equal(await U.newerRelease({ current: '0.2.0', now: t + 2 * 86400000 }), null, 'a link off the repo is ignored');
  reply = { tag_name: 'v1.0.0<script>', html_url: `${U.RELEASES}/tag/x` };
  assert.equal(await U.newerRelease({ current: '0.2.0', now: t + 4 * 86400000 }), null, 'odd tags are ignored');
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await U.newerRelease({ current: '0.2.0', now: t + 6 * 86400000 }), null, 'offline is quiet');
  globalThis.fetch = realFetch;
}
// Expired session cookie: noticed from a 401 or a passed expiry date, notified once per cookie,
// never from being offline; a fresh cookie starts over
{
  const W = await import('../cookiewatch.js');
  const store = {}, notes = [], alarms = new Map();
  let canvas = 200;
  globalThis.chrome = { ...globalThis.chrome, runtime: { id: 'extid', getURL: (p) => `chrome-extension://extid/${p}` },
    declarativeNetRequest: { updateSessionRules: async () => {} },
    storage: { local: { get: async (k) => Object.fromEntries([k].flat().filter((x) => x in store).map((x) => [x, store[x]])), set: async (o) => Object.assign(store, o) } },
    notifications: { create: async (id, o) => notes.push([id, o]) },
    alarms: { clear: async (n) => alarms.delete(n), create: async (n, o) => alarms.set(n, o) } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (canvas === 'offline') throw new TypeError('Failed to fetch');
    assert.ok(String(url).startsWith('https://canvas.ucsc.edu/api/v1/users/self'));
    return new Response(canvas === 200 ? '{"name":"Sammy Slug"}' : '{"errors":[]}', { status: canvas, headers: { 'Content-Type': 'application/json' } });
  };
  assert.equal(await W.checkCookie(), 'off', 'not cookie mode: nothing to watch');
  Object.assign(store, { canvasMode: 'cookie', canvasHost: 'canvas.ucsc.edu', canvasCookie: { header: 'canvas_session=a', names: ['canvas_session'], savedAt: 1, expires: null } });
  assert.equal(await W.checkCookie(), 'ok');
  canvas = 'offline';
  assert.equal(await W.checkCookie(), 'unknown', 'offline is not expiry');
  assert.equal(notes.length, 0);
  await W.scheduleCookieChecks();
  assert.ok(alarms.has(W.CHECK_ALARM) && !alarms.has(W.EXPIRY_ALARM), 'periodic check only, no known expiry');
  canvas = 401;
  assert.equal(await W.checkCookie(), 'expired');
  assert.equal(await W.checkCookie(), 'expired');
  await W.markCookieExpired(store); // the agent hitting a 401 too
  assert.equal(notes.length, 1, 'one notification per cookie');
  assert.equal(notes[0][0], W.NOTE_ID);
  assert.match(notes[0][1].message, /canvas\.ucsc\.edu/);
  assert.ok(!JSON.stringify(notes).includes('canvas_session=a'), 'the cookie never appears in the notification');
  await W.scheduleCookieChecks();
  assert.equal(alarms.size, 0, 'no more checks until a fresh cookie');
  // A fresh cookie with an expiry date: alarm at that time, and expiry noticed without asking Canvas
  canvas = 200;
  const t = 1e12;
  store.canvasCookie = { header: 'canvas_session=b', names: ['canvas_session'], savedAt: 2, expires: t / 1000 + 3600 };
  assert.ok(!W.isMarkedExpired(store), 'a new cookie is not expired');
  await W.scheduleCookieChecks(t);
  assert.equal(alarms.get(W.EXPIRY_ALARM).when, t + 3600000 + 5000);
  assert.equal(await W.checkCookie(t), 'ok');
  assert.equal(await W.checkCookie(t + 3600001), 'expired', 'past its expiry date');
  assert.equal(notes.length, 2);
  globalThis.fetch = realFetch;
}
console.log('PASS unit: model names, history compaction, Canvas hosts/URLs/modes, session cookies, skills, same-site check, history repair, chat history, update check, cookie expiry');
