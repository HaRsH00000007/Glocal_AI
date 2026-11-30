// Glocal AI theme: a build-time colour remap applied to everything in dist/, with Day and Night
// palettes switchable at runtime.
//
// The imported pages hard-code their palette in thousands of places (page CSS, inline styles,
// CSS strings inside scripts), so instead of overriding selectors one by one we rewrite each
// colour according to the role it plays where it is used. Every colour is mapped twice, once per
// mode; when the two differ the colour is replaced by a custom property (var(--gxN)) whose Day and
// Night values live in /styles/glocal-palette.css, switched by <html data-theme="day|night">.
//
// Palette taken from glocalrpo.com: magenta #D91B5C, slate teal #305868, crimson #A70F41,
// blush #FF8FAB / #FFC2D1, charcoal #1D1D1D, off-white #F8F8F8.
//
//   Day    every neutral surface -> white / soft cool off-white (the darker the original, the
//          more it reads as a tinted panel), every neutral text -> slate ink, scrims -> white
//          veils; buttons -> Glocal magenta, tinted panels -> blush / pale slate,
//          accent text -> magenta (blush pink where it lands on a dark surface, theme.js)
//   Night  light surfaces -> raised slate charcoal, dark surfaces -> deep charcoal,
//          buttons -> Glocal magenta, pale tints -> dark rose; dark text -> soft white,
//          accent text -> blush pink
//
// Only colour values change; no selector, property or layout value is touched.
import fs from 'node:fs/promises';
import path from 'node:path';

const INK = '#ffffff';          // text placed on solid magenta surfaces
const SKIP = /(^|[\\/])(theme\.css|theme\.js|glocal-palette\.css)$/;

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

// Hue / saturation families (lightness is derived from each original colour)
const H = {
  slate: 197,      // #305868 slate teal
  ink: 200,        // slate ink / charcoal greys
  magenta: 339,    // #D91B5C
  pink: 345,       // #FF8FAB blush
  blush: 340,      // warm white
};

/**
 * Map one colour for a role in one mode. Returns { value, lime } where lime = a solid magenta
 * surface (the flag keeps its historical name) whose text must switch to INK.
 */
function mapMode(p, hsl, role, mode) {
  return mode === 'night' ? mapNight(p, hsl, role) : mapDay(p, hsl, role);
}

const tools = p => ({
  out: (h, s, L, a = p.a, hex = p.hex) => format(hslToRgb(h, s, clamp(L, 0, 1)), a, hex),
  R: v => ({ value: v, lime: false }),
});

// Day: an all-light Glocal page. Neutral surfaces become white / cool off-white, keeping the
// original elevation order (raised panels lighter than the page), neutral text becomes slate ink
// (muted greys stay lighter), and translucent scrims swap polarity so text over photos and video
// keeps its contrast.
function mapDay(p, hsl, role) {
  const { l } = hsl;
  const { out, R } = tools(p);
  const accent = isAccent(hsl);
  const magenta = (L = 0.46) => out(H.magenta, 0.78, L);

  if (role === 'shadow') {
    if (accent) return R(out(H.magenta, 0.8, 0.52, p.a * 0.3, false));
    return R(out(H.slate, 0.4, 0.18, p.a * 0.42, false));
  }

  if (!accent && p.a < 0.9 && role !== 'text' && role !== 'var') {
    if (role === 'bg' || role === 'grad') {
      if (l < 0.5) return R(out(H.ink, 0.2, 0.985, p.a, false));                  // dark scrim -> white veil
      if (p.a >= 0.5) return R(out(H.ink, 0.2, 0.985, p.a, false));              // light panel stays light
      return R(out(H.slate, 0.35, 0.22, Math.min(1, p.a * 0.75), false));        // faint highlight -> faint slate tint
    }
    if (role === 'border' && l >= 0.5) return R(out(H.slate, 0.3, 0.2, Math.min(1, p.a * 1.3), false));
    return R(p.orig);
  }

  switch (role) {
    case 'grad': {
      if (!accent) return mapDay(p, hsl, 'bg');
      if (l > 0.8) return R(out(H.blush, 0.8, 0.955));
      if (l < 0.4) return R(out(H.slate, 0.35, 0.95 - l * 0.12));
      const a = p.a >= 0.85 ? p.a : p.a * 0.3;
      return R(out(H.magenta, 0.78, 0.52, a, false));
    }
    case 'bg': {
      if (accent && l > 0.8) return R(out(H.blush, 0.8, 0.955));
      if (accent && l < 0.25) return R(out(H.slate, 0.3, 0.955 - l * 0.2));
      if (accent && l < 0.42) return { value: out(H.slate, 0.37, 0.3), lime: p.a >= 0.85 };   // #305868
      if (accent) return { value: magenta(0.47 + (l - 0.5) * 0.08), lime: p.a >= 0.85 };
      if (l < 0.5) return R(out(H.ink, 0.2, 0.945 + Math.min(l, 0.2) * 0.27));
      return R(out(H.ink, 0.15, 0.975 + (l - 0.5) * 0.04));
    }
    case 'border': {
      if (accent) return R(out(H.magenta, 0.72, clamp(0.58 + (l - 0.45) * 0.2, 0.52, 0.68)));
      if (l < 0.5) return R(out(H.ink, 0.15, 0.87 - l * 0.15));
      return R(out(H.ink, 0.12, 0.86 + (l - 0.86) * 0.5));
    }
    default: { // text
      if (accent && l < 0.4) return R(out(H.magenta, 0.8, 0.36));
      if (accent) return R(magenta(0.45));
      if (l < 0.45) return R(out(H.ink, 0.38, 0.12 + l * 0.5));
      if (l < 0.6) return R(out(H.ink, 0.12, 0.44));
      return R(out(H.ink, 0.35, 0.1 + (1 - l) * 0.95));
    }
  }
}

// Night: deep charcoal grounds, raised slate-charcoal panels, soft white text, blush accents.
function mapNight(p, hsl, role) {
  const { l } = hsl;
  const { out, R } = tools(p);
  const accent = isAccent(hsl);
  const magenta = (L = 0.48) => out(H.magenta, 0.78, L);
  const pink = (L = 0.78, s = 1) => out(H.pink, s, L);

  if (role === 'shadow') {
    if (accent) return R(out(H.magenta, 0.8, 0.52, p.a * 0.45, false));
    return R(out(H.ink, 0.4, Math.min(l, 0.04), Math.min(1, p.a * 0.95), false));
  }

  // Translucent neutral overlays: dark ones keep working on dark grounds; light veils become
  // charcoal veils and dark hairlines faint light ones.
  if (!accent && p.a < 0.9 && role !== 'text' && role !== 'var') {
    if ((role === 'bg' || role === 'grad') && l < 0.3 && hsl.c > 0.02) return R(out(H.ink, 0.3, 0.05 + l * 0.3));
    if ((role === 'bg' || role === 'grad') && l >= 0.5 && p.a >= 0.5) return R(out(H.ink, 0.22, 0.085 + (l - 0.5) * 0.2, p.a, false));
    if (role === 'border' && l < 0.5) return R(out(H.ink, 0.25, 0.9, p.a * 0.9, false));
    return R(p.orig);
  }

  switch (role) {
    case 'grad': {
      if (!accent) return mapNight(p, hsl, 'bg');
      if (l > 0.8) return R(out(H.blush, 0.35, 0.17));
      if (l < 0.4) return R(out(H.ink, 0.35, 0.05 + l * 0.3));
      const a = p.a >= 0.85 ? p.a : p.a * 0.3;
      return R(out(H.magenta, 0.78, 0.52, a, false));
    }
    case 'bg': {
      if (accent && l > 0.8) return R(out(H.blush, 0.35, 0.17));
      if (accent && l < 0.25) return R(out(H.ink, 0.3, 0.05 + l * 0.3));
      if (accent && l < 0.42) return { value: out(H.slate, 0.37, 0.24), lime: p.a >= 0.85 };
      if (accent) return { value: magenta(0.47 + (l - 0.5) * 0.08), lime: p.a >= 0.85 };
      if (l >= 0.5) return R(out(H.ink, 0.22, 0.085 + (l - 0.5) * 0.2));
      return R(out(H.ink, 0.3, 0.05 + l * 0.3));
    }
    case 'border': {
      if (accent) return R(pink(0.7, 0.85));
      if (l >= 0.5) return R(out(H.ink, 0.15, l > 0.97 ? 0.7 : 0.26 + (l - 0.5) * 0.2));
      return R(out(H.ink, 0.2, 0.16 + l * 0.3));
    }
    default: { // text
      if (accent && l > 0.8) return R(pink(0.88));
      if (accent && l < 0.4) return R(pink(0.74));
      if (accent) return R(pink(0.78));
      if (l < 0.45) return R(out(H.ink, 0.2, 0.93 - l * 0.35));
      if (l < 0.6) return R(out(H.ink, 0.1, 0.7));
      return R(out(H.ink, 0.2, 0.62 + (l - 0.6) * 0.88));
    }
  }
}

// Logos forced white for dark grounds (filter: brightness(0) invert(1)) follow the mode: white at
// night, near-black slate by day (--gx-logo-invert is set in theme.css).
const LOGO_RE = /brightness\(0\)(\s*)invert\(1\)/g;
const LOGO_TO = 'brightness(0)$1invert(var(--gx-logo-invert, 1))';

// Day/Night value pairs -> custom properties. Reset for every build.
let pairs = new Map();
function pairVar(day, night) {
  const k = day + '|' + night;
  let n = pairs.get(k);
  if (n === undefined) { n = pairs.size.toString(36); pairs.set(k, n); }
  return `var(--gx${n})`;
}

/** Day and Night values for one colour and role: { day, night, lime }. */
export function mapBoth(tok, role) {
  const p = parse(tok);
  if ([p.r, p.g, p.b, p.a].some(Number.isNaN)) return { day: tok, night: tok, lime: false };
  const hsl = rgbToHsl(p.r, p.g, p.b);
  if (p.a === 0 || isRed(hsl)) return { day: tok, night: tok, lime: false };
  p.orig = tok;
  const d = mapMode(p, hsl, role, 'day'), n = mapMode(p, hsl, role, 'night');
  return { day: d.value, night: n.value, lime: d.lime };
}

/**
 * Map one colour for a role. Returns { value, lime }. The value is a literal when Day and Night
 * agree, otherwise a var(--gxN) reference into the generated palette.
 */
export function mapColor(tok, role) {
  const m = mapBoth(tok, role);
  return { value: m.day === m.night ? m.day : pairVar(m.day, m.night), lime: m.lime };
}

// A JS expression that picks the Day or Night value when the script runs (canvas colours cannot
// resolve var()). Animated canvases redraw every frame, so they follow a mode switch live.
const NIGHT_EXPR = `document.documentElement.getAttribute('data-theme')==='night'`;
const modeExpr = (day, night) => `(${NIGHT_EXPR}?${JSON.stringify(night)}:${JSON.stringify(day)})`;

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
  const aliases = new Map();     // --x defined as var(--y) (resolved once collection is done)
  const ALIAS_RE = /^\s*var\(\s*(--[\w-]+)\s*\)\s*$/;
  let resolved = false;
  function resolveAliases() {
    if (resolved) return;
    resolved = true;
    for (let changed = true; changed;) {
      changed = false;
      for (const [a, t] of aliases) if (!colorVars.has(a) && colorVars.has(t)) {
        colorVars.add(a); if (limeVars.has(t)) limeVars.add(a); changed = true;
      }
    }
  }

  const DECL_RE = /(^|[{;\s"'])(--[\w-]+|-?[a-zA-Z][\w-]*)(\s*:\s*)([^;{}"']+?)(?=\s*(?:!important\s*)?[;}"']|\s*$)/g;

  function collect(text) {
    for (const m of text.matchAll(DECL_RE)) {
      const [, , prop, , value] = m;
      const al = prop.startsWith('--') && roleOf(prop) === 'var' && value.match(ALIAS_RE);
      if (al) aliases.set(prop, al[1]);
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
    resolveAliases();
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
        const suffix = role === 'bg' ? '-gxbg' : '-gxbd';   // distinct from a page's own --x-bg tokens
        v = v.replace(VAR_RE, (vm, name, fb) => {
          if (!colorVars.has(name)) return vm;
          if (role === 'bg' && limeVars.has(name) && !/gradient\(/i.test(v)) lime = true;
          return `var(${name}${suffix}, var(${name}${fb}))`;
        });
      }
      if (role === 'var') {
        const al = v.match(ALIAS_RE);
        if (al && colorVars.has(al[1]) && colorVars.has(prop))
          return `${lead}${prop}${sep}${v};${prop}-gxbg:var(${al[1]}-gxbg, var(${al[1]}));${prop}-gxbd:var(${al[1]}-gxbd, var(${al[1]}))`;
        if (!COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; return all; }
        COLOR_RE.lastIndex = 0;
        const t = mapValue(v, 'text', prop).out, b = mapValue(v, 'bg', prop).out, d = mapValue(v, 'border', prop).out;
        return `${lead}${prop}${sep}${t};${prop}-gxbg:${b};${prop}-gxbd:${d}`;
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
    // Logos forced white for dark grounds (filter: brightness(0) invert(1)) follow the mode: white
    // at night, near-black slate by day (--gx-logo-invert is set in theme.css).
    text = text.replace(LOGO_RE, LOGO_TO);
    return text.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => {
      if (/@font-face|@keyframes/i.test(sel)) return all;
      return `${sel}{${rewriteBody(body)}}`;
    });
  }

  function html(text) {
    return text.replace(LOGO_RE, LOGO_TO)
      .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, body, c) => a + css(body) + c)
      .replace(/(<script\b(?![^>]*\bsrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, a, body, c) => a + js(body) + c)
      .replace(/(\sstyle\s*=\s*)(["'])([\s\S]*?)\2/gi, (_, a, q, body) => a + q + rewriteBody(body.replace(/&quot;/g, '\u0001')).replace(/\u0001/g, '&quot;') + q)
      .replace(/(\s(?:fill|stroke|stop-color|color)\s*=\s*)(["'])(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\2/gi,
        (all, a, q, c) => a + q + mapColor(c, 'text').value + q);
  }

  function js(text) {
    // CSS embedded in strings (e.g. 'P .x{color:#fff}') plus standalone colour literals.
    let out = text.replace(LOGO_RE, LOGO_TO).replace(/(['"`])((?:\\.|(?!\1)[^\\\n])*?\{(?:\\.|(?!\1)[^\\\n])*?\})\1/g, (all, q, s) => q + css(s) + q);
    // A colour that is an SVG attribute inside a markup string (fill="#fff") resolves var() like
    // any attribute; one in code position (canvas fillStyle, addColorStop, style.background, ...)
    // becomes a Day/Night expression; one inside template-literal text keeps the Day value.
    out = out.replace(/(['"`])(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+\s*)?\))\1/g,
      (all, q, c, off, s) => {
        const m = mapBoth(c, 'text');
        if (m.day === m.night) return q + m.day + q;
        const before = s.slice(Math.max(0, off - 24), off);
        if (/(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*$/i.test(before)) return q + mapColor(c, 'text').value + q;
        if (q === '`' || !/[(,=:?[{]\s*$|return\s+$/.test(before)) return q + m.day + q;
        return modeExpr(m.day, m.night);
      });
    // Bare 'r,g,b' strings used to build canvas colours ('rgba(' + TEAL + ',.5)'); accents only.
    out = out.replace(/(['"])(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\1/g, (all, q, r, g, b, off, s) => {
      const c = `rgb(${r},${g},${b})`, p = parse(c), hsl = rgbToHsl(p.r, p.g, p.b);
      if (!isAccent(hsl) || isRed(hsl)) return all;
      const m = mapBoth(c, 'text');
      const trip = v => { const x = parse(v); return [x.r, x.g, x.b].map(n => Math.round(n * 255)).join(','); };
      if (m.day === m.night || !/[(,=:?[{]\s*$/.test(s.slice(Math.max(0, off - 12), off))) return q + trip(m.day) + q;
      return modeExpr(trip(m.day), trip(m.night));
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
  pairs = new Map();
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
  // Day values on :root (the default), Night values under [data-theme="night"].
  const day = [], night = [];
  for (const [k, n] of pairs) {
    const [d, nv] = k.split('|');
    day.push(`--gx${n}:${d}`);
    night.push(`--gx${n}:${nv}`);
  }
  await fs.writeFile(path.join(dist, 'styles', 'glocal-palette.css'),
    '/* Generated by scripts/theme/recolor.mjs: Day / Night values for every remapped colour. */\n' +
    `:root{${day.join(';')}}\nhtml[data-theme="night"]{${night.join(';')}}\n`);
  return { changed, vars: pairs.size };
}
