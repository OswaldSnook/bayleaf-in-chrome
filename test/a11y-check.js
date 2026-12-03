// Quick accessibility pass for the panel preview (no external libraries): unlabeled controls,
// images without alt text, and text below WCAG AA contrast. Paste into the console on
// test/preview.html, or evaluate it with a browser tool; it returns an object.
(() => {
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.labels?.[0]?.textContent || el.getAttribute('placeholder') || '').trim();
  const issues = [];
  for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')) {
    if (!name(el) && !el.closest('[hidden]')) issues.push(`unlabeled ${el.tagName.toLowerCase()}#${el.id || ''}.${el.className || ''}`);
  }
  for (const img of document.querySelectorAll('img')) if (!img.hasAttribute('alt')) issues.push(`img without alt: ${img.id || img.className}`);
  const lum = (c) => {
    const [r, g, b] = c.match(/[\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const low = [];
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.getBoundingClientRect().width < 1 || el.closest('[hidden],dialog:not([open])')) continue;
    const s = getComputedStyle(el);
    if (s.color === 'rgba(0, 0, 0, 0)') continue; // gradient-clipped text (shimmer)
    const a = lum(s.color), b = lum(bgOf(el));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const big = parseFloat(s.fontSize) >= 18.66 || (parseFloat(s.fontSize) >= 14 && Number(s.fontWeight) >= 700);
    if (ratio < (big ? 3 : 4.5)) low.push(`${ratio.toFixed(2)} "${el.textContent.trim().slice(0, 30)}" ${s.color} on ${bgOf(el)}`);
  }
  return { scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', issues, lowContrast: [...new Set(low)] };
})();
