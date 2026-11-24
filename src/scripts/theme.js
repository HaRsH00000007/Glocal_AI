// Arctic Glacier theme: legibility pass for icy-cyan accent text that ends up on a frosted-white
// surface. The same accent colour is used on cobalt and on light sections, so the build cannot
// know which; here we look at the real background and deepen the cyan to cobalt where it is light.
(function () {
  var DEEP = '#1f4bbf';
  function rgb(s) { var m = s && s.match(/[\d.]+/g); return m ? m.map(Number) : null; }
  function lum(c) {
    var a = [c[0], c[1], c[2]].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  // Icy-cyan accents have a low red channel against bright green and blue; frosted and silver
  // text keep red close to blue, so they are never touched.
  function isGold(c) {
    var r = c[0], g = c[1], b = c[2];
    return b > 200 && g > 170 && r < 170 && b - r > 90;
  }
  function bgOf(el) {
    // Only trust a surface painted by the element itself or a close container. Sections often
    // paint their background with ::before layers or images this cannot see; if nothing is found
    // before reaching <body>, leave the colour alone.
    for (var n = el; n && n.nodeType === 1 && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var s = getComputedStyle(n);
      if (s.backgroundImage.indexOf('url(') > -1) return null;
      var pb = getComputedStyle(n, '::before');
      if (pb.content !== 'none' && pb.position === 'absolute' && parseFloat(pb.opacity) > 0.2 &&
          parseFloat(pb.width) >= n.offsetWidth * 0.8 && parseFloat(pb.height) >= n.offsetHeight * 0.8 && (pb.backgroundImage !== 'none' || rgb(pb.backgroundColor)[3] !== 0)) return null;
      var c = rgb(s.backgroundColor);
      if (c && (c.length < 4 || c[3] > 0.5)) return c;
      if (s.backgroundImage.indexOf('gradient') > -1) { // use the gradient's first opaque stop
        var stops = s.backgroundImage.match(/rgba?\([^)]*\)/g) || [];
        for (var k = 0; k < stops.length; k++) { var g = rgb(stops[k]); if (g.length < 4 || g[3] > 0.5) return g; }
      }
    }
    return null;
  }
  function fix(root) {
    var els = (root || document.body).querySelectorAll('*');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.dataset.lxGold || !el.firstChild) continue;
      var hasText = false;
      for (var t = el.firstChild; t; t = t.nextSibling) if (t.nodeType === 3 && t.nodeValue.trim()) { hasText = true; break; }
      if (!hasText && el.tagName !== 'svg') continue;
      var cs = getComputedStyle(el), c = rgb(cs.color);
      if (!c || !isGold(c) || cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue;
      var bg = bgOf(el);
      if (bg && lum(bg) > 0.6) { el.style.setProperty('color', DEEP, 'important'); el.dataset.lxGold = '1'; }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { fix(); });
  else fix();
  window.addEventListener('load', function () { fix(); });
})();

// Smooth fade-ins for page sections as they scroll into view.
// Only opacity and transform are animated, so layout is never affected. Content stays visible
// if this script does not run, and motion is skipped for users who prefer reduced motion.
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Animate blocks no taller than the screen. A wrapper taller than that is never hidden as a
  // whole (it could never be "in view" enough to reveal); we descend into its children instead,
  // and leave it fully visible if no suitably sized children are found.
  var MAX_H = Math.max(window.innerHeight, 600) * 1.2;
  var targets = [];
  function collect(el, depth) {
    var h = el.offsetHeight;
    if (!h) return;
    var pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') return;
    if (h <= MAX_H) { targets.push(el); return; }
    if (depth >= 5) return;
    var kids = Array.prototype.filter.call(el.children, function (k) { return k.offsetHeight > 0 && !/^(SCRIPT|STYLE|LINK)$/.test(k.tagName); });
    kids.forEach(function (k, i) {
      var before = targets.length;
      collect(k, depth + 1);
      // gentle cascade for siblings revealed together
      if (targets.length === before + 1 && kids.length <= 12) k.style.setProperty('--ob-delay', Math.min(i, 6) * 0.07 + 's');
    });
  }
  var roots = document.querySelectorAll('[data-elementor-type="wp-page"], [data-elementor-type="single-page"], [data-elementor-type="single-post"], [data-elementor-type="archive"]');
  roots.forEach(function (root) {
    if (root.closest('header, footer, .elementor-location-header, .elementor-location-footer')) return;
    Array.prototype.forEach.call(root.children, function (section) {
      if (section.matches('.e-con, .elementor-section, .elementor-element')) collect(section, 0);
    });
  });
  if (!targets.length) return;

  // Reveal by vertical position only: once a block's top has risen past the bottom of the
  // screen it is shown, whether or not it is horizontally visible (sliders, marquees, tabs and
  // clipped containers would otherwise never "intersect" and stay hidden).
  var pending = targets.slice();
  targets.forEach(function (el) { el.classList.add('ob-reveal'); });
  var ticking = false;
  function check() {
    ticking = false;
    var limit = window.innerHeight - 40;
    pending = pending.filter(function (el) {
      var r = el.getBoundingClientRect();
      // past the trigger line, or wholly on screen (covers small blocks at the very page end)
      if (r.top < limit || r.bottom <= window.innerHeight) { el.classList.add('ob-in'); return false; }
      return true;
    });
    if (!pending.length) {
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      clearInterval(timer);
      if (ro) ro.disconnect();
    }
  }
  // Late-loading embeds and images move content without any scroll event; re-check on layout
  // changes and on a slow timer while anything is still waiting to appear.
  var timer = setInterval(function () { onScroll(); }, 400);
  var ro = window.ResizeObserver ? new ResizeObserver(function () { onScroll(); }) : null;
  if (ro) {
    ro.observe(document.documentElement);
    roots.forEach(function (root) { ro.observe(root); });
  }
  window.addEventListener('load', onScroll);
  document.addEventListener('DOMContentLoaded', onScroll);
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(check); } }
  // Capture phase: some pages scroll <body> or an inner container rather than the window.
  document.addEventListener('scroll', onScroll, { passive: true, capture: true });
  window.addEventListener('resize', onScroll);
  requestAnimationFrame(check);
  // Content revealed by tabs, accordions or route hashes appears without waiting for a scroll.
  document.addEventListener('click', function () { setTimeout(onScroll, 50); }, true);
  window.addEventListener('hashchange', onScroll);
  // Safety net: never leave anything hidden (e.g. when printing or jumping to an anchor).
  window.addEventListener('beforeprint', function () { targets.forEach(function (el) { el.classList.add('ob-in'); }); });
  setTimeout(function () {
    targets.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.bottom < 0) el.classList.add('ob-in');
    });
  }, 1500);
})();
