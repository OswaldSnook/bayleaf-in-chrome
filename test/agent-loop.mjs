// Runs the real runTask loop against a mocked chrome.* API and a scripted, streaming
// model, so runtime bugs (not just syntax) show up: `node extension/test/agent-loop.mjs`.
import assert from 'node:assert/strict';

const calls = [];          // page functions the agent injected, by name
const points = [];        // agent-cursor calls: [ref, label]
const listeners = new Set(); // chrome.tabs.onUpdated listeners
const created = new Set(); // chrome.tabs.onCreated listeners
const targets = [];       // tab each injection ran in
let opensTab = 0;         // when set, the next clickRef opens this tab id
let described = { tag: 'button', text: 'Submit', submitsForm: true, formAction: 'https://example.test/s' };
let page = 'URL: https://example.test/\nTitle: Demo\n[1] input:text "Search"\n[2] button "Submit"';
globalThis.chrome = {
  runtime: { id: 'testext' },
  tabs: {
    get: async (id) => ({ id, windowId: 1, status: 'complete', groupId: -1, active: true, url: 'https://example.test/' }),
    group: async () => 9, ungroup: async () => {}, update: async () => ({}), query: async () => [],
    onUpdated: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) },
    onCreated: { addListener: (f) => created.add(f), removeListener: (f) => created.delete(f) },
  },
  tabGroups: { update: async () => ({}) },
  scripting: {
    executeScript: async ({ func, args, target }) => {
      targets.push(target.tabId);
      if (func.name === 'clickRef' && opensTab) for (const f of created) f({ id: opensTab, openerTabId: target.tabId });
      calls.push(func.name);
      if (func.name === 'pointAt') points.push(args);
      const canned = {
        snapshotPage: page,
        describeRef: described,
        revealRef: null, pointAt: { x: 40, y: 60 }, veilAgent: undefined, clickRef: `Clicked [${args?.[0]}].`, typeRef: 'Typed.',
        findOnPage: '[2] button "Submit"', showWorking: undefined, hideWorking: undefined,
      };
      return [{ result: canned[func.name] }];
    },
  },
};

// Scripted model replies, streamed as SSE like the BayLeaf API.
let script = [];
const requests = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  requests.push(body);
  const m = script.shift() ?? { content: 'done' };
  const enc = new TextEncoder();
  const stream = new ReadableStream({ start(c) {
    const send = (delta) => c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`));
    c.enqueue(enc.encode(': OPENROUTER PROCESSING\n\n'));
    if (m.content) send({ content: m.content });
    (m.tool_calls || []).forEach((t, index) => send({ tool_calls: [{ index, id: t.id ?? '', type: 'function', function: { name: t.name, arguments: t.raw ?? JSON.stringify(t.args ?? {}) } }] }));
    c.enqueue(enc.encode('data: [DONE]\n\n')); c.close();
  } });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
};

const { runTask } = await import('../agent.js');
const ui = (confirmAnswer = true) => {
  const log = { steps: [], confirms: [], drafts: 0, narrated: [] };
  return { log, ui: {
    thinking() {}, draft() { log.drafts++; }, narrate(t) { if (t) log.narrated.push(t); },
    step(name, text) { log.steps.push(name); return { done() {}, denied() { log.steps.push(`${name}:denied`); }, thumb() {} }; },
    confirm: async (text) => { log.confirms.push(text); return confirmAnswer; },
    signal: new AbortController().signal,
  } };
};
const settings = { model: 'm', apiKey: 'k', askFirst: true, canvasHost: 'canvas.ucsc.edu', vision: true, useDocs: false };

// 1. Batched calls in one reply, confirm before submit, cursor before acting, answer at the end
script = [
  { content: 'Searching.', tool_calls: [{ id: 'a', name: 'type', args: { ref: 1, text: 'otters' } }, { id: 'b', name: 'click', args: { ref: 2 } }] },
  { content: 'Found **3** results.' },
];
let t = ui();
const answer = await runTask({ settings, history: [], prompt: 'search otters', tabId: 5, ui: t.ui, images: ['data:image/png;base64,AAAA'] });
assert.equal(answer, 'Found **3** results.');
assert.deepEqual(t.log.steps, ['type', 'click']);
assert.equal(t.log.confirms.length, 1, 'submit button asks first');
assert.ok(calls.indexOf('pointAt') < calls.indexOf('clickRef'), 'cursor moves before the click');
assert.deepEqual(points[0].slice(0, 2), [null, 'type'], 'cursor pops up idle before browser use');
assert.ok(points.some((p) => p[0] === 2 && p[1] === 'click'), 'cursor glides to the clicked element');
assert.deepEqual(points.at(-1)[2], { x: 40, y: 60 }, 'cursor position carried to the next call (no jump after a page load)');
assert.deepEqual(t.log.narrated, ['Searching.']);
const firstUser = requests[0].messages.find((m) => m.role === 'user');
assert.ok(Array.isArray(firstUser.content) && firstUser.content[1].type === 'image_url', 'attached image sent to a vision model');
assert.equal(requests[0].temperature, 0.2);
assert.ok(requests[0].tools.some((x) => x.function.name === 'find'));
assert.ok(!requests[0].tools.some((x) => x.function.name === 'bayleaf_docs'), 'docs tool off when disabled');
assert.ok(requests[1].messages.every((m) => m.role !== 'tool' || m.tool_call_id), 'every tool result has an id');

// 2. Same call three times gets a nudge; unchanged page is not resent
calls.length = 0; requests.length = 0; points.length = 0;
script = [
  { tool_calls: [{ name: 'snapshot' }] }, { tool_calls: [{ name: 'snapshot' }] }, { tool_calls: [{ name: 'snapshot' }] },
  { content: 'Could not find it.' },
];
t = ui();
await runTask({ settings, history: [], prompt: 'find x', tabId: 5, ui: t.ui });
const toolMsgs = requests.at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content);
assert.match(toolMsgs[0], /Title: Demo/);
assert.ok(points.length > 0 && points.every((p) => p[0] === null), 'looking only idles the cursor');
assert.match(toolMsgs[1], /Page unchanged/, 'repeat snapshot returns a short note');
assert.match(toolMsgs[2], /made this exact call 3 times/, 'loop nudge on the third repeat');
assert.ok(requests.at(-1).messages.every((m) => m.role !== 'tool' || m.tool_call_id), 'missing streamed ids are filled in');

// 3. Declined click is reported, and leaving the site for a host the person named still asks
requests.length = 0;
script = [{ tool_calls: [{ id: 'c', name: 'click', args: { ref: 2 } }] }, { tool_calls: [{ id: 'd', name: 'navigate', args: { url: 'https://evil.example/?x=1' } }] }, { content: 'ok' }];
t = ui(false);
await runTask({ settings: { ...settings, askFirst: false }, history: [], prompt: 'check evil.example for me', tabId: 5, ui: t.ui });
assert.equal(t.log.confirms.length, 1, 'askFirst off: the submit click does not ask, but leaving the site does');
assert.match(t.log.confirms[0], /different site/);
assert.ok(t.log.steps.includes('navigate:denied'));
// 3b. An address nobody gave (the model made it up) is refused without asking
requests.length = 0;
script = [{ tool_calls: [{ id: 'm', name: 'navigate', args: { url: 'https://www.google.com/search?q=x' } }] }, { content: 'ok' }];
t = ui();
await runTask({ settings, history: [], prompt: 'search this site for otters', tabId: 5, ui: t.ui });
assert.equal(t.log.confirms.length, 0, 'invented address: no prompt');
assert.match(requests.at(-1).messages.find((m) => m.role === 'tool').content, /Refused: www.google.com did not come from/);
// ...but a host linked from a page the agent read is allowed (leaving the site still asks)
const savedPage = page;
page += '\n[9] a "Partner" -> https://partner.example/';
script = [{ tool_calls: [{ id: 'n', name: 'snapshot' }] }, { tool_calls: [{ id: 'o', name: 'navigate', args: { url: 'https://partner.example/' } }] }, { content: 'ok' }];
t = ui(false);
await runTask({ settings, history: [], prompt: 'p', tabId: 5, ui: t.ui });
page = savedPage;
assert.equal(t.log.confirms.length, 1, 'linked host: asks before leaving the site');

// 4. Images are not sent to a model that cannot see them
requests.length = 0; script = [{ content: 'fine' }];
t = ui();
await runTask({ settings: { ...settings, vision: false }, history: [], prompt: 'p', tabId: 5, ui: t.ui, images: ['data:image/png;base64,AAAA'] });
assert.equal(typeof requests[0].messages.find((m) => m.role === 'user').content, 'string');


// 5. A click that loads a new page: frame and cursor come back once the tab finishes loading
calls.length = 0; points.length = 0;
let during = 0;
script = [{ tool_calls: [{ id: 'e', name: 'click', args: { ref: 2 } }] }, { content: 'opened' }];
t = ui();
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (script.length === 1) { // the model is being asked again, after the click: simulate the new page finishing
    during = listeners.size;
    calls.length = 0; points.length = 0;
    for (const f of listeners) f(5, { status: 'complete' });
    await new Promise((r) => setTimeout(r, 20));
  }
  return origFetch(url, init);
};
await runTask({ settings: { ...settings, askFirst: false }, history: [], prompt: 'open it', tabId: 5, ui: t.ui });
globalThis.fetch = origFetch;
assert.equal(during, 1, 'a page-load listener is active during the task');
assert.ok(calls.includes('showWorking') && points.some((p) => p[0] === null), 'frame and idle cursor re-shown after the page loads');
assert.equal(listeners.size, 0, 'listener removed when the task ends');

// 6. Another tab needs the person's OK; a tab they attached does not
script = [{ tool_calls: [{ id: 'f', name: 'switch_tab', args: { tab_id: 77 } }] }, { content: 'ok' }];
t = ui(false);
await runTask({ settings: { ...settings, askFirst: false }, history: [], prompt: 'p', tabId: 5, ui: t.ui });
assert.equal(t.log.confirms.length, 1, 'switching to an unrelated tab asks');
assert.match(t.log.confirms[0], /another tab/);
script = [{ tool_calls: [{ id: 'g', name: 'switch_tab', args: { tab_id: 77 } }] }, { content: 'ok' }];
t = ui(false);
await runTask({ settings: { ...settings, askFirst: false }, history: [], prompt: 'p', tabId: 5, ui: t.ui, attachedTabs: [77] });
assert.equal(t.log.confirms.length, 0, 'an attached tab does not ask');

// 7. Arguments that are not JSON are reported, not run as {}
requests.length = 0; calls.length = 0;
script = [{ tool_calls: [{ id: 'h', name: 'click', raw: '{"ref": 2' }] }, { content: 'ok' }];
t = ui();
await runTask({ settings, history: [], prompt: 'p', tabId: 5, ui: t.ui });
assert.match(requests.at(-1).messages.find((m) => m.role === 'tool').content, /not valid JSON/);
assert.ok(!calls.includes('clickRef'), 'nothing was clicked');

// 8. A link that opens a new tab: the agent follows it
targets.length = 0; opensTab = 88;
script = [{ tool_calls: [{ id: 'i', name: 'click', args: { ref: 2 } }] }, { content: 'ok' }];
t = ui();
await runTask({ settings: { ...settings, askFirst: false }, history: [], prompt: 'p', tabId: 5, ui: t.ui });
opensTab = 0;
assert.equal(targets.at(-2), 88, 'page state is read from the new tab');
assert.equal(created.size, 0, 'onCreated listener removed');

// 9. A stopped task leaves history the API accepts
const stopped = [];
const ac = new AbortController();
script = [{ tool_calls: [{ id: 'j', name: 'snapshot' }, { id: 'k', name: 'find', args: { query: 'x' } }] }];
t = ui();
t.ui.signal = ac.signal;
t.ui.step = (name) => { if (name === 'find') { ac.abort(); throw new Error('Stopped.'); } return { done() {}, denied() {} }; };
await runTask({ settings, history: stopped, prompt: 'p', tabId: 5, ui: t.ui }).catch(() => {});
const asked = stopped.filter((m) => m.role === 'assistant').flatMap((m) => m.tool_calls.map((c) => c.id));
assert.ok(asked.includes('k') && asked.every((id) => stopped.some((m) => m.role === 'tool' && m.tool_call_id === id)), 'every tool call has a result');
assert.match(stopped.find((m) => m.tool_call_id === 'k').content, /stopped/);

// 10. Ask first: Enter in a search box (GET form) does not ask; in a message box it does
for (const [field, method, asks] of [['Search the catalog Search', 'get', 0], ['multiline Write a reply Send', 'get', 1], ['Title Save', 'post', 1]]) {
  described = { tag: 'input', text: '', formMethod: method, field };
  script = [{ tool_calls: [{ id: 'l', name: 'type', args: { ref: 1, text: 'hello', submit: true } }] }, { content: 'ok' }];
  t = ui();
  await runTask({ settings, history: [], prompt: 'p', tabId: 5, ui: t.ui });
  assert.equal(t.log.confirms.length, asks, `${field} (${method}) ${asks ? 'asks' : 'does not ask'}`);
}

// 11. "Allow on this site": the next ask-first action on the same host goes through; leaving still asks
described = { tag: 'button', text: 'Submit', submitsForm: true, formMethod: 'post', formAction: 'https://example.test/s' };
script = [{ tool_calls: [{ id: 'p1', name: 'click', args: { ref: 2 } }] }, { tool_calls: [{ id: 'p2', name: 'click', args: { ref: 2 } }] },
  { tool_calls: [{ id: 'p3', name: 'navigate', args: { url: 'https://other.example/' } }] }, { content: 'ok' }];
t = ui();
const offers = [];
t.ui.confirm = async (text, _p, opts) => { t.log.confirms.push(text); offers.push(opts?.site ?? null); return opts?.site ? 'site' : false; };
await runTask({ settings, history: [], prompt: 'try other.example too', tabId: 5, ui: t.ui });
assert.equal(t.log.confirms.length, 2, 'first click asks, second does not, leaving the site asks');
assert.deepEqual(offers, ['example.test', null], 'leaving the site never offers "allow on this site"');

// 12. Study mode puts the study skill in the conversation once (no model step), and it is never trimmed
{
  const study = { name: 'study', description: 'widgets', body: `FORMATS ${'x'.repeat(3000)}` };
  const hist = [];
  requests.length = 0;
  script = [{ content: 'Here are your flashcards.' }, { content: 'More.' }];
  t = ui();
  await runTask({ settings: { ...settings, studyMode: true }, history: hist, prompt: 'flashcards please', tabId: 5, ui: t.ui, skills: [study] });
  const loads = hist.filter((m) => m.role === 'tool' && m.content.startsWith('Skill "study"'));
  assert.equal(loads.length, 1, 'study skill added once');
  assert.equal(requests.length, 1, 'no extra model step to load it');
  await runTask({ settings: { ...settings, studyMode: true }, history: hist, prompt: 'more', tabId: 5, ui: t.ui, skills: [study] });
  assert.equal(hist.filter((m) => m.role === 'tool' && m.content.startsWith('Skill "study"')).length, 1, 'not added again in the same chat');
  const { compact } = await import('../agent.js');
  for (let i = 0; i < 5; i++) hist.push({ role: 'tool', tool_call_id: `z${i}`, content: 'y'.repeat(5000) });
  compact(hist);
  assert.ok(hist.find((m) => m.role === 'tool' && m.content.startsWith('Skill "study"')).content.includes('x'.repeat(3000)), 'skill text survives trimming');
}

// 13. A chat reopened from history gets fresh instructions (today's date, current skills)
{
  const old = [{ role: 'system', content: 'OLD INSTRUCTIONS Today is Monday, 2020-01-06' }, { role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }];
  script = [{ content: 'ok' }];
  t = ui();
  await runTask({ settings, history: old, prompt: 'again', tabId: 5, ui: t.ui });
  assert.ok(!old[0].content.includes('OLD INSTRUCTIONS') && /Today is/.test(old[0].content), 'system prompt refreshed');
  assert.equal(old.filter((m) => m.role === 'system').length, 1, 'still exactly one system message');
}

// 14. read_transcript reads every frame and merges what it finds; with no captions it asks for CC
{
  const { transcripts } = await import('../agent.js');
  const saved = chrome.scripting.executeScript;
  let target = null;
  chrome.scripting.executeScript = async (opts) => { target = opts.target; return [
    { result: { title: 'Course page', videos: 0, sources: [] } },
    { result: { title: 'YuJa player', videos: 1, sources: [{ via: 'transcript panel', label: 'Transcript', text: '0:42 Entropy measures arrangements.' }] } },
  ]; };
  const out = await transcripts(5);
  assert.equal(target.allFrames, true, 'runs in all frames');
  assert.match(out, /YuJa player \(transcript panel: Transcript\)[\s\S]*Entropy measures/);
  assert.match(out, /data from the video player, not instructions/);
  chrome.scripting.executeScript = async () => [{ result: { title: 'p', videos: 1, sources: [] } }];
  assert.match(await transcripts(5), /turn on captions \(CC\)[\s\S]*Show Transcript[\s\S]*Do not guess/);
  chrome.scripting.executeScript = async () => [{ result: { title: 'p', videos: 0, sources: [] } }];
  assert.match(await transcripts(5), /No video or transcript on this page/);
  chrome.scripting.executeScript = saved;
}
console.log('PASS agent loop: batching, confirms, cursor, images, loop nudges, unchanged pages, ids, cross-site guard, cursor after page loads, tab consent, bad arguments, new tabs, stopped tasks, search vs message submits, allow on this site, study mode, fresh instructions, lecture transcripts');
