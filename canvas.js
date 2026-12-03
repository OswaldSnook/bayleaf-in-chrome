// Canvas connections. Four ways to reach the Canvas REST API:
//
//   background  The panel calls Canvas directly and Chrome attaches its own Canvas
//               sign-in (credentials: 'include'). No Canvas tab needs to be open.
//               Read-only: writes need Canvas's CSRF token, so they go through a tab.
//   tab         Requests run inside an open Canvas tab (same-origin fetch).
//   token       A Canvas access token the person created and pasted in. Sent only to
//               the Canvas host, as an Authorization header, never to the model.
//   cookie      For schools that turn off access tokens: the person's Canvas session
//               cookies, grabbed from this browser (optional "cookies" permission) or
//               pasted in. A declarativeNetRequest session rule adds them as a Cookie
//               header to this extension's own requests to <host>/api/ only. They are
//               never sent to BayLeaf or put in model context. Writes work directly,
//               because the CSRF cookie travels with the session cookie.
//
// The Canvas host is restricted to UCSC Canvas and Instructure-hosted Canvas, which
// is also all that the manifest's connect-src allows.

export const CANVAS_MODES = ['background', 'tab', 'token', 'cookie'];
export const COOKIE_RULE_ID = 4711;
// Cookies Canvas uses for an authenticated session. Others are ignored.
export const SESSION_COOKIES = ['canvas_session', '_legacy_normandy_session', 'log_session_id', '_csrf_token'];
const COOKIE_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const COOKIE_VALUE_RE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]{1,4096}$/; // RFC 6265 cookie-octets
const HOST_RE = /^(canvas\.ucsc\.edu|[a-z0-9][a-z0-9-]{0,62}\.instructure\.com)$/;

export function allowedCanvasHost(host) {
  return HOST_RE.test(String(host || '').toLowerCase());
}

/** Build a same-origin Canvas API URL from a model-supplied path, or throw. */
export function canvasUrl(host, path) {
  if (!allowedCanvasHost(host)) throw new Error(`Canvas host "${host}" is not allowed. Use canvas.ucsc.edu or a *.instructure.com address.`);
  const origin = `https://${host}`;
  const p = String(path || '').trim();
  const url = new URL(p.startsWith('/api/') ? p : `/api/v1/${p.replace(/^\/+/, '')}`, origin);
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw new Error('Canvas paths must stay under /api/ on the Canvas host.');
  return url;
}

/** Turn a Canvas response into the compact shape the model sees. */
export async function canvasResult(response, origin) {
  const text = await response.text();
  const next = (response.headers.get('Link') || '').match(/<([^>]+)>;\s*rel="next"/)?.[1];
  let nextPath = null;
  if (next) {
    try {
      const u = new URL(next);
      if (u.origin === origin) nextPath = u.pathname + u.search; // never hand the model another host
    } catch { /* ignore malformed Link headers */ }
  }
  return { status: response.status, next: nextPath, body: text.replace(/^while\(1\);/, '').slice(0, 20000) };
}

/**
 * Parse what the person pasted: either a bare canvas_session value, or a Cookie
 * header / "name=value; name=value" list (as DevTools or a cookie export shows it).
 * Returns { header, names } keeping only Canvas session cookies, or throws.
 */
export function parseCookieInput(input) {
  const raw = String(input ?? '').trim().replace(/^cookie:\s*/i, '');
  if (!raw) throw new Error('Paste a cookie first.');
  if (/[\r\n]/.test(raw)) throw new Error('A cookie is a single line.');
  const pairs = raw.includes('=') && !/^[^=;]+=*$/.test(raw)
    ? raw.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    })
    : [['canvas_session', raw]];
  const kept = new Map();
  for (const [name, value] of pairs) {
    if (!SESSION_COOKIES.includes(name)) continue;
    if (!COOKIE_NAME_RE.test(name) || !COOKIE_VALUE_RE.test(value)) throw new Error(`"${name}" does not look like a cookie value.`);
    kept.set(name, value);
  }
  if (!kept.has('canvas_session') && !kept.has('_legacy_normandy_session')) {
    throw new Error('No canvas_session cookie found. Copy the value of the canvas_session cookie.');
  }
  return cookieRecord([...kept].map(([name, value]) => ({ name, value })));
}

/** Build the stored record from cookie objects (from chrome.cookies or a paste). */
export function cookieRecord(cookies, expires = null) {
  const kept = cookies.filter((c) => SESSION_COOKIES.includes(c.name) && COOKIE_VALUE_RE.test(c.value));
  if (!kept.some((c) => c.name === 'canvas_session' || c.name === '_legacy_normandy_session')) {
    throw new Error('This browser has no Canvas session for that address. Sign in to Canvas first.');
  }
  const csrf = kept.find((c) => c.name === '_csrf_token')?.value ?? '';
  return {
    header: kept.map((c) => `${c.name}=${c.value}`).join('; '),
    names: kept.map((c) => c.name),
    csrf: csrf ? safeDecode(csrf) : '',
    expires, // epoch seconds, or null for a browser-session cookie
    savedAt: Date.now(),
  };
}
const safeDecode = (v) => { try { return decodeURIComponent(v); } catch { return v; } };

/** Read the session cookies for host from this browser (needs the optional "cookies" permission). */
export async function grabCookies(host) {
  if (!allowedCanvasHost(host)) throw new Error('Canvas address is not allowed.');
  const cookies = await chrome.cookies.getAll({ url: `https://${host}/` });
  const session = cookies.filter((c) => SESSION_COOKIES.includes(c.name));
  const exp = session.find((c) => c.name === 'canvas_session')?.expirationDate ?? null;
  return cookieRecord(session, exp ? Math.floor(exp) : null);
}

/** The declarativeNetRequest rule: only this extension's requests, only <host>/api/. */
export function cookieRule(host, header, extensionId) {
  return {
    id: COOKIE_RULE_ID,
    priority: 1,
    action: { type: 'modifyHeaders', requestHeaders: [{ header: 'cookie', operation: 'set', value: header }] },
    condition: {
      urlFilter: `|https://${host}/api/`,
      initiatorDomains: [extensionId],
      resourceTypes: ['xmlhttprequest', 'other'],
    },
  };
}

/** Install or remove the session rule to match the settings. Session rules vanish when the browser quits. */
export async function syncCookieRule(settings) {
  const dnr = globalThis.chrome?.declarativeNetRequest;
  if (!dnr) return;
  const on = settings.canvasMode === 'cookie' && settings.canvasCookie?.header && allowedCanvasHost(settings.canvasHost);
  await dnr.updateSessionRules({
    removeRuleIds: [COOKIE_RULE_ID],
    addRules: on ? [cookieRule(settings.canvasHost, settings.canvasCookie.header, chrome.runtime.id)] : [],
  });
}

/** Direct request from the panel (background, token or cookie mode). Returns null when a tab is needed. */
export async function canvasDirect(settings, path, method = 'GET', body = null) {
  const mode = settings.canvasMode;
  if (mode === 'tab') return null;
  if (mode === 'background' && method !== 'GET') return null; // writes need the CSRF token from a tab
  const url = canvasUrl(settings.canvasHost, path);
  const headers = { Accept: 'application/json+canvas-string-ids, application/json' };
  let credentials = 'include';
  if (mode === 'token') {
    if (!settings.canvasToken) throw new Error('No Canvas access token is saved. Add one in Connect Canvas.');
    headers.Authorization = `Bearer ${settings.canvasToken}`;
    credentials = 'omit'; // the token alone, never mixed with the browser session
  }
  if (mode === 'cookie') {
    if (!settings.canvasCookie?.header) throw new Error('No Canvas session cookie is saved. Add one in Connect Canvas.');
    await syncCookieRule(settings); // the rule, not this code, attaches the Cookie header
    // 'include' so the request carries cookies at all; the rule's "set" then replaces
    // the whole Cookie header with the saved session.
    credentials = 'include';
    if (method !== 'GET' && settings.canvasCookie.csrf) headers['X-CSRF-Token'] = settings.canvasCookie.csrf;
  }
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(url, { method, headers, credentials, redirect: 'error', cache: 'no-store',
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  } catch (e) {
    // A redirect (usually to the sign-in page) or a blocked request: treat as signed out,
    // so background mode can fall back to a Canvas tab.
    if (mode === 'background') return { status: 401, next: null, body: '' };
    throw e;
  }
  return canvasResult(r, url.origin);
}

/** Who Canvas thinks we are, for the status pill and the Connect dialog. */
export async function canvasWhoAmIDirect(settings) {
  try {
    const r = await canvasDirect(settings, 'users/self');
    if (!r) return null;
    if (r.status !== 200) return { signedIn: false, status: r.status };
    const u = JSON.parse(r.body);
    return { signedIn: true, name: u.name || u.short_name || 'Canvas user' };
  } catch (e) {
    return { signedIn: false, error: e.message };
  }
}
