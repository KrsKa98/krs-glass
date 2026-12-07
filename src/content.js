/* Krs Glass content script.
 * Finds the floating layers of any website (top and bottom bars, menus,
 * popovers, dialogs) and turns them into Liquid Glass, rounds buttons and
 * search fields into capsules, and can switch the page to the Apple font.
 * It never moves or re-parents the site's elements: it only adds data-kg-*
 * attributes (styled by glass.css) and a few CSS variables, so turning it off
 * restores the page exactly.
 * Edge refraction is the Krs UI lens: an SVG displacement map that bends only
 * the rim of the glass, built once per size, never per frame. */
(() => {
  if (window.__krsGlass) return;
  window.__krsGlass = true;

  const root = document.documentElement;
  const host = location.hostname;
  const DEFAULTS = { enabled: true, font: true, lens: true, off: {} };
  let S = { ...DEFAULTS };
  let active = false;
  let lensBlocked = false;

  /* ───────── helpers ───────── */
  const css = (el, pseudo) => getComputedStyle(el, pseudo);
  function color(str) {
    if (!str) return null;
    let m = str.match(/^rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    m = str.match(/^color\(srgb ([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
      return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 };
    }
    return null;
  }
  const alpha = str => color(str)?.a ?? 0;
  const lum = c => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
  const gradient = cs => /gradient\(/.test(cs.backgroundImage);
  const filled = (cs, min = .5) => alpha(cs.backgroundColor) > min || gradient(cs);
  const fixedish = cs => cs.position === "fixed" || cs.position === "sticky";
  const emptyPseudo = v => v === "none" || v === "normal" || v === '""' || v === "''";
  const isOurs = el => el.nodeType !== 1 || el.id === "krs-glass-defs";

  // Light text needs dark glass and dark text needs light glass, whatever
  // the page looks like around it. Votes over the visible text inside el.
  function tone(el) {
    let light = 0, dark = 0, n = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: t => t.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    for (let t = walker.nextNode(); t && n < 40; t = walker.nextNode(), n++) {
      const p = t.parentElement;
      if (!p || !p.getClientRects().length) continue;
      const c = color(css(p).color);
      if (!c || c.a < .3) continue;
      lum(c) > .6 ? light++ : dark++;
    }
    if (!light && !dark) { const c = color(css(el).color); if (c) lum(c) > .6 ? light++ : dark++; }
    return light > dark ? "dark" : "light";
  }
  const setTone = el => { const t = tone(el); if (el.getAttribute("data-kg-tone") !== t) el.setAttribute("data-kg-tone", t); };

  /* ───────── lens (edge refraction) ───────── */
  let defs, filterCount = 0;
  const lenses = new Map(); // element -> { id, filter, img, disp, key }
  const lensOn = () => S.lens && !lensBlocked && !matchMedia("(prefers-reduced-transparency: reduce)").matches;

  // Refraction loads its map as a data: image. A site whose CSP forbids that
  // would get a shifted backdrop instead, so we drop the lens there.
  document.addEventListener("securitypolicyviolation", e => {
    if (lensBlocked || !String(e.blockedURI).startsWith("data")) return;
    lensBlocked = true;
    for (const el of [...lenses.keys()]) dropLens(el);
  });

  function lensMap(w, h, r, e) {
    const blur = (e / 3).toFixed(2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<defs><linearGradient id="x"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient>` +
      `<linearGradient id="y" x2="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient>` +
      `<filter id="b"><feGaussianBlur stdDeviation="${blur}"/></filter></defs>` +
      `<rect width="${w}" height="${h}" fill="#000"/>` +
      `<rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/>` +
      `<rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:screen"/>` +
      `<rect x="${e}" y="${e}" width="${w - 2 * e}" height="${h - 2 * e}" rx="${Math.max(r - e, 0)}" fill="rgb(128,0,128)" filter="url(#b)"/></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  function newFilter() {
    const ns = "http://www.w3.org/2000/svg";
    if (!defs?.isConnected) {
      const svg = document.createElementNS(ns, "svg");
      svg.id = "krs-glass-defs";
      svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
      defs = document.createElementNS(ns, "defs");
      svg.append(defs);
      root.append(svg);
    }
    const id = "krs-glass-" + ++filterCount;
    const filter = document.createElementNS(ns, "filter");
    filter.id = id;
    filter.setAttribute("filterUnits", "userSpaceOnUse");
    filter.setAttribute("color-interpolation-filters", "sRGB");
    // built node by node: sites with Trusted Types (YouTube) reject innerHTML
    const img = document.createElementNS(ns, "feImage");
    img.setAttribute("result", "map");
    img.setAttribute("preserveAspectRatio", "none");
    const disp = document.createElementNS(ns, "feDisplacementMap");
    for (const [k, v] of [["in", "SourceGraphic"], ["in2", "map"], ["xChannelSelector", "R"], ["yChannelSelector", "B"]]) disp.setAttribute(k, v);
    filter.append(img, disp);
    defs.append(filter);
    return { id, filter, img, disp, key: "" };
  }
  // w, h, r: size and corner radius of the glass shape the lens sits on
  function setLens(el, w, h, r) {
    if (!lensOn() || w < 24 || h < 16) { dropLens(el); return 0; }
    let L = lenses.get(el);
    if (!L) lenses.set(el, (L = newFilter()));
    if (L.filter.ownerDocument !== document || !L.filter.isConnected) { dropLens(el); lenses.set(el, (L = newFilter())); }
    // a thin rim only: the middle of the glass stays sharp, like iOS
    const e = Math.max(5, Math.min(12, Math.min(w, h) * .14));
    const key = [w, h, r, e].join();
    if (key !== L.key) {
      L.key = key;
      for (const n of [L.filter, L.img]) {
        n.setAttribute("x", 0); n.setAttribute("y", 0);
        n.setAttribute("width", w); n.setAttribute("height", h);
      }
      L.img.setAttribute("href", lensMap(w, h, r, e));
      L.disp.setAttribute("scale", (-e * 2.4).toFixed(1));
    }
    // frameworks may rewrite the style attribute, so check every time
    const v = `url(#${L.id})`;
    if (el.style.getPropertyValue("--kg-lens") !== v) el.style.setProperty("--kg-lens", v);
    return e;
  }
  function dropLens(el) {
    const L = lenses.get(el);
    if (L) { L.filter.remove(); lenses.delete(el); }
    el.style.removeProperty("--kg-lens");
  }

  /* ───────── bars ───────── */
  const bars = new Map(); // element -> side ("top" | "bottom")
  const madeStyles = new WeakMap(); // element -> inline styles we added
  const resize = new ResizeObserver(entries => {
    for (const { target } of entries) if (bars.has(target)) shapeBar(target);
  });

  const AD = /\b(ad|ads|advert|anchor|banner|cookie|consent|gdpr|promo|sponsor)|pb-|adsbygoogle/i;
  function barFrom(hit, side) {
    const W = innerWidth, H = innerHeight;
    let pick = null;
    for (let n = hit; n && n !== document.body && n !== root; n = n.parentElement) {
      if (isOurs(n)) return null;
      const cs = css(n);
      const banner = n.tagName === "HEADER" || n.getAttribute("role") === "banner";
      if (!fixedish(cs) && !(side === "top" && banner && cs.position !== "absolute")) continue;
      const r = n.getBoundingClientRect();
      const okSize = r.width >= W * .6 && r.height >= 28 && r.height <= (side === "top" ? 190 : 140);
      const okPlace = side === "top" ? r.top <= 40 && r.top >= -8 : r.bottom >= H - 40 && r.bottom <= H + 8;
      if (okSize && okPlace) pick = n; // keep the outermost one that fits
    }
    // bottom of the screen on a desktop is mostly ads and cookie banners
    if (pick && side === "bottom" && (AD.test(pick.id + " " + pick.className) || pick.querySelector("iframe, ins, [id*='google_ads']"))) return null;
    return pick;
  }

  function findBars() {
    const W = innerWidth, H = innerHeight;
    const seen = new Set();
    for (const fx of [.06, .3, .5, .7, .94]) {
      for (const [y, side] of [[3, "top"], [26, "top"], [H - 4, "bottom"], [H - 26, "bottom"]]) {
        for (const hit of document.elementsFromPoint(fx * W, y)) {
          const bar = barFrom(hit, side);
          if (!bar) continue;
          if (!seen.has(bar)) { seen.add(bar); addBar(bar, side); }
          break;
        }
      }
    }
  }

  function addBar(bar, side) {
    // a bar inside a bar we already glazed: leave it
    for (const b of bars.keys()) if (b !== bar && b.contains(bar)) return;
    // a bar that contains one we already glazed: the outer one wins
    for (const b of [...bars.keys()]) if (b !== bar && bar.contains(b)) unBar(b);
    if (bars.has(bar)) return shapeBar(bar);
    // never paint over a pseudo element the site is using for content
    if (!emptyPseudo(css(bar, "::before").content) || !emptyPseudo(css(bar, "::after").content)) return;
    const cs = css(bar);
    bar.setAttribute("data-kg-bar", side);
    // the glass is drawn with ::before/::after, which need a positioned stacking context
    const made = [];
    if (cs.position === "static" && !bar.style.position) { bar.style.setProperty("position", "relative"); made.push("position"); }
    if (!bar.style.isolation) { bar.style.setProperty("isolation", "isolate"); made.push("isolation"); }
    madeStyles.set(bar, made);
    bars.set(bar, side);
    resize.observe(bar);
    shapeBar(bar);
  }

  function shapeBar(bar) {
    if (!bar.isConnected) return unBar(bar);
    const r = bar.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const small = innerWidth < 600;
    const x = small ? 8 : 12;
    const y = r.height < 46 ? 2 : r.height < 70 ? 5 : 7;
    const w = Math.round(r.width - 2 * x), h = Math.round(r.height - 2 * y);
    const rad = Math.min(h / 2, r.height > 90 ? 26 : 30);
    const inset = `${y}px ${x}px`;
    if (bar.style.getPropertyValue("--kg-inset") !== inset) bar.style.setProperty("--kg-inset", inset);
    bar.style.setProperty("--kg-r", rad + "px");
    setTone(bar);
    // Bars refract only in a ring at the rim (::after). Chrome renders SVG
    // backdrop filters at 1x, so on Retina the middle stays sharp this way.
    const e = setLens(bar, w, h, rad);
    const ring = e ? Math.round(e * 1.6) + "px" : "0px";
    if (bar.style.getPropertyValue("--kg-ring") !== ring) bar.style.setProperty("--kg-ring", ring);
    clearBehind(bar, r);
  }

  // Solid layers that would hide what scrolls under the glass: full-width
  // children of the bar, and full-width layers stacked with it.
  function clearBehind(bar, r) {
    let n = 0;
    for (const d of bar.querySelectorAll("*")) {
      if (++n > 800) break;
      if (d.hasAttribute("data-kg-clear") || d.hasAttribute("data-kg-field") || d.hasAttribute("data-kg-pill")) continue;
      const dr = d.getBoundingClientRect();
      if (dr.width < r.width * .8 || dr.height < r.height * .45) continue;
      const cs = css(d);
      if (filled(cs, .3) || cs.boxShadow !== "none" || parseFloat(cs.borderBottomWidth) > 0 || cs.backdropFilter !== "none") d.setAttribute("data-kg-clear", "");
    }
    // ancestors with the same box (wrappers that carry the background)
    for (let a = bar.parentElement; a && a !== document.body && a !== root; a = a.parentElement) {
      const ar = a.getBoundingClientRect();
      if (Math.abs(ar.height - r.height) > 12 || ar.width < r.width * .9) break;
      if (filled(css(a), .3)) a.setAttribute("data-kg-clear", "");
    }
    // siblings stacked under the bar (separate background layers)
    for (const fx of [.2, .5, .8]) {
      for (const el of document.elementsFromPoint(r.left + r.width * fx, r.top + r.height / 2)) {
        if (el === bar || bar.contains(el) || el.contains(bar) || el === document.body || el === root) continue;
        const er = el.getBoundingClientRect();
        if (er.width >= r.width * .8 && Math.abs(er.top - r.top) < 12 && Math.abs(er.height - r.height) < 16 && filled(css(el), .3)) el.setAttribute("data-kg-clear", "");
        else break;
      }
    }
  }

  function unBar(bar) {
    resize.unobserve(bar);
    bars.delete(bar);
    dropLens(bar);
    bar.removeAttribute("data-kg-bar");
    bar.removeAttribute("data-kg-tone");
    for (const p of ["--kg-inset", "--kg-r", "--kg-ring", ...(madeStyles.get(bar) || [])]) bar.style.removeProperty(p);
    madeStyles.delete(bar);
    for (const d of bar.querySelectorAll("[data-kg-clear]")) d.removeAttribute("data-kg-clear");
  }

  /* ───────── floating panels: menus, popovers, dialogs ───────── */
  const PANEL = '[role="menu"],[role="listbox"],[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],' +
    '[class*="dropdown" i],[class*="popover" i],[class*="popup" i],[class*="flyout" i],[class*="menu" i],' +
    '[class*="modal" i],[class*="dialog" i]';
  const panels = new Set();

  function floating(el) {
    for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) {
      const cs = css(n);
      if (cs.position === "fixed" || (cs.position === "absolute" && (parseInt(cs.zIndex) > 0 || n.tagName === "DIALOG"))) return true;
      if (n.tagName === "DIALOG" && n.open) return true;
    }
    return false;
  }

  function findPanels() {
    const H = innerHeight;
    let n = 0;
    for (const el of document.querySelectorAll(PANEL)) {
      if (++n > 400) break;
      if (panels.has(el) || el.hasAttribute("data-kg-bar") || el.closest("[data-kg-panel]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 120 || r.width > 900 || r.height < 40 || r.height > H * .88) continue;
      const cs = css(el);
      if (!filled(cs, .6) || cs.visibility === "hidden" || +cs.opacity < .5) continue;
      if (cs.boxShadow === "none" && parseFloat(cs.borderTopWidth) === 0 && !floating(el)) continue;
      if (!floating(el)) continue;
      addPanel(el, cs, r);
    }
  }

  function addPanel(el, cs, r) {
    panels.add(el);
    el.setAttribute("data-kg-panel", "");
    const rad = Math.max(parseFloat(cs.borderTopLeftRadius) || 0, Math.min(22, r.height / 2));
    el.style.setProperty("--kg-r", rad + "px");
    setTone(el);
    const sharp = el.querySelectorAll("*");
    let n = 0;
    // inner layers painted with the same solid background
    for (const d of sharp) {
      if (++n > 300) break;
      const dr = d.getBoundingClientRect();
      if (dr.width < r.width * .9 || dr.height < r.height * .5) continue;
      if (filled(css(d), .6)) d.setAttribute("data-kg-clear", "");
    }
    setLens(el, Math.round(r.width), Math.round(r.height), Math.min(rad, r.width / 2, r.height / 2));
  }

  function refreshPanels() {
    for (const el of [...panels]) {
      if (!el.isConnected) { panels.delete(el); dropLens(el); continue; }
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const rad = parseFloat(el.style.getPropertyValue("--kg-r")) || 22;
      setLens(el, Math.round(r.width), Math.round(r.height), Math.min(rad, r.width / 2, r.height / 2));
    }
  }

  /* ───────── controls: capsule buttons and search fields ───────── */
  const done = new WeakSet();
  const BTN = 'button,[role="button"],input[type="submit"],input[type="button"],a[class*="btn" i],a[class*="button" i]';
  const FIELD = 'input[type="search"],input[type="text"],input:not([type]),[role="searchbox"],[role="combobox"]';
  const SEARCHY = /search|query|keyword|搜索|搜|検索|buscar|recherche|suche|pretra|^q$|^s$|^k$|^wd$/i;

  function visibleBox(cs) {
    const border = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && alpha(cs.borderTopColor) > .1;
    return border || alpha(cs.backgroundColor) > .05 || gradient(cs);
  }
  // part of a joined group (segmented buttons): rounding them would split the group
  function joined(el, r) {
    for (const s of [el.previousElementSibling, el.nextElementSibling]) {
      if (!s) continue;
      const sr = s.getBoundingClientRect();
      if (Math.abs(sr.height - r.height) < 3 && Math.abs(sr.top - r.top) < 3 &&
        (Math.abs(sr.right - r.left) < 2 || Math.abs(sr.left - r.right) < 2)) return true;
    }
    return false;
  }

  function findControls() {
    let n = 0;
    for (const b of document.querySelectorAll(BTN)) {
      if (++n > 1500) break;
      if (done.has(b)) continue;
      const r = b.getBoundingClientRect();
      if (!r.width) continue; // not rendered yet: try again later
      done.add(b);
      if (r.height < 22 || r.height > 56 || r.width > 420) continue;
      const cs = css(b);
      if (!visibleBox(cs)) continue;
      if ((parseFloat(cs.borderTopLeftRadius) || 0) >= r.height / 2 - 1) continue;
      if (joined(b, r)) continue;
      b.setAttribute("data-kg-pill", "");
    }
    n = 0;
    for (const f of document.querySelectorAll(FIELD)) {
      if (++n > 400) break;
      if (done.has(f)) continue;
      const r = f.getBoundingClientRect();
      if (!r.width) continue;
      done.add(f);
      if (r.height < 22 || r.height > 60 || r.width < 110) continue;
      const hint = [f.type, f.name, f.id, f.placeholder, f.getAttribute("aria-label"), f.getAttribute("role")].join(" ");
      const searchy = f.type === "search" || SEARCHY.test(f.name) || SEARCHY.test(hint) ||
        !!f.closest('[role="search"],form[action*="search" i],form[action*="/s" i]');
      if (!searchy) continue;
      // the visible box may be the input or a wrapper around it
      let box = null;
      for (let a = f, i = 0; a && i < 5 && a !== document.body; a = a.parentElement, i++) {
        const ar = a.getBoundingClientRect();
        if (ar.height > r.height + 24 || ar.width > r.width + 200) break;
        if (visibleBox(css(a))) box = a;
      }
      if (!box) box = f;
      box.setAttribute("data-kg-field", "");
      if (box !== f) f.setAttribute("data-kg-field-inner", "");
    }
  }

  /* ───────── light or dark page ───────── */
  // Page-level tone (search fields outside bars): from the body text colour.
  function detectDark() {
    const c = document.body && color(css(document.body).color);
    root.toggleAttribute("data-kg-dark", !!c && lum(c) > .6);
  }

  /* ───────── scheduling ───────── */
  let timer = 0, last = 0, mo = null;
  function scan() {
    timer = 0;
    last = performance.now();
    if (!active || !document.body) return;
    for (const step of [detectDark, findBars, () => { for (const b of [...bars.keys()]) shapeBar(b); }, findPanels, refreshPanels, findControls]) {
      try { step(); } catch (err) { console.debug("[Krs Glass]", err); }
    }
  }
  function later(ms = 350) {
    if (!active) return;
    if (timer) {
      // never let a busy page postpone the scan forever
      if (performance.now() - last < 1500) return;
      clearTimeout(timer);
    }
    timer = setTimeout(scan, ms);
  }
  const onScroll = () => later(250);
  const onPointer = () => { setTimeout(scan, 60); setTimeout(scan, 380); };

  function enable() {
    if (active) return applyFlags();
    active = true;
    root.setAttribute("data-kg", "");
    applyFlags();
    scan();
    mo = new MutationObserver(() => later());
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "hidden", "aria-expanded"] });
    addEventListener("scroll", onScroll, { passive: true, capture: true });
    addEventListener("resize", onScroll, { passive: true });
    addEventListener("click", onPointer, true);
    addEventListener("keyup", onPointer, true);
    // late layout (web fonts, lazy headers)
    setTimeout(scan, 1200);
  }

  function disable() {
    if (!active) return;
    active = false;
    clearTimeout(timer); timer = 0;
    mo?.disconnect();
    removeEventListener("scroll", onScroll, { capture: true });
    removeEventListener("resize", onScroll);
    removeEventListener("click", onPointer, true);
    removeEventListener("keyup", onPointer, true);
    for (const b of [...bars.keys()]) unBar(b);
    for (const el of [...lenses.keys()]) dropLens(el);
    panels.clear();
    for (const a of ["data-kg-clear", "data-kg-panel", "data-kg-pill", "data-kg-field", "data-kg-field-inner", "data-kg-tone"]) {
      for (const el of document.querySelectorAll(`[${a}]`)) {
        el.removeAttribute(a);
        if (a === "data-kg-panel") el.style.removeProperty("--kg-r");
      }
    }
    for (const a of ["data-kg", "data-kg-dark", "data-kg-font"]) root.removeAttribute(a);
    document.getElementById("krs-glass-defs")?.remove();
  }

  function applyFlags() {
    root.toggleAttribute("data-kg-font", !!S.font);
    if (!lensOn()) for (const el of [...lenses.keys()]) dropLens(el);
    for (const b of bars.keys()) shapeBar(b);
    refreshPanels();
  }

  const wanted = () => S.enabled && !S.off?.[host];
  function sync() { wanted() ? enable() : disable(); }

  chrome.storage.sync.get(DEFAULTS, v => { S = { ...DEFAULTS, ...v }; sync(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    for (const [k, { newValue }] of Object.entries(changes)) S[k] = newValue ?? DEFAULTS[k];
    sync();
  });
})();
