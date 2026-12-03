// Functions injected into the active tab with chrome.scripting.executeScript.
// Each one must be self-contained: Chrome serializes the function source alone.

/** Number every visible interactive element and return a compact outline of the page. */
export function snapshotPage(maxChars) {
  const INTERACTIVE = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],' +
    '[role=checkbox],[role=radio],[role=menuitem],[role=option],[role=switch],[role=combobox],[contenteditable=""],[contenteditable=true],[onclick],[tabindex]:not([tabindex="-1"])';
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const inView = (el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > -200 && r.top < innerHeight + 600;
  };
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const label = (el) => clean(el.getAttribute('aria-label') || el.labels?.[0]?.innerText ||
    el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') ||
    (el.tagName === 'INPUT' ? '' : el.innerText) || el.value || el.getAttribute('name'));

  document.querySelectorAll('[data-bayleaf-ref]').forEach((el) => el.removeAttribute('data-bayleaf-ref'));
  const refs = globalThis.__bayleafRefs = new Map(); // ref -> element, including elements inside shadow roots
  const lines = [`URL: ${location.href}`, `Title: ${document.title}`,
    `Scroll: ${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}px`, ''];
  let ref = 0;
  const visit = (el) => {
    const tag = el.tagName.toLowerCase();
    const heading = /^h[1-4]$/.test(tag);
    // Cheap tests first: most elements are neither headings nor interactive, and need no layout.
    if (!heading && !el.matches(INTERACTIVE)) return;
    if (!inView(el) || !visible(el)) return;
    if (heading) { lines.push(`${'#'.repeat(Number(tag[1]))} ${clean(el.innerText)}`); return; }
    if (el.parentElement?.closest('[data-bayleaf-ref]') || el.closest('[aria-hidden=true],[inert]')) return;
    el.setAttribute('data-bayleaf-ref', String(++ref));
    refs.set(ref, el);
    const role = el.getAttribute('role') || (tag === 'input' ? `input:${el.type}` : tag);
    const extra = [];
    if (tag === 'a') extra.push(`-> ${clean(el.getAttribute('href'))}`);
    if (tag === 'select') extra.push(`= "${clean(el.selectedOptions?.[0]?.text)}" options: ${[...el.options].slice(0, 12).map((o) => clean(o.text)).join(' | ')}`);
    else if ('value' in el && el.type !== 'password' && el.value && tag !== 'button') extra.push(`= "${clean(el.value)}"`);
    if (el.type === 'password') extra.push('(password: never fill)');
    if (el.checked) extra.push('(checked)');
    if (el.disabled) extra.push('(disabled)');
    lines.push(`[${ref}] ${role} "${label(el)}" ${extra.join(' ')}`.trimEnd());
  };
  // Walk the page, stepping into open shadow roots (web components) where they appear.
  const walk = (root, depth) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let el = walker.nextNode(); el; el = walker.nextNode()) {
      if (lines.length > 600) return;
      if (el instanceof HTMLElement) visit(el);
      if (el.shadowRoot && depth < 4 && el.id !== 'bayleaf-cursor' && el.id !== 'bayleaf-working') walk(el.shadowRoot, depth + 1);
    }
  };
  walk(document.body, 0);
  const text = clean(document.body.innerText.slice(0, 4000)).slice(0, 1500);
  lines.push('', 'Visible text excerpt:', text);
  const out = lines.join('\n');
  return out.length > maxChars ? out.slice(0, maxChars) + '\n…(truncated; scroll or use read_text)' : out;
}

/** A soft green frame and a small label so it is obvious the agent is driving this tab.
 * pointer-events: none, so it never blocks the person or the agent. */
export function showWorking() {
  // Refreshed on every agent step; if the panel closes mid-task the frame times out.
  clearTimeout(globalThis.__bayleafWorkingTimer);
  globalThis.__bayleafWorkingTimer = setTimeout(() => { document.getElementById('bayleaf-working')?.remove(); document.getElementById('bayleaf-cursor')?.remove(); }, 90000);
  if (document.getElementById('bayleaf-working')) return;
  const host = document.createElement('div');
  host.id = 'bayleaf-working';
  host.style.cssText = 'position:fixed;inset:auto;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;';
  host.setAttribute('popover', 'manual');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    .frame { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;
      box-shadow: inset 0 0 0 2px rgba(47,122,82,.75), inset 0 0 26px rgba(47,122,82,.3); animation: b 3s ease-in-out infinite; }
    /* A light travelling round the edge (after motion-primitives' BorderTrail, MIT): a glow on an
       offset-path, masked so only a 4px band along the viewport edge shows. */
    .edge { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; border: 4px solid transparent;
      mask: linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
    .edge i { position: absolute; width: 320px; aspect-ratio: 1; offset-path: rect(0 auto auto 0); offset-anchor: center;
      background: radial-gradient(circle, #6fdc9c 0, rgba(47,122,82,.7) 30%, transparent 65%); animation: run 6s linear infinite; }
    @keyframes run { to { offset-distance: 100%; } }
    .tag { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); pointer-events: none; z-index: 2147483647;
      font: 600 12px/1 -apple-system, 'Segoe UI', Roboto, sans-serif; color: #fff; background: #1e5a3a;
      padding: 8px 12px; border-radius: 999px; box-shadow: 0 4px 16px rgba(0,0,0,.2); display: flex; gap: 7px; align-items: center; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #9fe0b9; animation: b 1s ease-in-out infinite; }
    @keyframes b { 50% { opacity: .55; } }
    @media (prefers-reduced-motion: reduce) { .frame, .dot { animation: none; } .edge { display: none; } }
  </style><div class="frame"></div><div class="edge"><i></i></div><div class="tag"><span class="dot"></span>BayLeaf is working · stop it in the side panel</div>`;
  // Strict sites block inline <style> (CSP style-src); a constructed sheet is not affected.
  try { const st = root.querySelector('style'), sheet = new CSSStyleSheet(); sheet.replaceSync(st.textContent); root.adoptedStyleSheets = [sheet]; st.remove(); } catch { /* keep the <style> */ }
  document.documentElement.append(host);
  try { host.showPopover(); } catch { /* older browsers: plain fixed overlay */ }
}

export function hideWorking() {
  document.getElementById('bayleaf-working')?.remove();
  document.getElementById('bayleaf-cursor')?.remove();
  delete globalThis.__bayleafCursor;
  globalThis.__bayleafRefs?.clear();
}

/**
 * The visible "agent cursor". With a ref it glides to element [ref] before BayLeaf acts on it;
 * with ref null it pops up (or stays) and idles, labelled with what BayLeaf is doing. `from` is
 * where it last was (the panel remembers it across page loads) so it never jumps to the middle.
 * Purely visual: pointer-events none, closed shadow root, zero-size host. Resolves after any
 * move, so the action happens where the cursor landed. Returns its position, or null.
 */
export async function pointAt(ref, action, from) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clampX = (v) => Math.max(4, Math.min(innerWidth - 30, v)), clampY = (v) => Math.max(4, Math.min(innerHeight - 30, v));
  let x, y;
  if (ref != null) {
    const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
    if (!el) return null;
    const before = el.getBoundingClientRect();
    if (before.top < 0 || before.bottom > innerHeight || before.left < 0 || before.right > innerWidth) {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    const r = el.getBoundingClientRect();
    x = clampX(Math.round(r.left + Math.min(r.width / 2, 28))); y = clampY(Math.round(r.top + Math.min(r.height / 2, 18)));
  }
  let c = globalThis.__bayleafCursor;
  if (!c || !c.host.isConnected) {
    const host = document.createElement('div');
    host.id = 'bayleaf-cursor';
    host.style.cssText = 'position:fixed;inset:auto;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;';
    host.setAttribute('popover', 'manual');
    const root = host.attachShadow({ mode: 'closed' });
    // Three layers so animations never fight over one transform: .cur moves, .pop appears once, .wob idles.
    root.innerHTML = `<style>
      .cur { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; will-change: transform;
        transition: transform var(--glide, .45s) cubic-bezier(.25,.8,.3,1); }
      .pop { animation: pop .3s cubic-bezier(.3,1.5,.5,1) both; transform-origin: 3px 2px; }
      .wob { transform-origin: 3px 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,.35)); }
      .idle .wob { animation: bob 2.4s ease-in-out infinite; }
      svg { display: block; width: 26px; height: 26px; }
      .halo { position: absolute; left: -9px; top: -9px; width: 24px; height: 24px; border-radius: 50%;
        background: rgba(47,122,82,.35); opacity: 0; }
      .idle .halo { animation: halo 2.4s ease-out infinite; }
      .tag { position: absolute; left: 20px; top: 20px; white-space: nowrap; font: 600 11px/1 -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #fff; background: #1e5a3a; padding: 4px 7px; border-radius: 999px; display: flex; align-items: center; gap: 5px;
        box-shadow: 0 2px 6px rgba(0,0,0,.25); }
      .flip .tag { left: auto; right: 6px; }
      .dots { display: none; gap: 2px; }
      .idle .dots { display: inline-flex; }
      .dots i { width: 3px; height: 3px; border-radius: 50%; background: #9fe0b9; animation: dot 1.2s ease-in-out infinite; }
      .dots i:nth-child(2) { animation-delay: .15s; } .dots i:nth-child(3) { animation-delay: .3s; }
      .ring { position: fixed; z-index: 2147483646; pointer-events: none; width: 34px; height: 34px; margin: -17px 0 0 -17px;
        border-radius: 50%; border: 3px solid #2f7a52; animation: ring .5s ease-out forwards; }
      @keyframes pop { from { transform: scale(0); opacity: 0; } to { transform: scale(1); opacity: 1; } }
      @keyframes bob { 0%, 100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-3px) rotate(-4deg); } }
      @keyframes halo { 0% { transform: scale(.4); opacity: .8; } 70%, 100% { transform: scale(2); opacity: 0; } }
      @keyframes dot { 0%, 100% { opacity: .3; } 50% { opacity: 1; } }
      @keyframes ring { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .cur { transition: none; } .pop, .idle .wob, .idle .halo, .dots i { animation: none; } .ring { animation-duration: .01s; } }
    </style><div class="cur"><div class="halo"></div><div class="pop"><div class="wob"><svg viewBox="0 0 26 26"><path d="M3 2 L3 21 L8.5 16 L12.5 24.5 L16 23 L12 14.8 L19.5 14.8 Z"
      fill="#2f7a52" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg></div></div><span class="tag"><span class="label">BayLeaf</span><span class="dots"><i></i><i></i><i></i></span></span></div>`;
    // Strict sites block inline <style> (CSP style-src); a constructed sheet is not affected.
    try { const st = root.querySelector('style'), sheet = new CSSStyleSheet(); sheet.replaceSync(st.textContent); root.adoptedStyleSheets = [sheet]; st.remove(); } catch { /* keep the <style> */ }
    document.documentElement.append(host);
    try { host.showPopover(); } catch { /* older browsers: plain fixed overlay */ }
    const sx = from ? clampX(from.x) : Math.round(innerWidth * 0.55), sy = from ? clampY(from.y) : Math.round(innerHeight * 0.42);
    c = globalThis.__bayleafCursor = { host, root, cur: root.querySelector('.cur'), x: sx, y: sy };
    c.cur.style.transition = 'none';
    c.cur.style.transform = `translate(${sx}px, ${sy}px)`;
    c.cur.getBoundingClientRect(); // commit the start position before animating
    c.cur.style.transition = '';
  }
  if (document.querySelector('dialog[open]') || [...document.querySelectorAll('[popover]')].some((e) => e !== c.host && e.id !== 'bayleaf-working' && e.matches(':popover-open'))) {
    try { c.host.hidePopover(); c.host.showPopover(); } catch { /* not in the top layer */ }
  }
  // A cursor that outlives its task (panel closed mid-run) cleans itself up.
  clearTimeout(c.timer);
  c.timer = setTimeout(() => { c.host.remove(); delete globalThis.__bayleafCursor; }, 90000);
  const place = (px) => c.cur.classList.toggle('flip', px > innerWidth - 170);
  c.root.querySelector('.label').textContent = action ? `BayLeaf · ${action}` : 'BayLeaf';
  if (ref == null) { place(c.x); c.cur.classList.add('idle'); return { x: c.x, y: c.y }; }
  c.cur.classList.remove('idle');
  const dist = Math.hypot(x - c.x, y - c.y);
  place(x);
  if (dist > 2) {
    const ms = still ? 0 : Math.round(Math.min(600, 220 + dist * 0.45));
    c.cur.style.setProperty('--glide', `${ms}ms`);
    c.cur.style.transform = `translate(${x}px, ${y}px)`;
    c.x = x; c.y = y;
    await new Promise((res) => setTimeout(res, ms + 20));
  }
  if (action === 'click') {
    const ring = document.createElement('div');
    ring.className = 'ring';
    ring.style.left = `${x}px`; ring.style.top = `${y}px`;
    c.root.append(ring);
    setTimeout(() => ring.remove(), 600);
  }
  return { x, y };
}

/** Hide or show the agent cursor and working frame, so they stay out of screenshots. */
export function veilAgent(hidden) {
  for (const id of ['bayleaf-cursor', 'bayleaf-working']) {
    const el = document.getElementById(id);
    if (el) el.style.visibility = hidden ? 'hidden' : '';
  }
}

/** Find elements whose text, label or link matches a query; numbers them like snapshot does. */
export function findOnPage(query, limit) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return 'Give a few words to look for.';
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => { const b = el.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
  let next = Math.max(0, ...[...document.querySelectorAll('[data-bayleaf-ref]')].map((e) => Number(e.getAttribute('data-bayleaf-ref')) || 0));
  const hits = [];
  const candidates = document.querySelectorAll('a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],label,h1,h2,h3,h4,li,td,p');
  for (const el of candidates) {
    if (hits.length >= limit) break;
    // textContent is cheap; only possible matches pay for innerText and layout.
    const rough = `${el.getAttribute('aria-label') || ''} ${el.textContent || ''} ${el.value || ''} ${el.getAttribute('placeholder') || ''} ${el.getAttribute('href') || ''}`.toLowerCase();
    if (!words.every((w) => rough.includes(w))) continue;
    if (!visible(el) || el.closest('[aria-hidden=true],[inert]')) continue;
    const text = clean(el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || '');
    const hay = `${text} ${el.getAttribute('href') || ''}`.toLowerCase();
    if (!text || !words.every((w) => hay.includes(w))) continue;
    // Prefer the interactive element itself; skip containers whose child already matched.
    if (hits.some((h) => el.contains(h.el) || h.el.contains(el) && !el.matches('a,button,input,select,textarea'))) continue;
    const target = el.matches('a[href],button,input,select,textarea,summary,[role]') ? el : el.querySelector('a[href],button') || el;
    let ref = target.getAttribute('data-bayleaf-ref');
    if (!ref && target.matches('a[href],button,input,select,textarea,summary,[role]')) { ref = String(++next); target.setAttribute('data-bayleaf-ref', ref); }
    if (ref) (globalThis.__bayleafRefs ??= new Map()).set(Number(ref), target);
    hits.push({ el, line: `${ref ? `[${ref}] ` : ''}${target.tagName.toLowerCase()} "${text.slice(0, 120)}"${target.getAttribute('href') ? ` -> ${clean(target.getAttribute('href')).slice(0, 100)}` : ''}` });
  }
  return hits.length ? `Matches for "${query}" (use the [n] refs):\n${hits.map((h) => h.line).join('\n')}` : `Nothing on this page matches "${query}". Try other words, scroll, or read_text.`;
}

export function describeRef(ref) {
  const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
  if (!el) return null;
  const form = el.closest('form');
  return { tag: el.tagName.toLowerCase(), type: el.type || '', text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 120),
    href: el.href || '', submitsForm: Boolean(form && (el.type === 'submit' || (el.tagName === 'BUTTON' && !el.type) || el.type === 'image')),
    formAction: form?.action || '', formMethod: (form?.getAttribute('method') || 'get').toLowerCase(), password: el.type === 'password',
    // What the field is for, so a search box is not treated like a message box
    field: `${el.tagName === 'TEXTAREA' || el.isContentEditable ? 'multiline ' : ''}${el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || ''} ${form?.querySelector('button,[type=submit]')?.textContent || ''}`.trim().slice(0, 120) };
}

/** Scroll [ref] into view and return its viewport box, for the approval preview. */
export function revealRef(ref) {
  const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
  if (!el) return null;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
}

export function clickRef(ref) {
  const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
  if (!el) return `No element [${ref}]. Take a new snapshot.`;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  (function flash(e) {
    const r = e.getBoundingClientRect(), b = document.createElement('div');
    Object.assign(b.style, { position: 'fixed', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px`,
      border: '2px solid #1e5a3a', borderRadius: '6px', background: 'rgba(30,90,58,.12)', zIndex: 2147483647, pointerEvents: 'none' });
    document.documentElement.append(b); setTimeout(() => b.remove(), 900);
  })(el);
  // Many apps listen for pointer/mouse down rather than click, so send the whole sequence.
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
  el.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }));
  el.focus?.({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mouseup', at));
  el.click();
  return `Clicked [${ref}].`;
}

export function typeRef(ref, text, submit) {
  const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
  if (!el) return `No element [${ref}]. Take a new snapshot.`;
  if (el.type === 'password') return 'Refused: BayLeaf never types into password fields. Ask the person to do it.';
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  el.focus();
  if (el.isContentEditable) {
    document.execCommand('selectAll'); document.execCommand('insertText', false, text);
  } else {
    // React and friends watch the native setter, not .value assignment.
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (submit) {
    // Exactly one submission: a real form is submitted directly (as Enter would); script-driven
    // boxes with no form get the Enter key events. Doing both could post twice.
    if (el.form?.requestSubmit) el.form.requestSubmit();
    else {
      const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
      el.dispatchEvent(new KeyboardEvent('keydown', opts));
      el.dispatchEvent(new KeyboardEvent('keypress', opts));
      el.dispatchEvent(new KeyboardEvent('keyup', opts));
    }
  }
  return `Typed into [${ref}]${submit ? ' and pressed Enter' : ''}.`;
}

export function selectRef(ref, value) {
  const el = (globalThis.__bayleafRefs?.get(Number(ref))?.isConnected ? globalThis.__bayleafRefs.get(Number(ref)) : document.querySelector(`[data-bayleaf-ref="${Number(ref)}"]`));
  if (!(el instanceof HTMLSelectElement)) return `[${ref}] is not a dropdown.`;
  const want = String(value ?? '').trim().toLowerCase();
  const opt = [...el.options].find((o) => o.value === String(value) || o.text.trim().toLowerCase() === want);
  if (!opt) return `No option "${value}" in [${ref}].`;
  el.value = opt.value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return `Selected "${opt.text.trim()}" in [${ref}].`;
}

export function scrollPage(direction) {
  const dy = { down: 0.8, up: -0.8, top: -1e9, bottom: 1e9 }[direction] ?? 0.8;
  scrollBy({ top: Math.abs(dy) > 10 ? dy : dy * innerHeight, behavior: 'instant' });
  return `Scrolled ${direction}; now at ${Math.round(scrollY)}px.`;
}

export function readText(maxChars) {
  const main = document.querySelector('main,[role=main],article,#content') || document.body;
  return main.innerText.replace(/\n{3,}/g, '\n\n').slice(0, maxChars);
}

/**
 * Captions and transcripts of lecture videos in this frame (run in every frame of the tab, so
 * players embedded from YuJa, Kaltura, Panopto, Canvas Studio and others are reached). Sources,
 * best first: the video's own caption tracks (loaded quietly, without turning captions on), the
 * WebVTT files those tracks point to, and any transcript panel on the page. Returns
 * { frame, title, videos, sources: [{ via, label, text }] }. Text is timestamped about every 30 s.
 */
export async function readMediaText(maxChars) {
  const stamp = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const tidy = (t) => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  // Join caption cues into readable text, with a time mark roughly every 30 seconds.
  const fromCues = (cues) => {
    let out = '', lastMark = -Infinity, prev = '';
    for (const c of cues) {
      const t = tidy(c.text);
      if (!t || t === prev) continue;
      if (c.start - lastMark >= 30) { out += `${out ? '\n' : ''}[${stamp(c.start)}] `; lastMark = c.start; } else out += ' ';
      out += t; prev = t;
    }
    return out;
  };
  const parseVtt = (vtt) => {
    const cues = [];
    for (const block of String(vtt).replace(/\r/g, '').split(/\n\n+/)) {
      const m = block.match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,]\d{3}\s+-->[^\n]*\n([\s\S]*)/);
      if (m) cues.push({ start: (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]), text: m[4] });
    }
    return cues;
  };
  const sources = [];
  const videos = [...document.querySelectorAll('video')];
  for (const [vi, v] of videos.entries()) {
    const found = sources.length;
    const tracks = [...v.textTracks].filter((t) => /captions|subtitles/.test(t.kind));
    tracks.sort((a, b) => Number(/^en/i.test(b.language)) - Number(/^en/i.test(a.language))); // English first
    for (const t of tracks.slice(0, 1)) {
      const before = t.mode;
      if (before === 'disabled') t.mode = 'hidden'; // loads the cues without showing captions
      for (let i = 0; i < 20 && !(t.cues && t.cues.length); i++) await new Promise((r) => setTimeout(r, 100));
      const cues = [...(t.cues || [])].map((c) => ({ start: c.startTime, text: c.text }));
      if (before === 'disabled') t.mode = 'disabled';
      if (cues.length) sources.push({ via: 'captions', label: t.label || t.language || `video ${vi + 1}`, text: fromCues(cues) });
    }
    if (sources.length === found) {
      for (const el of [...v.querySelectorAll('track[src]')].filter((x) => /captions|subtitles/.test(x.kind || 'subtitles')).slice(0, 1)) {
        try {
          const r = await fetch(el.src, { credentials: 'include' });
          if (r.ok) { const cues = parseVtt(await r.text()); if (cues.length) sources.push({ via: 'caption file', label: el.label || el.srclang || 'captions', text: fromCues(cues) }); }
        } catch { /* the file is on another origin and not shared; a transcript panel may still have it */ }
      }
    }
  }
  // Transcript panels (YuJa's "Show Transcript", Kaltura and Panopto side panels, and similar)
  const panels = [...document.querySelectorAll('[class*="transcript" i],[id*="transcript" i],[aria-label*="transcript" i],[class*="caption-list" i],[class*="captions-list" i]')]
    .filter((el) => !el.parentElement?.closest('[class*="transcript" i],[id*="transcript" i],[aria-label*="transcript" i]'));
  for (const p of panels) {
    const text = (p.innerText || p.textContent || '').replace(/\n{2,}/g, '\n').trim();
    if (text.length > 200 && !sources.some((s) => s.text.includes(text.slice(0, 80)))) sources.push({ via: 'transcript panel', label: p.getAttribute('aria-label') || 'transcript', text });
  }
  let used = 0;
  for (const s of sources) { s.text = s.text.slice(0, Math.max(0, maxChars - used)); used += s.text.length; }
  return { frame: location.href, title: document.title, videos: videos.length, sources: sources.filter((s) => s.text) };
}

/** Runs inside a Canvas tab, so the request rides the person's existing session.
 * The session cookie itself is never read: the browser attaches it, and it never leaves. */
export async function canvasFetch(path, method, body) {
  const url = new URL(path.startsWith('/api/') ? path : `/api/v1/${path.replace(/^\/+/, '')}`, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return { error: 'Canvas paths must stay under /api/ on this Canvas host.' };
  const headers = { Accept: 'application/json+canvas-string-ids, application/json' };
  if (method !== 'GET') {
    // Canvas expects its CSRF token (a readable, non-session cookie) on session-authenticated writes.
    const csrf = document.cookie.split('; ').find((c) => c.startsWith('_csrf_token='));
    if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf.split('=').slice(1).join('='));
    headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(url, { method, headers, credentials: 'same-origin', body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const text = await r.text();
  const next = (r.headers.get('Link') || '').match(/<([^>]+)>;\s*rel="next"/)?.[1];
  let nextPath = null;
  try { const u = new URL(next); if (u.origin === location.origin) nextPath = u.pathname + u.search; } catch { /* no next page */ }
  return { status: r.status, next: nextPath, body: text.replace(/^while\(1\);/, '').slice(0, 20000) };
}

/** Who is signed in to this Canvas host, if anyone. */
export async function canvasWhoAmI() {
  try {
    const r = await fetch('/api/v1/users/self', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!r.ok) return { signedIn: false, status: r.status };
    const u = JSON.parse((await r.text()).replace(/^while\(1\);/, ''));
    return { signedIn: true, name: u.name, host: location.host };
  } catch { return { signedIn: false }; }
}
