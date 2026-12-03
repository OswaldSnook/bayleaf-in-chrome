// Design preview only: a fake chrome.* API and scripted model replies, so the real
// side panel can be rendered in an ordinary tab. Loaded by test/preview.html.
(() => {
  const store = { apiKey: '', model: 'openrouter:moonshotai/kimi-k3.1-pro' };
  const noop = () => {};
  window.chrome = {
    storage: { onChanged: { addListener() {} }, local: { get: async () => structuredClone({ ...store }), set: async (v) => { Object.assign(store, structuredClone(v)); }, remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } } },
    tabs: {
      query: async (q = {}) => {
        const all = [{ id: 1, windowId: 1, active: true, url: 'https://canvas.ucsc.edu/', title: 'Dashboard' },
          { id: 2, windowId: 1, url: 'https://news.ucsc.edu/2025/02/banana-slug-complete-genome/', title: 'UC Santa Cruz scientists slither into the history books' },
          { id: 3, windowId: 1, url: 'https://catalog.ucsc.edu/en/current/general-catalog/courses/cse/', title: 'Computer Science and Engineering < UC Santa Cruz' },
          { id: 4, windowId: 1, url: 'https://docs.python.org/3/tutorial/', title: 'The Python Tutorial' }];
        return q.active ? all.slice(0, 1) : all;
      },
      get: async () => ({ id: 1, windowId: 1, status: 'complete', groupId: -1, active: true, url: 'https://canvas.ucsc.edu/', title: 'Dashboard' }),
      update: async () => ({}), captureVisibleTab: async () => demoShot(), create: async () => ({ id: 2 }), group: async () => 7, ungroup: async () => {},
      onUpdated: { addListener: noop, removeListener: noop }, onActivated: { addListener: noop, removeListener: noop },
      onCreated: { addListener: noop, removeListener: noop },
    },
    tabGroups: { update: async () => ({}) },
    permissions: { request: async () => true, remove: async () => true },
    cookies: { getAll: async () => [
      { name: 'canvas_session', value: 'demoSession123', expirationDate: Date.now() / 1000 + 86400 },
      { name: '_csrf_token', value: 'demo%2Bcsrf' }, { name: '_ga', value: 'ignored' }] },
    declarativeNetRequest: { updateSessionRules: async (u) => { (window.__dnr ??= []).push(u); } },
    runtime: { id: 'previewext', getManifest: () => ({ version: '0.2.0' }), getURL: (p) => (p.includes('_favicon') ? new URL('../icons/bayleaf.png', location.href).href : new URL('../' + p.replace(/^\//, ''), location.href).href) },
    scripting: {
      executeScript: async ({ func }) => {
        await new Promise((r) => setTimeout(r, 350));
        const canned = {
          canvasWhoAmI: { signedIn: true, name: 'Sammy Slug', host: 'canvas.ucsc.edu' },
          snapshotPage: 'URL: https://canvas.ucsc.edu/\nTitle: Dashboard\n[1] a "CMPM 120" -> /courses/101',
          canvasFetch: { status: 200, next: null, body: '[{"name":"Essay 2","due_at":"2026-12-04T23:59:00Z"}]' },
          describeRef: { tag: 'button', text: 'Submit assignment', submitsForm: true, formAction: 'https://canvas.ucsc.edu/x' },
          clickRef: 'Clicked [4].',
          revealRef: { x: 120, y: 180, w: 160, h: 40, vw: 400, vh: 400 },
        };
        return [{ result: canned[func.name] ?? 'ok' }];
      },
    },
  };
  const script = [
    { tool_calls: [{ id: 'a', type: 'function', function: { name: 'canvas_api', arguments: '{"path":"courses?enrollment_state=active"}' } }] },
    { tool_calls: [{ id: 'b', type: 'function', function: { name: 'canvas_api', arguments: '{"path":"users/self/upcoming_events"}' } }] },
    { content: 'Two courses have work due. Let me open the Essay 2 page to check its status.', tool_calls: [{ id: 'c', type: 'function', function: { name: 'screenshot', arguments: '{}' } }] },
    { tool_calls: [{ id: 'd', type: 'function', function: { name: 'click', arguments: '{"ref":4}' } }] },
    { content: '### Due this week\n| Day | Assignment | Course |\n|---|---|---|\n| Thu Dec 4 | **Essay 2** | CMPM 120 |\n| Fri Dec 5 | Lab 6 | CSE 30 |\n\nNothing is overdue. The course page is https://canvas.ucsc.edu/courses/101.' },
  ];
  let turn = 0;
  // A fake page with a button, drawn on a canvas, for screenshots and approval previews.
  function demoShot() {
    const c = document.createElement('canvas'); c.width = 800; c.height = 800;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 800);
    g.fillStyle = '#2d3b45'; g.fillRect(0, 0, 800, 90);
    g.fillStyle = '#222'; g.font = 'bold 34px sans-serif'; g.fillText('Essay 2', 40, 160);
    g.fillStyle = '#555'; g.font = '24px sans-serif'; g.fillText('Due Dec 4 by 11:59pm · 100 pts', 40, 210);
    g.fillStyle = '#0374b5'; g.beginPath(); g.roundRect(240, 360, 320, 80, 10); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.fillText('Submit assignment', 285, 410);
    return c.toDataURL('image/png');
  }
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://canvas.ucsc.edu/api/v1/users/self')) {
      // Background mode: pretend Chrome's sign-in is sent. Token mode: accept only "good-token".
      const auth = init?.headers?.Authorization;
      const ok = auth ? auth === 'Bearer good-token' : !location.search.includes('nocookie');
      return new Response(ok ? JSON.stringify({ name: 'Sammy Slug' }) : '{"errors":[{"message":"Invalid access token."}]}', { status: ok ? 200 : 401 });
    }
    if (u.endsWith('/whoami')) return location.search.includes('setup') ? new Response('{}', { status: 401 }) : new Response(JSON.stringify({ email: 'sslug@ucsc.edu' }));
    if (u.endsWith('/v1/models')) return new Response(JSON.stringify({ data: [
      { id: 'openrouter:moonshotai/kimi-k3.1-pro', architecture: { input_modalities: ['text', 'image'] } },
      { id: 'openrouter:deepseek/deepseek-v4.1-flash-1017', architecture: { input_modalities: ['text'] } },
      { id: 'openrouter:z-ai/glm-5.3-flash', architecture: { input_modalities: ['text'] } },
      { id: 'openrouter:qwen/qwen3.8-27b', architecture: { input_modalities: ['text'] } },
      { id: 'openrouter:xiaomi/mimo-v2.6-flash-mopd', architecture: { input_modalities: ['text', 'image'] } },
      { id: 'openrouter:meta-llama/llama-4.2-70b-instruct', architecture: { input_modalities: ['text'] } }] }));
    if (u.endsWith('/v1/chat/completions')) {
      await new Promise((r) => setTimeout(r, 700));
      const m = script[Math.min(turn++, script.length - 1)];
      // Stream like the real API: content in small pieces, then tool calls.
      const enc = new TextEncoder();
      const body = new ReadableStream({ async start(ctl) {
        const send = (delta) => ctl.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`));
        ctl.enqueue(enc.encode(': OPENROUTER PROCESSING\n\n'));
        for (const piece of (m.content || '').match(/.{1,6}/gs) || []) { send({ content: piece }); await new Promise((r) => setTimeout(r, 35)); }
        (m.tool_calls || []).forEach((c, index) => send({ tool_calls: [{ index, ...c }] }));
        ctl.enqueue(enc.encode('data: [DONE]\n\n')); ctl.close();
      } });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    }
    return realFetch(url, init);
  };
})();
