// Width guard for the side panel: does anything make the page wider than the panel?
// Evaluate on test/preview.html (any viewport width). Returns the states that overflow,
// with the widest offending elements, or an empty list.
(async () => {
  const frame = () => new Promise((r) => setTimeout(r, 20)); // timers, not rAF: rAF pauses in hidden tabs
  const W = () => document.documentElement.clientWidth;
  const culprits = () => [...document.querySelectorAll('body *')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.width && (r.right > W() + 0.5 || r.left < -0.5) && getComputedStyle(el).position !== 'fixed' && !el.closest('dialog:not([open]),[hidden]'))
    .slice(0, 4)
    .map(({ el, r }) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className.baseVal ?? el.className).split(' ').join('.')} [${Math.round(r.left)}..${Math.round(r.right)}]`);
  const out = [];
  const check = async (state, setup, teardown) => {
    await setup?.(); await frame();
    let max = document.documentElement.scrollWidth, found = [];
    for (let i = 0; i < 30; i++) { // animations: sample for ~half a second
      await frame();
      const w = document.documentElement.scrollWidth;
      if (w > max || (w > W() && !found.length)) { max = w; found = culprits(); }
    }
    if (max > W()) out.push({ state, width: W(), scrollWidth: max, culprits: found });
    await teardown?.(); await frame();
  };
  await check('idle');
  await check('busy', () => document.body.classList.add('busy'), () => document.body.classList.remove('busy'));
  await check('model menu', () => document.getElementById('modelChip').click(), () => document.body.click());
  await check('attach menu', () => document.getElementById('attachBtn').click(), () => document.body.click());
  await check('settings', () => document.getElementById('openSettings').click(), () => document.getElementById('settings').close());
  await check('canvas dialog', () => document.getElementById('canvasChip').click(), () => document.getElementById('canvasDialog').close());
  await check('jump button', () => { document.getElementById('jump').hidden = false; }, () => { document.getElementById('jump').hidden = true; });
  return out;
})();
