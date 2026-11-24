// Editorial monochrome theme: a build-time colour remap applied to everything in dist/.
//
// The imported pages hard-code their palette in thousands of places (page CSS, inline styles,
// CSS strings inside scripts), so instead of overriding selectors one by one we rewrite each
// colour according to the role it plays where it is used:
//
//   background  light surfaces -> pure white, dark surfaces -> charcoal,
//               bright accents -> metallic silver, deep accents -> graphite
//   text        dark text -> charcoal / graphite, light text -> white / soft silver,
//               bright accents -> silver, deep accents -> graphite
//   border      fine grey hairlines, accents -> silver
//   shadow      neutral shadows softened, coloured glows -> faint neutral shadow
//
// Only colour values change; no selector, property or layout value is touched.
import fs from 'node:fs/promises';
import path from 'node:path';

// Palette (HSL hue / saturation). Lightness is derived from each original colour.
const P = {
  charcoal: { h: 220, s: 0.05 },  // #1b1c1f family
  graphite: { h: 220, s: 0.06 },  // #303236 family
  paper: { h: 220, s: 0.03 },     // white / #f6f6f7 family
  silver: { h: 214, s: 0.1 },     // metallic #b6bbc2, a faint cool cast
  ink: { h: 220, s: 0.04 },       // text greys
};
const INK = '#17181a';          // text placed on silver surfaces
const SKIP = /(^|[\\/])(theme\.css|theme\.js)$/;

// ---------------------------------------------------------------- colour maths
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l, c: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l, c: d };
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

function parse(tok) {
  const t = tok.toLowerCase();
  if (t === 'white') return { r: 1, g: 1, b: 1, a: 1, hex: true };
  if (t === 'black') return { r: 0, g: 0, b: 0, a: 1, hex: true };
  if (t[0] === '#') {
    let h = t.slice(1);
    if (h.length <= 4) h = [...h].map(c => c + c).join('');
    const n = i => parseInt(h.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1, hex: true };
  }
  const parts = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean);
  const ch = v => (v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v) / 255);
  const al = v => (v === undefined ? 1 : v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v));
  return { r: ch(parts[0]), g: ch(parts[1]), b: ch(parts[2]), a: al(parts[3]), hex: false };
}

function format([r, g, b], a, asHex) {
  const to = v => Math.round(clamp(v, 0, 1) * 255);
  if (a >= 0.999 && asHex) return '#' + [r, g, b].map(v => to(v).toString(16).padStart(2, '0')).join('');
  return `rgba(${to(r)}, ${to(g)}, ${to(b)}, ${+a.toFixed(3)})`;
}

const isRed = ({ h, s, c }) => c > 0.25 && s > 0.45 && (h < 12 || h > 340);   // errors keep their red
const isAccent = ({ c, l }) => c >= 0.12 && l > 0.18;

/**
 * Map one colour for a role. Returns { value, lime } where lime = a solid silver surface
 * (the flag keeps its historical name) whose text must switch to INK.
 *
 * Keeps the site's light/dark rhythm: light surfaces become pure white, dark surfaces become
 * charcoal / graphite, and text keeps the same contrast direction it had. Every hue collapses
 * into a near-neutral scale; only accents keep a faint cool cast so they read as metallic silver.
 */
export function mapColor(tok, role) {
  const p = parse(tok);
  if ([p.r, p.g, p.b, p.a].some(Number.isNaN)) return { value: tok, lime: false };
  const hsl = rgbToHsl(p.r, p.g, p.b);
  const { l } = hsl;
  if (p.a === 0) return { value: tok, lime: false };
  if (isRed(hsl)) return { value: tok, lime: false };

  const out = (h, s, L, a = p.a, hex = p.hex) => format(hslToRgb(h, s, clamp(L, 0, 1)), a, hex);
  const accent = isAccent(hsl);

  // Minimal shadows: neutral ones are softened, coloured glows become a faint neutral shadow.
  if (role === 'shadow') {
    if (accent) return { value: out(P.ink.h, 0.05, 0.08, p.a * 0.35, false), lime: false };
    return { value: format([p.r, p.g, p.b], p.a * 0.6, false), lime: false };
  }

  // Translucent neutral overlays (white veils, black scrims, hairlines) keep working because the
  // light/dark rhythm of each section is preserved. Tinted dark scrims (navy veils) are made
  // neutral so they don't show as coloured bands.
  if (!accent && p.a < 0.9 && role !== 'text' && role !== 'var') {
    if ((role === 'bg' || role === 'grad') && l < 0.3 && hsl.c > 0.02)
      return { value: out(P.charcoal.h, P.charcoal.s, 0.07 + l * 0.4), lime: false };
    return { value: tok, lime: false };
  }

  const charcoal = L => out(P.charcoal.h, P.charcoal.s, L);    // dark surfaces
  const paper = L => out(P.paper.h, P.paper.s, L);             // light surfaces
  const silver = (L, s = P.silver.s) => out(P.silver.h, s, L); // metallic accents
  const graphite = L => out(P.graphite.h, P.graphite.s, L);    // deep accents

  switch (role) {
    case 'grad': {
      // Gradient stops: dark washes become charcoal, bright glows a faint silver haze.
      if (!accent) return mapColor(tok, 'bg');
      if (l > 0.8) return { value: paper(0.955), lime: false };
      if (l < 0.4) return { value: charcoal(0.06 + l * 0.32), lime: false };
      const a = p.a >= 0.85 ? p.a : p.a * 0.22;
      return { value: out(P.silver.h, 0.1, 0.8, a, false), lime: false };
    }
    case 'bg': {
      if (accent && l > 0.8) return { value: paper(0.955), lime: false };
      if (accent && l < 0.25) return { value: charcoal(0.07 + l * 0.4), lime: false };
      if (accent && l < 0.42) return { value: graphite(0.2 + (l - 0.3) * 0.3), lime: false };
      if (accent) return { value: silver(0.78 + (l - 0.5) * 0.1), lime: p.a >= 0.85 };
      if (l >= 0.5) return { value: l > 0.995 ? format([1, 1, 1], p.a, p.hex) : paper(1 - (1 - l) * 0.55), lime: false };
      return { value: charcoal(0.07 + l * 0.4), lime: false };
    }
    case 'border': {
      if (accent) return { value: silver(clamp(0.68 + (l - 0.45) * 0.2, 0.62, 0.8)), lime: false };
      if (l >= 0.5) return { value: out(P.paper.h, 0.05, 0.885 + (l - 0.88) * 0.5), lime: false };
      return { value: out(P.charcoal.h, 0.05, 0.18 + l * 0.4), lime: false };
    }
    default: { // text
      if (accent && l > 0.8) return { value: silver(0.85, 0.12), lime: false };
      if (accent && l < 0.4) return { value: graphite(0.26), lime: false };
      if (accent) return { value: silver(0.72), lime: false };
      if (l < 0.45) return { value: out(P.ink.h, 0.04, 0.1 + l * 0.55), lime: false };
      if (l < 0.6) return { value: out(P.ink.h, 0.03, l), lime: false };
      return { value: out(P.ink.h, 0.025, 0.62 + (l - 0.6) * 0.9), lime: false };
    }
  }
}

// ---------------------------------------------------------------- CSS rewriting
const COLOR_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|rgba?\(\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*(?:[,/]\s*[\d.]+%?\s*)?\)|(?<![\w-])(?:white|black)(?![\w-])/gi;
const COLORISH_PROP = /^(--|color|background|border|outline|fill|stroke|box-shadow|text-shadow|caret|accent|stop-color|column-rule|text-decoration|-webkit-text)/i;
const VAR_RE = /var\(\s*(--[\w-]+)\s*((?:,(?:[^()]|\([^()]*\))*)?)\)/g;

function roleOf(prop) {
  const p = prop.toLowerCase();
  if (p.startsWith('--')) {
    if (/background|bg/.test(p)) return 'bg';
    if (/border|outline|divider|rule/.test(p)) return 'border';
    if (/shadow|glow/.test(p)) return 'shadow';
    return 'var';
  }
  if (p.startsWith('background')) return 'bg';
  if (/^(border|outline|column-rule)/.test(p)) return 'border';
  if (/shadow|^filter$/.test(p)) return 'shadow';
  return 'text';
}

const SKIP_PROPS = /^(content|font|src|grid|transition|animation|will-change|mask|clip-path|counter|quotes)/i;

function mapValue(value, role, prop) {
  let lime = false;
  if (role === 'bg' && /gradient\(/i.test(value)) role = 'grad';
  const keywordsOk = COLORISH_PROP.test(prop);
  const out = value.replace(COLOR_RE, (m, off, s) => {
    if (/^[a-z]/i.test(m) && !keywordsOk) return m;
    if (s.slice(Math.max(0, off - 4), off) === 'url(') return m;
    const r = mapColor(m, role);
    if (r.lime) lime = true;
    return r.value;
  });
  return { out, lime };
}

/** State gathered across files: custom properties that hold colours. */
export function createTheme() {
  const colorVars = new Set();   // --x defined with a colour (role 'var')
  const limeVars = new Set();    // --x whose background alias is solid lime

  const DECL_RE = /(^|[{;\s"'])(--[\w-]+|-?[a-zA-Z][\w-]*)(\s*:\s*)([^;{}"']+?)(?=\s*(?:!important\s*)?[;}"']|\s*$)/g;

  function collect(text) {
    for (const m of text.matchAll(DECL_RE)) {
      const [, , prop, , value] = m;
      if (prop.startsWith('--') && roleOf(prop) === 'var' && COLOR_RE.test(value)) {
        colorVars.add(prop);
        COLOR_RE.lastIndex = 0;
        const bg = mapValue(value, 'bg', prop);
        if (bg.lime) limeVars.add(prop);
      }
      COLOR_RE.lastIndex = 0;
    }
  }

  // Rewrites the declarations inside one block body. Returns the new body.
  function rewriteBody(body) {
    let lime = false;
    const textDecls = [];
    // Gradient-filled headings (background-clip: text) paint letters, so their colours are text.
    const clipText = /background-clip\s*:\s*text/i.test(body);
    let out = body.replace(DECL_RE, (all, lead, prop, sep, value) => {
      if (SKIP_PROPS.test(prop)) return all;
      let role = roleOf(prop);
      if (clipText && role === 'bg') role = 'text';
      let v = value;
      if (role === 'bg' || role === 'border') {
        const suffix = role === 'bg' ? '-bg' : '-bd';
        v = v.replace(VAR_RE, (vm, name, fb) => {
          if (!colorVars.has(name)) return vm;
          if (role === 'bg' && limeVars.has(name) && !/gradient\(/i.test(v)) lime = true;
          return `var(${name}${suffix}, var(${name}${fb}))`;
        });
      }
      if (role === 'var') {
        if (!COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; return all; }
        COLOR_RE.lastIndex = 0;
        const t = mapValue(v, 'text', prop).out, b = mapValue(v, 'bg', prop).out, d = mapValue(v, 'border', prop).out;
        return `${lead}${prop}${sep}${t};${prop}-bg:${b};${prop}-bd:${d}`;
      }
      const r = mapValue(v, role === 'var' ? 'text' : role, prop);
      if (role === 'bg' && r.lime) lime = true;
      if (role === 'text' && /^color$/i.test(prop)) textDecls.push(prop);
      return `${lead}${prop}${sep}${r.out}`;
    });
    if (lime) {
      // Text sitting on a lime surface must be dark to stay legible.
      if (textDecls.length) out = out.replace(/(^|[;{\s])color(\s*:\s*)[^;}!]+/i, `$1color$2${INK}`);
      else if (!/(^|[;\s])color\s*:/i.test(out)) out = out.replace(/;?\s*$/, m => `;color:${INK}` + (m.includes(';') ? '' : ''));
    }
    return out;
  }

  function css(text) {
    return text.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => {
      if (/@font-face|@keyframes/i.test(sel)) return all;
      return `${sel}{${rewriteBody(body)}}`;
    });
  }

  function html(text) {
    return text
      .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, body, c) => a + css(body) + c)
      .replace(/(<script\b(?![^>]*\bsrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, a, body, c) => a + js(body) + c)
      .replace(/(\sstyle\s*=\s*)(["'])([\s\S]*?)\2/gi, (_, a, q, body) => a + q + rewriteBody(body.replace(/&quot;/g, '\u0001')).replace(/\u0001/g, '&quot;') + q)
      .replace(/(\s(?:fill|stroke|stop-color|color)\s*=\s*)(["'])(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\2/gi,
        (all, a, q, c) => a + q + mapColor(c, 'text').value + q);
  }

  function js(text) {
    // CSS embedded in strings (e.g. 'P .x{color:#fff}') plus standalone colour literals.
    let out = text.replace(/(['"`])((?:\\.|(?!\1)[^\\\n])*?\{(?:\\.|(?!\1)[^\\\n])*?\})\1/g, (all, q, s) => q + css(s) + q);
    out = out.replace(/(['"`])(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+\s*)?\))\1/g,
      (all, q, c) => q + mapColor(c, 'text').value + q);
    // Bare 'r,g,b' strings used to build canvas colours ('rgba(' + TEAL + ',.5)'); accents only.
    out = out.replace(/(['"])(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\1/g, (all, q, r, g, b) => {
      const c = `rgb(${r},${g},${b})`, p = parse(c), hsl = rgbToHsl(p.r, p.g, p.b);
      if (!isAccent(hsl) || isRed(hsl)) return all;
      const m = parse(mapColor(c, 'text').value);
      return q + [m.r, m.g, m.b].map(v => Math.round(v * 255)).join(',') + q;
    });
    return out;
  }

  return { collect, css, html, js };
}

// ---------------------------------------------------------------- dist walker
async function* walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

export async function themeDist(dist) {
  const theme = createTheme();
  const files = [];
  for await (const f of walk(dist)) {
    if (SKIP.test(f)) continue;
    const ext = path.extname(f).toLowerCase();
    const isVendorJs = ext === '.js' && f.includes(`${path.sep}assets${path.sep}`);
    if ((ext === '.css' || ext === '.html' || ext === '.js') && !isVendorJs) files.push([f, ext]);
  }
  const texts = await Promise.all(files.map(([f]) => fs.readFile(f, 'utf8')));
  texts.forEach((t, i) => { if (files[i][1] === '.css') theme.collect(t); });
  texts.forEach((t, i) => { if (files[i][1] !== '.css') theme.collect(t); });
  let changed = 0;
  await Promise.all(files.map(async ([f, ext], i) => {
    const t = texts[i];
    const out = ext === '.css' ? theme.css(t) : ext === '.html' ? theme.html(t) : theme.js(t);
    if (out !== t) { changed++; await fs.writeFile(f, out); }
  }));
  return changed;
}
