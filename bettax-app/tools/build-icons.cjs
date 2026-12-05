#!/usr/bin/env node
/*
 * Generates BetTax's icon files from one vector mark (no fonts involved, so it renders the same everywhere):
 *   icon.svg                   rounded tile, used as the browser tab icon and an "any" manifest icon
 *   icon-192.png, icon-512.png "any" install icons (rounded tile, transparent corners)
 *   icon-maskable-512.png      full-bleed square with the mark inside Android's safe zone
 *   apple-touch-icon.png       180x180 full-bleed square (iOS applies its own rounding; transparency becomes black)
 *
 * Needs the `sharp` package only when regenerating:  npm i --no-save sharp && node tools/build-icons.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
let sharp;
try { sharp = require('sharp'); } catch (_) { sharp = require('/opt/npm-tools/node_modules/sharp'); }

const ROOT = path.resolve(__dirname, '..');
const GRADIENT = '<defs><linearGradient id="bg" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#059669"/><stop offset="50%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient></defs>';
// A bold "B" drawn with strokes: stem plus two bowls. Centered on (256, 256) in a 512 box.
const MARK = '<g fill="none" stroke="#ffffff" stroke-width="48" stroke-linejoin="round" transform="translate(-20 0)"><path d="M196 132V380"/><path d="M196 156H290a44 44 0 0 1 0 88H196"/><path d="M196 244H300a56 56 0 0 1 0 112H196"/></g>';
const svg = ({ rounded, markScale }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${GRADIENT}<rect width="512" height="512"${rounded ? ' rx="112"' : ''} fill="url(#bg)"/><g transform="translate(256 256) scale(${markScale}) translate(-256 -256)">${MARK}</g></svg>`;

(async () => {
  const any = svg({ rounded: true, markScale: 1 });
  const bleed = svg({ rounded: false, markScale: 0.72 }); // inside the central ~80% safe zone for maskable icons
  fs.writeFileSync(path.join(ROOT, 'icon.svg'), any + '\n');
  const out = async (name, source, size) => sharp(Buffer.from(source), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(ROOT, name));
  await out('icon-192.png', any, 192);
  await out('icon-512.png', any, 512);
  await out('icon-maskable-512.png', bleed, 512);
  await out('apple-touch-icon.png', svg({ rounded: false, markScale: 0.82 }), 180);
  console.log('Wrote icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png');
})();
