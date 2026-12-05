#!/usr/bin/env node
/*
 * BetTax static utility-CSS builder.
 *
 * Why this exists: the app was originally styled with the Tailwind Play CDN script, which
 * (a) needs the network on every load, (b) cannot be cached by the service worker because it is
 * cross-origin, and (c) is documented by Tailwind as "not for production". This script scans the
 * project's HTML/JS for the utility classes actually used and writes `tailwind-lite.css`:
 * a Tailwind-v3-compatible preflight plus only the utilities the app references.
 *
 *   node tools/build-css.cjs           # regenerate tailwind-lite.css
 *   node tools/build-css.cjs --check   # exit 1 if the committed CSS is stale or a class is unresolved
 *
 * It intentionally supports a subset of Tailwind (see FAMILIES below). Any token that looks like a
 * Tailwind utility but is not supported is reported so styling never degrades silently.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SOURCES = ['index.html', 'app.js'];
const OUT = path.join(ROOT, 'tailwind-lite.css');

/* ------------------------------------------------------------------ palette (Tailwind v3.4) */
const PALETTE = {
  gray: ['#f9fafb', '#f3f4f6', '#e5e7eb', '#d1d5db', '#9ca3af', '#6b7280', '#4b5563', '#374151', '#1f2937', '#111827', '#030712'],
  red: ['#fef2f2', '#fee2e2', '#fecaca', '#fca5a5', '#f87171', '#ef4444', '#dc2626', '#b91c1c', '#991b1b', '#7f1d1d', '#450a0a'],
  amber: ['#fffbeb', '#fef3c7', '#fde68a', '#fcd34d', '#fbbf24', '#f59e0b', '#d97706', '#b45309', '#92400e', '#78350f', '#451a03'],
  yellow: ['#fefce8', '#fef9c3', '#fef08a', '#fde047', '#facc15', '#eab308', '#ca8a04', '#a16207', '#854d0e', '#713f12', '#422006'],
  lime: ['#f7fee7', '#ecfccb', '#d9f99d', '#bef264', '#a3e635', '#84cc16', '#65a30d', '#4d7c0f', '#3f6212', '#365314', '#1a2e05'],
  green: ['#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#166534', '#14532d', '#052e16'],
  emerald: ['#ecfdf5', '#d1fae5', '#a7f3d0', '#6ee7b7', '#34d399', '#10b981', '#059669', '#047857', '#065f46', '#064e3b', '#022c22'],
  teal: ['#f0fdfa', '#ccfbf1', '#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#115e59', '#134e4a', '#042f2e'],
  cyan: ['#ecfeff', '#cffafe', '#a5f3fc', '#67e8f9', '#22d3ee', '#06b6d4', '#0891b2', '#0e7490', '#155e75', '#164e63', '#083344'],
  blue: ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554'],
  indigo: ['#eef2ff', '#e0e7ff', '#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#312e81', '#1e1b4b'],
  purple: ['#faf5ff', '#f3e8ff', '#e9d5ff', '#d8b4fe', '#c084fc', '#a855f7', '#9333ea', '#7e22ce', '#6b21a8', '#581c87', '#3b0764'],
  rose: ['#fff1f2', '#ffe4e6', '#fecdd3', '#fda4af', '#fb7185', '#f43f5e', '#e11d48', '#be123c', '#9f1239', '#881337', '#4c0519']
};
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
}
const alphaStr = pct => String(Math.round(pct) / 100).replace(/^0\./, '0.');

/** Resolve "emerald-500", "emerald-500/30", "white", "[#0b0f19]" to a CSS color or null. */
function resolveColor(name) {
  let alpha = null;
  const slash = name.match(/^(.*)\/(\d{1,3})$/);
  if (slash) { name = slash[1]; alpha = Number(slash[2]); if (alpha > 100) return null; }
  let hex = null;
  if (name === 'white') hex = '#ffffff';
  else if (name === 'black') hex = '#000000';
  else if (name === 'transparent') return alpha === null ? 'transparent' : null;
  else if (name === 'current') return alpha === null ? 'currentColor' : null;
  else if (/^\[#[0-9a-fA-F]{3,8}\]$/.test(name)) hex = name.slice(1, -1);
  else {
    const m = name.match(/^([a-z]+)-(\d{2,3})$/);
    if (m && PALETTE[m[1]] && SHADES.includes(Number(m[2]))) hex = PALETTE[m[1]][SHADES.indexOf(Number(m[2]))];
  }
  if (!hex) return null;
  if (alpha === null) return hex;
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${alphaStr(alpha)})`;
}
function rgbTransparent(color) {
  if (!color.startsWith('#') && !color.startsWith('rgb')) return 'transparent';
  if (color.startsWith('#')) { const [r, g, b] = hexToRgb(color); return `rgb(${r} ${g} ${b} / 0)`; }
  return color.replace(/\/ [\d.]+\)/, '/ 0)');
}

/* ------------------------------------------------------------------ scales */
const SPACING = ['0', 'px', '0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4', '5', '6', '7', '8', '9', '10', '11', '12', '14', '16', '20', '24', '28', '32', '36', '40', '44', '48', '52', '56', '60', '64', '72', '80', '96'];
function spacingValue(key) {
  if (key === 'px') return '1px';
  if (key === '0') return '0px';
  if (SPACING.includes(key)) return `${Number(key) * 0.25}rem`;
  return null;
}
function arbitrary(key) {
  const m = key.match(/^\[(.+)\]$/);
  if (!m) return null;
  const v = m[1].replace(/_/g, ' ');
  return /^[-#%.\w\s(),/+*']+$/.test(v) ? v : null;
}
const FRACTIONS = { '1/2': '50%', '1/3': '33.333333%', '2/3': '66.666667%', '1/4': '25%', '2/4': '50%', '3/4': '75%', '1/5': '20%', '2/5': '40%', '3/5': '60%', '4/5': '80%', '1/6': '16.666667%', '5/6': '83.333333%' };
/** Spacing | fraction | auto | full | arbitrary, used by inset / margin / w / h / translate. */
function lengthValue(key, { allowAuto = false, allowFull = true, allowFractions = true } = {}) {
  let neg = false;
  if (key.startsWith('-')) { neg = true; key = key.slice(1); }
  let v = spacingValue(key);
  if (v === null && allowAuto && key === 'auto') v = 'auto';
  if (v === null && allowFull && key === 'full') v = '100%';
  if (v === null && allowFractions && FRACTIONS[key]) v = FRACTIONS[key];
  if (v === null) v = arbitrary(key);
  if (v === null) return null;
  if (!neg) return v;
  if (v === 'auto') return null;
  return v.startsWith('-') ? v.slice(1) : `-${v}`;
}

const FONT_SIZES = {
  xs: ['0.75rem', '1rem'], sm: ['0.875rem', '1.25rem'], base: ['1rem', '1.5rem'], lg: ['1.125rem', '1.75rem'],
  xl: ['1.25rem', '1.75rem'], '2xl': ['1.5rem', '2rem'], '3xl': ['1.875rem', '2.25rem'], '4xl': ['2.25rem', '2.5rem'],
  '5xl': ['3rem', '1'], '6xl': ['3.75rem', '1'], '7xl': ['4.5rem', '1'], '8xl': ['6rem', '1'], '9xl': ['8rem', '1']
};
const RADII = { none: '0px', sm: '0.125rem', '': '0.25rem', md: '0.375rem', lg: '0.5rem', xl: '0.75rem', '2xl': '1rem', '3xl': '1.5rem', full: '9999px' };
const MAX_W = { none: 'none', xs: '20rem', sm: '24rem', md: '28rem', lg: '32rem', xl: '36rem', '2xl': '42rem', '3xl': '48rem', '4xl': '56rem', '5xl': '64rem', '6xl': '72rem', '7xl': '80rem', full: '100%', min: 'min-content', max: 'max-content', fit: 'fit-content', prose: '65ch' };
const SHADOWS = {
  sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  '': '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
  md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
  lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
  xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
  '2xl': '0 25px 50px -12px rgb(0 0 0 / 0.25)',
  inner: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)',
  none: '0 0 #0000'
};
const BLURS = { none: '0', sm: '4px', '': '8px', md: '12px', lg: '16px', xl: '24px', '2xl': '40px', '3xl': '64px' };
const BOX_SHADOW = 'box-shadow: var(--tw-ring-offset-shadow, 0 0 #0000), var(--tw-ring-shadow, 0 0 #0000), var(--tw-shadow);';
const TRANSFORM = 'transform: translate(var(--tw-translate-x), var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y));';

/* ------------------------------------------------------------------ utility families (ORDER MATTERS) */
/* Each family: (util) => declaration string | { decl, selector(sel) } | null.
   Order mirrors Tailwind's cascade so e.g. `px-3` always overrides `p-5`. */
const sideProps = { t: ['top'], r: ['right'], b: ['bottom'], l: ['left'], x: ['left', 'right'], y: ['top', 'bottom'] };
function boxFamily(prefix, prop, { auto = false, neg = false } = {}) {
  return util => {
    const m = util.match(new RegExp(`^(-?)${prefix}-(.+)$`));
    if (!m || (m[1] && !neg)) return null;
    const v = lengthValue(m[1] + m[2], { allowAuto: auto, allowFull: false, allowFractions: false });
    if (v === null) return null;
    if (Array.isArray(prop)) return prop.map(p => `${p}: ${v};`).join(' ');
    return `${prop}: ${v};`;
  };
}
const mapFamily = (map, prefix = '') => util => (Object.prototype.hasOwnProperty.call(map, util) ? map[util] : null);
const keyword = (prefix, props, values) => util => {
  const m = util.match(new RegExp(`^${prefix}-(.+)$`));
  if (!m || !Object.prototype.hasOwnProperty.call(values, m[1])) return null;
  return props.map(p => `${p}: ${values[m[1]]};`).join(' ');
};

const FAMILIES = [
  ['sr-only', mapFamily({ 'sr-only': 'position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border-width: 0;', 'not-sr-only': 'position: static; width: auto; height: auto; padding: 0; margin: 0; overflow: visible; clip: auto; white-space: normal;' })],
  ['pointer-events', mapFamily({ 'pointer-events-none': 'pointer-events: none;', 'pointer-events-auto': 'pointer-events: auto;' })],
  ['position', mapFamily({ static: 'position: static;', fixed: 'position: fixed;', absolute: 'position: absolute;', relative: 'position: relative;', sticky: 'position: sticky;' })],
  ['inset', util => { const m = util.match(/^(-?)inset-(.+)$/); if (!m) return null; const v = lengthValue(m[1] + m[2], { allowAuto: true }); return v === null ? null : `inset: ${v};`; }],
  ['inset-axis', util => { const m = util.match(/^(-?)inset-([xy])-(.+)$/); if (!m) return null; const v = lengthValue(m[1] + m[3], { allowAuto: true }); return v === null ? null : sideProps[m[2]].map(p => `${p}: ${v};`).join(' '); }],
  ['top', boxFamily('top', 'top', { auto: true, neg: true })],
  ['right', boxFamily('right', 'right', { auto: true, neg: true })],
  ['bottom', boxFamily('bottom', 'bottom', { auto: true, neg: true })],
  ['left', boxFamily('left', 'left', { auto: true, neg: true })],
  ['z', util => { const m = util.match(/^z-(\d+|auto)$/); return m ? `z-index: ${m[1]};` : null; }],
  ['order', util => { const m = util.match(/^order-(\d+)$/); return m ? `order: ${m[1]};` : null; }],
  ['col-span', util => { const m = util.match(/^col-span-(\d+|full)$/); return m ? `grid-column: ${m[1] === 'full' ? '1 / -1' : `span ${m[1]} / span ${m[1]}`};` : null; }],
  ['mx', boxFamily('mx', ['margin-left', 'margin-right'], { auto: true, neg: true })], // m before mx/my before mt..
  ['m', boxFamily('m', 'margin', { auto: true, neg: true })],
  ['my', boxFamily('my', ['margin-top', 'margin-bottom'], { auto: true, neg: true })],
  ['mt', boxFamily('mt', 'margin-top', { auto: true, neg: true })],
  ['mr', boxFamily('mr', 'margin-right', { auto: true, neg: true })],
  ['mb', boxFamily('mb', 'margin-bottom', { auto: true, neg: true })],
  ['ml', boxFamily('ml', 'margin-left', { auto: true, neg: true })],
  ['display', mapFamily({ block: 'display: block;', 'inline-block': 'display: inline-block;', inline: 'display: inline;', flex: 'display: flex;', 'inline-flex': 'display: inline-flex;', table: 'display: table;', grid: 'display: grid;', 'inline-grid': 'display: inline-grid;', contents: 'display: contents;', hidden: 'display: none;' })],
  ['size', util => { const m = util.match(/^h-(.+)$/); if (!m) return null; if (m[1] === 'screen') return 'height: 100vh;'; if (m[1] === 'auto') return 'height: auto;'; if (m[1] === 'fit') return 'height: fit-content;'; const v = lengthValue(m[1]); return v === null ? null : `height: ${v};`; }],
  ['max-h', util => { const m = util.match(/^max-h-(.+)$/); if (!m) return null; if (m[1] === 'screen') return 'max-height: 100vh;'; if (m[1] === 'none') return 'max-height: none;'; const v = lengthValue(m[1]); return v === null ? null : `max-height: ${v};`; }],
  ['min-h', util => { const m = util.match(/^min-h-(.+)$/); if (!m) return null; if (m[1] === 'screen') return 'min-height: 100vh;'; const v = lengthValue(m[1]); return v === null ? null : `min-height: ${v};`; }],
  ['w', util => { const m = util.match(/^w-(.+)$/); if (!m) return null; if (m[1] === 'screen') return 'width: 100vw;'; if (m[1] === 'auto') return 'width: auto;'; if (['min', 'max', 'fit'].includes(m[1])) return `width: ${m[1]}-content;`.replace('fit-content', 'fit-content'); const v = lengthValue(m[1]); return v === null ? null : `width: ${v};`; }],
  ['min-w', util => { const m = util.match(/^min-w-(.+)$/); if (!m) return null; if (['min', 'max', 'fit'].includes(m[1])) return `min-width: ${m[1]}-content;`; if (m[1] === 'full') return 'min-width: 100%;'; const v = lengthValue(m[1], { allowFull: false }); return v === null ? null : `min-width: ${v};`; }],
  ['max-w', util => { const m = util.match(/^max-w-(.+)$/); if (!m) return null; if (Object.prototype.hasOwnProperty.call(MAX_W, m[1])) return `max-width: ${MAX_W[m[1]]};`; if (m[1] === 'screen-sm') return 'max-width: 640px;'; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : `max-width: ${v};`; }],
  ['flex', util => { const map = { 'flex-1': '1 1 0%', 'flex-auto': '1 1 auto', 'flex-initial': '0 1 auto', 'flex-none': 'none' }; return map[util] ? `flex: ${map[util]};` : null; }],
  ['shrink', mapFamily({ shrink: 'flex-shrink: 1;', 'shrink-0': 'flex-shrink: 0;' })],
  ['grow', mapFamily({ grow: 'flex-grow: 1;', 'grow-0': 'flex-grow: 0;' })],
  ['basis', util => { const m = util.match(/^basis-(.+)$/); if (!m) return null; const v = lengthValue(m[1]); return v === null ? null : `flex-basis: ${v};`; }],
  ['translate-x', util => { const m = util.match(/^(-?)translate-x-(.+)$/); if (!m) return null; const v = lengthValue(m[1] + m[2]); return v === null ? null : `--tw-translate-x: ${v}; ${TRANSFORM}`; }],
  ['translate-y', util => { const m = util.match(/^(-?)translate-y-(.+)$/); if (!m) return null; const v = lengthValue(m[1] + m[2]); return v === null ? null : `--tw-translate-y: ${v}; ${TRANSFORM}`; }],
  ['rotate', util => { const m = util.match(/^(-?)rotate-(\d+)$/); return m ? `--tw-rotate: ${m[1]}${m[2]}deg; ${TRANSFORM}` : null; }],
  ['scale', util => { const m = util.match(/^scale-(\d+)$/); return m ? `--tw-scale-x: ${Number(m[1]) / 100}; --tw-scale-y: ${Number(m[1]) / 100}; ${TRANSFORM}` : null; }],
  ['content-arb', util => (util === "content-['']" ? "--tw-content: ''; content: var(--tw-content);" : null)],
  ['cursor', util => { const m = util.match(/^cursor-(pointer|default|not-allowed|wait|text|move|help|grab)$/); return m ? `cursor: ${m[1]};` : null; }],
  ['select', util => { const m = util.match(/^select-(none|text|all|auto)$/); return m ? `user-select: ${m[1]};` : null; }],
  ['resize', mapFamily({ 'resize-none': 'resize: none;', 'resize-y': 'resize: vertical;', 'resize-x': 'resize: horizontal;', resize: 'resize: both;' })],
  ['list', mapFamily({ 'list-none': 'list-style-type: none;', 'list-disc': 'list-style-type: disc;', 'list-decimal': 'list-style-type: decimal;', 'list-inside': 'list-style-position: inside;', 'list-outside': 'list-style-position: outside;' })],
  ['appearance', mapFamily({ 'appearance-none': 'appearance: none; -webkit-appearance: none; -moz-appearance: none;' })],
  ['grid-cols', util => {
    const m = util.match(/^grid-cols-(\d+|none)$/);
    if (m) return `grid-template-columns: ${m[1] === 'none' ? 'none' : `repeat(${m[1]}, minmax(0, 1fr))`};`;
    const a = util.startsWith('grid-cols-') ? arbitrary(util.slice('grid-cols-'.length)) : null;
    return a ? `grid-template-columns: ${a};` : null;
  }],
  ['grid-rows', util => {
    const m = util.match(/^grid-rows-(\d+)$/);
    if (m) return `grid-template-rows: repeat(${m[1]}, minmax(0, 1fr));`;
    const a = util.startsWith('grid-rows-') ? arbitrary(util.slice('grid-rows-'.length)) : null;
    return a ? `grid-template-rows: ${a};` : null;
  }],
  ['flex-dir', mapFamily({ 'flex-row': 'flex-direction: row;', 'flex-row-reverse': 'flex-direction: row-reverse;', 'flex-col': 'flex-direction: column;', 'flex-col-reverse': 'flex-direction: column-reverse;' })],
  ['flex-wrap', mapFamily({ 'flex-wrap': 'flex-wrap: wrap;', 'flex-wrap-reverse': 'flex-wrap: wrap-reverse;', 'flex-nowrap': 'flex-wrap: nowrap;' })],
  ['place', keyword('place-items', ['place-items'], { center: 'center', start: 'start', end: 'end', stretch: 'stretch' })],
  ['content', keyword('content', ['align-content'], { center: 'center', start: 'flex-start', end: 'flex-end', between: 'space-between', around: 'space-around', evenly: 'space-evenly' })],
  ['items', keyword('items', ['align-items'], { start: 'flex-start', end: 'flex-end', center: 'center', baseline: 'baseline', stretch: 'stretch' })],
  ['justify', keyword('justify', ['justify-content'], { normal: 'normal', start: 'flex-start', end: 'flex-end', center: 'center', between: 'space-between', around: 'space-around', evenly: 'space-evenly' })],
  ['gap', util => { const m = util.match(/^gap-(.+)$/); if (!m) return null; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : `gap: ${v};`; }],
  ['gap-x', util => { const m = util.match(/^gap-x-(.+)$/); if (!m) return null; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : `column-gap: ${v};`; }],
  ['gap-y', util => { const m = util.match(/^gap-y-(.+)$/); if (!m) return null; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : `row-gap: ${v};`; }],
  ['space-x', util => { const m = util.match(/^space-x-(.+)$/); if (!m) return null; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : { decl: `margin-left: ${v};`, selector: s => `${s} > :not([hidden]) ~ :not([hidden])` }; }],
  ['space-y', util => { const m = util.match(/^space-y-(.+)$/); if (!m) return null; const v = lengthValue(m[1], { allowFull: false, allowFractions: false }); return v === null ? null : { decl: `margin-top: ${v};`, selector: s => `${s} > :not([hidden]) ~ :not([hidden])` }; }],
  ['divide-y', util => { const m = util.match(/^divide-y(?:-(\d+))?$/); if (!m) return null; return { decl: `border-top-width: ${m[1] || 1}px;`, selector: s => `${s} > :not([hidden]) ~ :not([hidden])` }; }],
  ['divide-color', util => { const m = util.match(/^divide-(.+)$/); const c = m && resolveColor(m[1]); return c ? { decl: `border-color: ${c};`, selector: s => `${s} > :not([hidden]) ~ :not([hidden])` } : null; }],
  ['overflow', util => { const m = util.match(/^overflow-(auto|hidden|visible|scroll)$/); return m ? `overflow: ${m[1]};` : null; }],
  ['overflow-x', util => { const m = util.match(/^overflow-x-(auto|hidden|visible|scroll)$/); return m ? `overflow-x: ${m[1]};` : null; }],
  ['overflow-y', util => { const m = util.match(/^overflow-y-(auto|hidden|visible|scroll)$/); return m ? `overflow-y: ${m[1]};` : null; }],
  ['truncate', mapFamily({ truncate: 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap;', 'text-ellipsis': 'text-overflow: ellipsis;', 'text-clip': 'text-overflow: clip;' })],
  ['whitespace', util => { const m = util.match(/^whitespace-(normal|nowrap|pre|pre-line|pre-wrap)$/); return m ? `white-space: ${m[1]};` : null; }],
  ['break', mapFamily({ 'break-normal': 'overflow-wrap: normal; word-break: normal;', 'break-words': 'overflow-wrap: break-word;', 'break-all': 'word-break: break-all;' })],
  ['rounded', util => { const m = util.match(/^rounded(?:-(none|sm|md|lg|xl|2xl|3xl|full))?$/); return m ? `border-radius: ${RADII[m[1] || '']};` : null; }],
  ['rounded-side', util => { const m = util.match(/^rounded-(t|r|b|l)(?:-(none|sm|md|lg|xl|2xl|3xl|full))?$/); if (!m) return null; const v = RADII[m[2] || '']; const map = { t: ['top-left', 'top-right'], r: ['top-right', 'bottom-right'], b: ['bottom-left', 'bottom-right'], l: ['top-left', 'bottom-left'] }; return map[m[1]].map(c => `border-${c}-radius: ${v};`).join(' '); }],
  ['rounded-corner', util => { const m = util.match(/^rounded-(tl|tr|bl|br)(?:-(none|sm|md|lg|xl|2xl|3xl|full))?$/); if (!m) return null; const names = { tl: 'top-left', tr: 'top-right', bl: 'bottom-left', br: 'bottom-right' }; return `border-${names[m[1]]}-radius: ${RADII[m[2] || '']};`; }],
  ['border-w', util => { const m = util.match(/^border(?:-(0|2|4|8))?$/); return m ? `border-width: ${m[1] || 1}px;` : null; }],
  ['border-xy', util => { const m = util.match(/^border-([xy])(?:-(0|2|4|8))?$/); if (!m) return null; const w = `${m[2] || 1}px`; return m[1] === 'x' ? `border-left-width: ${w}; border-right-width: ${w};` : `border-top-width: ${w}; border-bottom-width: ${w};`; }],
  ['border-side', util => { const m = util.match(/^border-([trbl])(?:-(0|2|4|8))?$/); if (!m) return null; const names = { t: 'top', r: 'right', b: 'bottom', l: 'left' }; return `border-${names[m[1]]}-width: ${m[2] || 1}px;`; }],
  ['border-style', mapFamily({ 'border-solid': 'border-style: solid;', 'border-dashed': 'border-style: dashed;', 'border-dotted': 'border-style: dotted;', 'border-none': 'border-style: none;' })],
  ['border-color', util => { const m = util.match(/^border-(.+)$/); const c = m && resolveColor(m[1]); return c ? `border-color: ${c};` : null; }],
  ['bg-color', util => { const m = util.match(/^bg-(.+)$/); const c = m && resolveColor(m[1]); return c ? `background-color: ${c};` : null; }],
  ['bg-gradient', util => { const m = util.match(/^bg-gradient-to-(t|tr|r|br|b|bl|l|tl)$/); const dirs = { t: 'top', tr: 'top right', r: 'right', br: 'bottom right', b: 'bottom', bl: 'bottom left', l: 'left', tl: 'top left' }; return m ? `background-image: linear-gradient(to ${dirs[m[1]]}, var(--tw-gradient-stops));` : null; }],
  ['from', util => { const m = util.match(/^from-(.+)$/); const c = m && resolveColor(m[1]); return c ? `--tw-gradient-from: ${c}; --tw-gradient-to: ${rgbTransparent(c)}; --tw-gradient-stops: var(--tw-gradient-from), var(--tw-gradient-to);` : null; }],
  ['via', util => { const m = util.match(/^via-(.+)$/); const c = m && resolveColor(m[1]); return c ? `--tw-gradient-to: ${rgbTransparent(c)}; --tw-gradient-stops: var(--tw-gradient-from), ${c}, var(--tw-gradient-to);` : null; }],
  ['to', util => { const m = util.match(/^to-(.+)$/); const c = m && resolveColor(m[1]); return c ? `--tw-gradient-to: ${c};` : null; }],
  ['p', boxFamily('p', 'padding')],
  ['px', boxFamily('px', ['padding-left', 'padding-right'])],
  ['py', boxFamily('py', ['padding-top', 'padding-bottom'])],
  ['pt', boxFamily('pt', 'padding-top')],
  ['pr', boxFamily('pr', 'padding-right')],
  ['pb', boxFamily('pb', 'padding-bottom')],
  ['pl', boxFamily('pl', 'padding-left')],
  ['text-align', mapFamily({ 'text-left': 'text-align: left;', 'text-center': 'text-align: center;', 'text-right': 'text-align: right;', 'text-justify': 'text-align: justify;' })],
  ['font-family', mapFamily({ 'font-sans': 'font-family: ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji";', 'font-serif': 'font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, serif;', 'font-mono': 'font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;' })],
  ['text-size', util => {
    const m = util.match(/^text-(.+)$/); if (!m) return null;
    if (FONT_SIZES[m[1]]) return `font-size: ${FONT_SIZES[m[1]][0]}; line-height: ${FONT_SIZES[m[1]][1]};`;
    const a = arbitrary(m[1]); return a && /^[\d.]+(px|rem|em)$/.test(a) ? `font-size: ${a};` : null;
  }],
  ['font-weight', util => { const w = { thin: 100, extralight: 200, light: 300, normal: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 }; const m = util.match(/^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/); return m ? `font-weight: ${w[m[1]]};` : null; }],
  ['font-style', mapFamily({ italic: 'font-style: italic;', 'not-italic': 'font-style: normal;' })],
  ['tabular', mapFamily({ 'tabular-nums': 'font-variant-numeric: tabular-nums;' })],
  ['tracking', keyword('tracking', ['letter-spacing'], { tighter: '-0.05em', tight: '-0.025em', normal: '0em', wide: '0.025em', wider: '0.05em', widest: '0.1em' })],
  ['leading', util => { const m = util.match(/^leading-(none|tight|snug|normal|relaxed|loose|\d+)$/); if (!m) return null; const map = { none: '1', tight: '1.25', snug: '1.375', normal: '1.5', relaxed: '1.625', loose: '2' }; return `line-height: ${map[m[1]] || `${Number(m[1]) * 0.25}rem`};`; }],
  ['text-color', util => { const m = util.match(/^text-(.+)$/); const c = m && resolveColor(m[1]); return c ? `color: ${c};` : null; }],
  ['text-transform', mapFamily({ uppercase: 'text-transform: uppercase;', lowercase: 'text-transform: lowercase;', capitalize: 'text-transform: capitalize;', 'normal-case': 'text-transform: none;' })],
  ['text-decoration', mapFamily({ underline: 'text-decoration-line: underline;', overline: 'text-decoration-line: overline;', 'line-through': 'text-decoration-line: line-through;', 'no-underline': 'text-decoration-line: none;' })],
  ['underline-offset', util => { const m = util.match(/^underline-offset-(auto|\d+)$/); return m ? `text-underline-offset: ${m[1] === 'auto' ? 'auto' : `${m[1]}px`};` : null; }],
  ['antialiased', mapFamily({ antialiased: '-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;' })],
  ['align', mapFamily({ 'align-baseline': 'vertical-align: baseline;', 'align-top': 'vertical-align: top;', 'align-middle': 'vertical-align: middle;', 'align-bottom': 'vertical-align: bottom;' })],
  ['self', keyword('self', ['align-self'], { auto: 'auto', start: 'flex-start', end: 'flex-end', center: 'center', stretch: 'stretch', baseline: 'baseline' })],
  ['opacity', util => { const m = util.match(/^opacity-(\d+)$/); return m && Number(m[1]) <= 100 ? `opacity: ${Number(m[1]) / 100};` : null; }],
  ['shadow', util => {
    const m = util.match(/^shadow(?:-(sm|md|lg|xl|2xl|inner|none))?$/); if (!m) return null;
    const v = SHADOWS[m[1] || ''];
    return `--tw-shadow: ${v}; --tw-shadow-colored: ${v.replace(/rgb\(0 0 0 \/ [\d.]+\)/g, 'var(--tw-shadow-color)')}; ${BOX_SHADOW}`;
  }],
  ['shadow-arb', util => {
    const a = util.startsWith('shadow-[') ? arbitrary(util.slice('shadow-'.length)) : null;
    return a && !/^#|^rgb/.test(a) ? `--tw-shadow: ${a}; --tw-shadow-colored: ${a}; ${BOX_SHADOW}` : null;
  }],
  ['shadow-color', util => { const m = util.match(/^shadow-(.+)$/); const c = m && resolveColor(m[1]); return c ? `--tw-shadow-color: ${c}; --tw-shadow: var(--tw-shadow-colored);` : null; }],
  ['ring-w', util => {
    const m = util.match(/^ring(?:-(0|1|2|4|8))?$/); if (!m) return null;
    const w = m[1] === undefined ? 3 : Number(m[1]);
    return `--tw-ring-offset-shadow: var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color); --tw-ring-shadow: var(--tw-ring-inset) 0 0 0 calc(${w}px + var(--tw-ring-offset-width)) var(--tw-ring-color); ${BOX_SHADOW}`;
  }],
  ['ring-inset', mapFamily({ 'ring-inset': '--tw-ring-inset: inset;' })],
  ['ring-color', util => { const m = util.match(/^ring-(.+)$/); const c = m && resolveColor(m[1]); return c ? `--tw-ring-color: ${c};` : null; }],
  ['outline', mapFamily({ 'outline-none': 'outline: 2px solid transparent; outline-offset: 2px;', outline: 'outline-style: solid;' })],
  ['backdrop-blur', util => { const m = util.match(/^backdrop-blur(?:-(none|sm|md|lg|xl|2xl|3xl))?$/); return m ? `-webkit-backdrop-filter: blur(${BLURS[m[1] || '']}); backdrop-filter: blur(${BLURS[m[1] || '']});` : null; }],
  ['blur', util => { const m = util.match(/^blur(?:-(none|sm|md|lg|xl|2xl|3xl))?$/); return m ? `filter: blur(${BLURS[m[1] || '']});` : null; }],
  ['transition', util => {
    const base = 'transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1); transition-duration: 150ms;';
    const map = {
      transition: 'transition-property: color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter;',
      'transition-all': 'transition-property: all;',
      'transition-colors': 'transition-property: color, background-color, border-color, text-decoration-color, fill, stroke;',
      'transition-opacity': 'transition-property: opacity;',
      'transition-shadow': 'transition-property: box-shadow;',
      'transition-transform': 'transition-property: transform;'
    };
    if (util === 'transition-none') return 'transition-property: none;';
    return map[util] ? `${map[util]} ${base}` : null;
  }],
  ['duration', util => { const m = util.match(/^duration-(\d+)$/); return m ? `transition-duration: ${m[1]}ms;` : null; }],
  ['ease', mapFamily({ 'ease-linear': 'transition-timing-function: linear;', 'ease-in': 'transition-timing-function: cubic-bezier(0.4, 0, 1, 1);', 'ease-out': 'transition-timing-function: cubic-bezier(0, 0, 0.2, 1);', 'ease-in-out': 'transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);' })],
  ['delay', util => { const m = util.match(/^delay-(\d+)$/); return m ? `transition-delay: ${m[1]}ms;` : null; }]
];

/* ------------------------------------------------------------------ variants */
const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };
const PSEUDO_CLASS = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', 'focus-within': ':focus-within', active: ':active', disabled: ':disabled', checked: ':checked', first: ':first-child', last: ':last-child', odd: ':nth-child(odd)', even: ':nth-child(even)' };
const PSEUDO_ELEMENT = { after: '::after', before: '::before', file: '::file-selector-button', placeholder: '::placeholder', selection: '::selection', marker: '::marker' };
// Tailwind emits pseudo-elements before pseudo-classes, then interactive states, then breakpoints.
const LAYER = { base: 0, element: 1, peer: 2, hover: 4, focus: 5, 'focus-visible': 6, active: 7, disabled: 8, other: 3 };

function splitVariants(token) {
  const parts = []; let cur = ''; let depth = 0;
  for (const ch of token) {
    if (ch === '[') depth++; if (ch === ']') depth--;
    if (ch === ':' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts;
}
const escapeClass = t => t.replace(/[^a-zA-Z0-9_-]/g, ch => `\\${ch}`);

/** Parse one token into a rule or null. */
function buildRule(token) {
  const parts = splitVariants(token);
  const util = parts.pop();
  if (!util || util.startsWith('!')) return null;
  let familyIndex = -1; let result = null;
  for (let i = 0; i < FAMILIES.length; i++) {
    const out = FAMILIES[i][1](util);
    if (out) { familyIndex = i; result = out; break; }
  }
  if (!result) return null;
  const decl = typeof result === 'string' ? result : result.decl;
  let selector = `.${escapeClass(token)}`;
  let media = null; let layer = LAYER.base; let pseudoElement = ''; let selectionVariant = false;
  const pseudoClasses = []; let peerPrefix = '';
  for (const v of parts) {
    if (BREAKPOINTS[v]) { media = BREAKPOINTS[v]; continue; }
    if (PSEUDO_ELEMENT[v]) {
      if (v === 'selection') selectionVariant = true;
      pseudoElement = PSEUDO_ELEMENT[v]; layer = Math.max(layer, LAYER.element); continue;
    }
    if (PSEUDO_CLASS[v]) { pseudoClasses.push(PSEUDO_CLASS[v]); layer = Math.max(layer, LAYER[v] ?? LAYER.other); continue; }
    const peer = v.match(/^peer-(.+)$/);
    if (peer && PSEUDO_CLASS[peer[1]]) { peerPrefix = `.peer${PSEUDO_CLASS[peer[1]]} ~ `; layer = Math.max(layer, LAYER.peer); continue; }
    return null; // unknown variant → unresolved, reported by caller
  }
  selector = `${peerPrefix}${selector}${pseudoClasses.join('')}`;
  if (typeof result === 'object' && result.selector) selector = result.selector(selector);
  let selectors;
  if (selectionVariant) selectors = [`${selector} *::selection`, `${selector}::selection`];
  else selectors = [`${selector}${pseudoElement}`];
  const content = (pseudoElement === '::after' || pseudoElement === '::before') && !decl.includes('content:') ? ' content: var(--tw-content);' : '';
  return { token, media, layer, familyIndex, css: `${selectors.join(',\n')} { ${decl}${content} }` };
}

/* ------------------------------------------------------------------ preflight */
const PREFLIGHT = `/* Tailwind-v3-compatible preflight (reset) */
*, ::before, ::after { box-sizing: border-box; border-width: 0; border-style: solid; border-color: #e5e7eb; }
::before, ::after { --tw-content: ''; }
html, :host { line-height: 1.5; -webkit-text-size-adjust: 100%; -moz-tab-size: 4; tab-size: 4; font-family: ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"; font-feature-settings: normal; font-variation-settings: normal; -webkit-tap-highlight-color: transparent; }
body { margin: 0; line-height: inherit; }
hr { height: 0; color: inherit; border-top-width: 1px; }
abbr:where([title]) { text-decoration: underline dotted; }
h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }
a { color: inherit; text-decoration: inherit; }
b, strong { font-weight: bolder; }
code, kbd, samp, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; font-feature-settings: normal; font-variation-settings: normal; font-size: 1em; }
small { font-size: 80%; }
sub, sup { font-size: 75%; line-height: 0; position: relative; vertical-align: baseline; }
sub { bottom: -0.25em; }
sup { top: -0.5em; }
table { text-indent: 0; border-color: inherit; border-collapse: collapse; }
button, input, optgroup, select, textarea { font-family: inherit; font-feature-settings: inherit; font-variation-settings: inherit; font-size: 100%; font-weight: inherit; line-height: inherit; letter-spacing: inherit; color: inherit; margin: 0; padding: 0; }
button, select { text-transform: none; }
button, input:where([type='button']), input:where([type='reset']), input:where([type='submit']) { -webkit-appearance: button; background-color: transparent; background-image: none; }
:-moz-focusring { outline: auto; }
:-moz-ui-invalid { box-shadow: none; }
progress { vertical-align: baseline; }
::-webkit-inner-spin-button, ::-webkit-outer-spin-button { height: auto; }
[type='search'] { -webkit-appearance: textfield; outline-offset: -2px; }
::-webkit-search-decoration { -webkit-appearance: none; }
::-webkit-file-upload-button { -webkit-appearance: button; font: inherit; }
summary { display: list-item; }
blockquote, dl, dd, h1, h2, h3, h4, h5, h6, hr, figure, p, pre { margin: 0; }
fieldset { margin: 0; padding: 0; }
legend { padding: 0; }
ol, ul, menu { list-style: none; margin: 0; padding: 0; }
dialog { padding: 0; }
textarea { resize: vertical; }
input::placeholder, textarea::placeholder { opacity: 1; color: #9ca3af; }
button, [role="button"] { cursor: pointer; }
:disabled { cursor: default; }
img, svg, video, canvas, audio, iframe, embed, object { display: block; vertical-align: middle; }
img, video { max-width: 100%; height: auto; }
[hidden] { display: none; }
*, ::before, ::after, ::backdrop {
  --tw-translate-x: 0; --tw-translate-y: 0; --tw-rotate: 0; --tw-skew-x: 0; --tw-skew-y: 0; --tw-scale-x: 1; --tw-scale-y: 1;
  --tw-ring-inset: ; --tw-ring-offset-width: 0px; --tw-ring-offset-color: #fff; --tw-ring-color: rgb(59 130 246 / 0.5);
  --tw-ring-offset-shadow: 0 0 #0000; --tw-ring-shadow: 0 0 #0000; --tw-shadow: 0 0 #0000; --tw-shadow-colored: 0 0 #0000;
}
`;

/* ------------------------------------------------------------------ scan + emit */
// Bracketed arbitrary values (e.g. pb-[max(0.5rem,env(safe-area-inset-bottom))], after:content-['']) stay atomic.
const TOKEN_RE = /(?:[A-Za-z0-9_:/.#%!-]|\[[^\]\s]*\])+/g;
// Tokens that *look* like Tailwind utilities; used only to flag unsupported ones.
const LOOKS_LIKE_UTILITY = /^(?:(?:sm|md|lg|xl|2xl|hover|focus|focus-visible|active|disabled|file|after|before|selection|placeholder|peer-[a-z]+|group-hover):)*(?:-?(?:bg|text|border|ring|shadow|from|via|to|divide|fill|stroke|p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|w|h|min-w|min-h|max-w|max-h|gap|gap-x|gap-y|space-x|space-y|inset|inset-x|inset-y|top|right|bottom|left|z|flex|grid-cols|col-span|rounded|font|leading|tracking|opacity|duration|ease|delay|translate-x|translate-y|rotate|scale|backdrop-blur|blur|items|justify|self|content|overflow|overflow-x|overflow-y|cursor|whitespace|list|order|basis|grow|shrink|outline|underline-offset|decoration|accent|caret|animate|aspect|columns|object|float|clear|isolate|sticky|mix-blend|touch|select|resize|appearance|place|backdrop|hue|saturate|brightness|contrast|grayscale|invert|sepia|drop|snap|will|line|indent|origin|skew|aspect|columns|float|clear|mix|scroll|border-spacing|fill|decoration|motion|print|first|last|odd|even)-[A-Za-z0-9_[\]#./%(),'-]+)$/;
const KEYWORD_UTILITIES = new Set(['block', 'inline-block', 'inline', 'flex', 'inline-flex', 'grid', 'hidden', 'relative', 'absolute', 'fixed', 'sticky', 'static', 'uppercase', 'lowercase', 'capitalize', 'underline', 'italic', 'truncate', 'antialiased', 'border', 'rounded', 'shadow', 'ring', 'transition', 'blur', 'grow', 'shrink', 'sr-only', 'peer', 'group']);
const NOT_TAILWIND = new Set(['peer', 'group', 'w-2g', 'stroke-width', 'stroke-linejoin', 'stroke-linecap', 'stroke-dasharray']); // marker classes / prose fragments with no CSS

function collectTokens(files) {
  const tokens = new Set();
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (let t of text.match(TOKEN_RE) || []) {
      t = t.replace(/[.:]+$/, '');
      if (t) tokens.add(t);
    }
  }
  return tokens;
}

function build() {
  const tokens = collectTokens(SOURCES);
  const rules = []; const unresolved = [];
  for (const token of [...tokens].sort()) {
    const base = splitVariants(token).pop();
    if (NOT_TAILWIND.has(token)) continue;
    const rule = buildRule(token);
    if (rule) rules.push(rule);
    else if (LOOKS_LIKE_UTILITY.test(token) || (KEYWORD_UTILITIES.has(base) && token !== base)) unresolved.push(token);
  }
  const bpOrder = [...new Set(rules.map(r => r.media).filter(Boolean))].sort((a, b) => a - b);
  const cmp = (a, b) => (a.layer - b.layer) || (a.familyIndex - b.familyIndex) || (a.token < b.token ? -1 : a.token > b.token ? 1 : 0);
  const out = [PREFLIGHT, '/* Generated by tools/build-css.cjs — do not edit by hand. Run `npm run build:css`. */'];
  out.push(...rules.filter(r => !r.media).sort(cmp).map(r => r.css));
  for (const bp of bpOrder) {
    out.push(`@media (min-width: ${bp}px) {`);
    out.push(...rules.filter(r => r.media === bp).sort(cmp).map(r => r.css.split('\n').map(l => `  ${l}`).join('\n')));
    out.push('}');
  }
  return { css: `${out.join('\n')}\n`, ruleCount: rules.length, unresolved };
}

if (require.main === module) {
  const { css, ruleCount, unresolved } = build();
  const check = process.argv.includes('--check');
  if (unresolved.length) {
    console.error(`Unresolved utility-like tokens (${unresolved.length}):\n  ${unresolved.join('\n  ')}`);
  }
  if (check) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== css || unresolved.length) { console.error('tailwind-lite.css is stale or incomplete. Run: npm run build:css'); process.exit(1); }
    console.log(`tailwind-lite.css is up to date (${ruleCount} utilities).`);
  } else {
    fs.writeFileSync(OUT, css);
    console.log(`Wrote ${path.relative(ROOT, OUT)}: ${ruleCount} utilities, ${(css.length / 1024).toFixed(1)} KB` + (unresolved.length ? `; ${unresolved.length} unresolved` : ''));
  }
}

module.exports = { build, buildRule, resolveColor };
