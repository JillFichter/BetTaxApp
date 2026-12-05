/*
 * Accessibility audit that runs inside the page (pass it to page.evaluate). It reports:
 *  - duplicate ids, form fields with no accessible name or only a placeholder, unnamed buttons/links
 *  - dialogs missing role/aria-modal/label, landmark and skip-link presence, heading-level jumps
 *  - text whose computed colour contrast is below WCAG AA (4.5:1, or 3:1 for large text)
 * The contrast check composites translucent backgrounds over the page background; it is a strong screen,
 * not a substitute for testing with a screen reader and real devices.
 */
const audit = () => {
  // Computed styles are start-of-transition values until a frame is drawn. Finish running transitions first so the
  // contrast check measures the colours a person actually sees once the page has settled.
  document.getAnimations().forEach(animation => { try { animation.finish(); } catch (_) { /* already finished */ } });
  const out = {};
  const name = el => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') ? el.getAttribute('aria-labelledby').split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ') : '') ||
    (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest('label')?.textContent || el.getAttribute('title') || el.textContent || '').trim();
  const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  // duplicate ids
  const ids = {}; document.querySelectorAll('[id]').forEach(e => ids[e.id] = (ids[e.id] || 0) + 1);
  out.duplicateIds = Object.entries(ids).filter(([, n]) => n > 1).map(([id]) => id);
  // controls without names (include hidden panes: users reach them)
  out.unnamedControls = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(e => !name(e)).map(e => `${e.tagName.toLowerCase()}#${e.id || '(no id)'}[${e.type || ''}] in ${e.closest('[id^=tab-],[id$=Modal]')?.id || 'page'}`);
  out.unnamedButtons = [...document.querySelectorAll('button, [role=button], a[href]')].filter(e => !name(e)).map(e => `${e.tagName.toLowerCase()}#${e.id || ''}.${(e.className||'').toString().slice(0,40)}`);
  out.placeholderOnly = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=file]), textarea')].filter(e => !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !(e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) && !e.closest('label')).map(e => `${e.id || e.name || '(anon)'}`);
  out.dialogs = [...document.querySelectorAll('.modal-backdrop, [role=dialog]')].map(e => ({ id: e.id, role: e.getAttribute('role') || (e.firstElementChild?.getAttribute('role')) || null, modal: e.getAttribute('aria-modal') || e.firstElementChild?.getAttribute('aria-modal') || null, labelled: !!(e.getAttribute('aria-labelledby') || e.getAttribute('aria-label') || e.firstElementChild?.getAttribute('aria-labelledby')) }));
  out.landmarks = { main: document.querySelectorAll('main,[role=main]').length, header: document.querySelectorAll('header,[role=banner]').length, nav: [...document.querySelectorAll('nav')].map(n => n.getAttribute('aria-label') || n.id || '(unlabelled)'), footer: document.querySelectorAll('footer').length, skipLink: !!document.querySelector('a[href="#mainContent"]') };
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).map(e => +e.tagName[1]);
  const jumps = []; hs.reduce((p, c, i) => { if (c - p > 1) jumps.push(`h${p}->h${c} at #${i}`); return c; }, 1);
  out.headings = { count: hs.length, h1: hs.filter(x => x === 1).length, jumps: jumps.slice(0, 6) };
  // contrast
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = el => { const stack = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let base = { r: 11, g: 15, b: 25, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base); return base; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const bad = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!/[\p{L}\p{N}]/u.test(t.textContent)) continue; // skip whitespace and emoji-only text (colour glyphs ignore CSS colour)
    const el = t.parentElement; if (!el || !visible(el) || el.closest('[hidden], .hidden, script, style')) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el); const fgc = over(fg, bg);
    const r = ratio(fgc, bg); const size = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight) >= 700;
    const need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
    if (r < need) { const key = `${el.tagName.toLowerCase()}.${(el.className||'').toString().split(' ').filter(c=>/^(text|bg)-/.test(c)).join('.')}`; const e = bad.get(key) || { n: 0, min: 99, sample: '' }; e.n++; e.min = Math.min(e.min, r); if (!e.sample) e.sample = t.textContent.trim().slice(0, 40); bad.set(key, e); }
  }
  out.lowContrast = [...bad.entries()].map(([k, v]) => `${k} ×${v.n} min ${v.min.toFixed(2)} "${v.sample}"`).sort().slice(0, 25);
  return out;
};
module.exports = audit;
