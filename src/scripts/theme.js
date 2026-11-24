// Emerald / champagne theme: legibility pass for champagne text that ends up on an ivory surface.
// The same accent colour is used on forest and on ivory sections, so the build cannot know which;
// here we look at the real background and deepen the gold to antique gold where it is light.
(function () {
  function rgb(s) { var m = s && s.match(/[\d.]+/g); return m ? m.map(Number) : null; }
  function lum(c) {
    var a = [c[0], c[1], c[2]].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function isGold(c) { // warm, fairly light, clearly saturated
    var r = c[0], g = c[1], b = c[2];
    return r > 150 && r >= g && g > b && r - b > 45 && r - b < 140 && g - b > 25;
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
      if (bg && lum(bg) > 0.6) { el.style.setProperty('color', '#8a6a2f', 'important'); el.dataset.lxGold = '1'; }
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

  // Top-level sections of the page body (not header / footer templates), plus the
  // direct children of each section so grids and columns cascade in.
  var roots = document.querySelectorAll('[data-elementor-type="wp-page"], [data-elementor-type="single-page"], [data-elementor-type="single-post"], [data-elementor-type="archive"]');
  var targets = [];
  roots.forEach(function (root) {
    if (root.closest('header, footer, .elementor-location-header, .elementor-location-footer')) return;
    Array.prototype.forEach.call(root.children, function (section) {
      if (!section.matches('.e-con, .elementor-section, .elementor-element')) return;
      // Sections containing sticky/fixed children would lose their positioning context while
      // transformed, so animate their children instead.
      var inner = section.querySelector(':scope > .e-con-inner') || section;
      var kids = Array.prototype.filter.call(inner.children, function (el) { return el.offsetHeight > 0; });
      if (kids.length > 1 && kids.length <= 12) {
        kids.forEach(function (el, i) { el.style.setProperty('--ob-delay', Math.min(i, 6) * 0.07 + 's'); targets.push(el); });
      } else {
        targets.push(section);
      }
    });
  });
  if (!targets.length) return;

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('ob-in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  targets.forEach(function (el) {
    if (getComputedStyle(el).position === 'fixed' || getComputedStyle(el).position === 'sticky') return;
    el.classList.add('ob-reveal');
    io.observe(el);
  });
  // Safety net: never leave anything hidden (e.g. when printing or jumping to an anchor).
  window.addEventListener('beforeprint', function () { targets.forEach(function (el) { el.classList.add('ob-in'); }); });
  setTimeout(function () {
    targets.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.bottom < 0) el.classList.add('ob-in');
    });
  }, 1500);
})();
