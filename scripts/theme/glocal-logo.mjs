// Glocal AI brand assets: wordmark, favicon and drop-in replacements for the HatchWorks logos.
//
//   node scripts/theme/glocal-logo.mjs
//
// The wordmark is drawn from geometric strokes (no fonts, so it renders identically as an <img>):
// a condensed, rounded "GLOCAL" whose O is two interlocking halves (slate teal over magenta,
// echoing Glocal RPO's "think global, work local" link mark), a hairline divider and "AI".
//
// Replacements keep each original file's path and viewBox, so every <img> that pointed at a
// HatchWorks logo keeps exactly the same box; only the artwork inside changes. Outputs go to
// src/public (copied over dist/ last by the build) and src/assets/glocal.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'src', 'assets', 'glocal');
const PUB = path.join(ROOT, 'src', 'public', 'assets', 'wp-content', 'uploads');

// Glocal RPO brand colours (glocalrpo.com: logo + css/style.css)
const C = {
  magenta: '#D91B5C', crimson: '#A70F41', pink: '#FF8FAB',
  slate: '#305868', slateLight: '#7FB0C2', white: '#FFFFFF',
};

// ------------------------------------------------------------------ glyphs
// Each glyph lives in a cell `w` wide, 42 tall; strokes are 8 wide on a 8..34 centreline box.
const T = 8, U = 34, M = 21, R = 7, SW = 8;
const G = {
  G: (x, w) => { const a = x + 4, b = x + w - 4; return `M${b + 4} ${T}H${a + R}Q${a} ${T} ${a} ${T + R}V${U - R}Q${a} ${U} ${a + R} ${U}H${b - R}Q${b} ${U} ${b} ${U - R}V${M}H${(a + b) / 2 + 1}`; },
  L: (x, w) => { const a = x + 4, b = x + w - 4; return `M${a} 4V${U}H${b + 4}`; },
  C: (x, w) => { const a = x + 4, b = x + w - 4; return `M${b + 4} ${T}H${a + R}Q${a} ${T} ${a} ${T + R}V${U - R}Q${a} ${U} ${a + R} ${U}H${b + 4}`; },
  A: (x, w) => { const a = x + 4, b = x + w - 4; return `M${a} 38V${T + R}Q${a} ${T} ${a + R} ${T}H${b - R}Q${b} ${T} ${b} ${T + R}V38M${a} ${M + 1}H${b}`; },
  I: (x, w) => `M${x + w / 2} 4V38`,
  B: (x, w) => { const a = x + 4, b = x + w - 4; return `M${a} 4V${U}H${b - 6}Q${b} ${U} ${b} ${U - 6.5}Q${b} ${M} ${b - 6} ${M}H${a}M${a} ${T}H${b - 8}Q${b - 2} ${T} ${b - 2} ${T + 6.5}Q${b - 2} ${M} ${b - 8} ${M}`; },
  S: (x, w) => { const a = x + 4, b = x + w - 4; return `M${b + 4} ${T}H${a + 6.5}Q${a} ${T} ${a} ${T + 6.5}Q${a} ${M} ${a + 6.5} ${M}H${b - 6.5}Q${b} ${M} ${b} ${M + 6.5}Q${b} ${U} ${b - 6.5} ${U}H${a - 4}`; },
};
// The O: two interlocking halves. Top half passes over the bottom on the left, under it on the right.
function oGlyph(x, w, top, bottom) {
  const a = x + 4, b = x + w - 4;
  const topD = `M${a} ${M + 6}V${T + R}Q${a} ${T} ${a + R} ${T}H${b - R}Q${b} ${T} ${b} ${T + R}V${M + 6}`;
  const botD = `M${a} ${M - 6}V${U - R}Q${a} ${U} ${a + R} ${U}H${b - R}Q${b} ${U} ${b} ${U - R}V${M - 6}`;
  return `<path d="${botD}" stroke="${bottom}"/><path d="${topD}" stroke="${top}"/>` +
    `<path d="M${b} ${M - 6}V${M + 7}" stroke="${bottom}"/>`;
}

const WORD = [['G', 40], ['L', 32], ['O', 40], ['C', 38], ['A', 40], ['L', 32]];
const GAP = 7;

/** Returns { w, h, body } for the wordmark. tone: 'light' (for dark grounds) or 'dark'. */
function wordmark(tone, suffix = ['A', 'I']) {
  const ink = tone === 'light' ? C.white : C.slate;
  const ring = tone === 'light' ? C.slateLight : C.slate;
  const lead = tone === 'light' ? '#F0457F' : C.magenta;    // magenta lifted slightly on dark grounds
  let x = 0, parts = [];
  WORD.forEach(([g, w], i) => {
    if (g === 'O') parts.push(oGlyph(x, w, ring, lead));
    else parts.push(`<path d="${G[g](x, w)}" stroke="${i < 2 ? lead : ink}"/>`);
    x += w + GAP;
  });
  x += 8;
  parts.push(`<path d="M${x} 6V36" stroke="${ink}" stroke-opacity=".38" stroke-width="2.5"/>`);
  x += 16;
  const grad = tone === 'light' ? [C.magenta, C.pink] : [C.crimson, C.magenta];
  const widths = { A: 40, I: 16, L: 32, B: 38, S: 38 };
  const sx = x;
  suffix.forEach(g => { if (g === ' ') { x += 12; return; } parts.push(`<path d="${G[g](x, widths[g])}" stroke="url(#gx-ai-${tone})"/>`); x += widths[g] + GAP; });
  x -= GAP;
  const defs = `<defs><linearGradient id="gx-ai-${tone}" x1="${sx}" y1="38" x2="${x}" y2="4" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0" stop-color="${grad[0]}"/><stop offset="1" stop-color="${grad[1]}"/></linearGradient></defs>`;
  return { w: x, h: 42, body: defs + `<g fill="none" stroke-width="${SW}" stroke-linejoin="round">${parts.join('')}</g>` };
}

const svg = (vb, inner, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${extra}>${inner}</svg>\n`;

/** Wordmark fitted into an existing viewBox (same box as the logo it replaces). */
function fitted(vbW, vbH, tone, align = 'xMinYMid', suffix) {
  const m = wordmark(tone, suffix);
  return svg(`0 0 ${vbW} ${vbH}`,
    `<title>Glocal AI</title><svg x="0" y="0" width="${vbW}" height="${vbH}" viewBox="-1 -1 ${m.w + 2} ${m.h + 2}" preserveAspectRatio="${align} meet">${m.body}</svg>`);
}

// The favicon: the interlocking O on a slate tile.
function favicon() {
  const s = 64, a = 20, b = 44, t = 15, u = 49, mid = 32, r = 9;
  const top = `M${a} ${mid + 7}V${t + r}Q${a} ${t} ${a + r} ${t}H${b - r}Q${b} ${t} ${b} ${t + r}V${mid + 7}`;
  const bot = `M${a} ${mid - 7}V${u - r}Q${a} ${u} ${a + r} ${u}H${b - r}Q${b} ${u} ${b} ${u - r}V${mid - 7}`;
  return svg(`0 0 ${s} ${s}`,
    `<title>Glocal AI</title><defs><linearGradient id="gx-fav" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3B6B7E"/><stop offset="1" stop-color="#1E3A46"/></linearGradient></defs>` +
    `<rect width="64" height="64" rx="14" fill="url(#gx-fav)"/>` +
    `<g fill="none" stroke-width="9" stroke-linejoin="round"><path d="${bot}" stroke="#FF4F86"/><path d="${top}" stroke="#E6F1F5"/><path d="M${b} ${mid - 7}V${mid + 8}" stroke="#FF4F86"/></g>`);
}

// ------------------------------------------------------------------ write
await fs.mkdir(OUT, { recursive: true });
const files = {};
const light = wordmark('light'), dark = wordmark('dark');
files[path.join(OUT, 'glocal-ai-logo-light.svg')] = svg(`-1 -1 ${light.w + 2} 44`, `<title>Glocal AI</title>${light.body}`);
files[path.join(OUT, 'glocal-ai-logo-dark.svg')] = svg(`-1 -1 ${dark.w + 2} 44`, `<title>Glocal AI</title>${dark.body}`);
files[path.join(OUT, 'favicon.svg')] = favicon();
// Header logo (same box as the old one): light ink for Night, slate ink for the light Day header
files[path.join(OUT, 'glocal-ai-logo-header.svg')] = fitted(476.806, 55.314, 'light');
files[path.join(OUT, 'glocal-ai-logo-header-day.svg')] = fitted(476.806, 55.314, 'dark');

// Same-box replacements for the HatchWorks logos. The file at the original path is drawn for the
// ground it was designed for; its twin (for the other mode, swapped in by theme.css) has the
// opposite ink. Day pages are light throughout and Night pages dark, so: light-ink originals get a
// slate "-day" twin, slate-ink originals a light "-night" twin.
const REPL = [
  // [path under uploads, viewBox w, h, original ink, suffix]
  ['2026/04/HatchWorks-AIor.svg', 476.806, 55.314, 'light'],        // resource pages (white)
  ['2024/07/HatchWorks-AI.svg', 268.08, 34.24, 'light'],            // landing pages (white)
  ['2024/06/HatchworksAI.svg', 397.96, 50.82, 'dark'],              // case studies, careers (dark ink)
  ['2024/11/HWAI-LABS.svg', 484.5, 47.2, 'dark', ['A', 'I', ' ', 'L', 'A', 'B', 'S']], // events (dark ink)
];
for (const [rel, w, h, tone, suffix] of REPL) {
  files[path.join(PUB, rel)] = fitted(w, h, tone, 'xMinYMid', suffix);
  const twin = tone === 'light' ? ['-day.svg', 'dark'] : ['-night.svg', 'light'];
  files[path.join(OUT, path.basename(rel).replace('.svg', twin[0]))] = fitted(w, h, twin[1], 'xMinYMid', suffix);
}
for (const [f, t] of Object.entries(files)) {
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, t);
}

// PNG renders (favicons + the white PNG logos and their Day twins) through headless Chrome.
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
async function png(svgText, w, h, out) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${w}px;height:${h}px}</style>` +
    `<img src="data:image/svg+xml;base64,${Buffer.from(svgText).toString('base64')}">`);
  await page.waitForFunction(() => document.images[0].complete);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
}
const fav = favicon();
await png(fav, 32, 32, path.join(OUT, 'favicon-32.png'));
await png(fav, 192, 192, path.join(OUT, 'favicon-192.png'));
await png(fav, 180, 180, path.join(OUT, 'apple-touch-icon.png'));
for (const [name, w, h] of [['hatchworks-white-logo', 500, 80], ['hatchworks-white-logo-300x48', 300, 48]]) {
  await png(fitted(w, h, 'light'), w, h, path.join(PUB, '2022/10', name + '.png'));
  await png(fitted(w, h, 'dark'), w, h, path.join(OUT, name + '-day.png'));
}
await browser.close();
console.log(`Wrote ${Object.keys(files).length} SVGs and 7 PNGs`);
