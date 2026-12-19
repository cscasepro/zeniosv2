(function () {
  const SETTINGS_KEY = "glassos_settings_v1";

  const DEFAULTS = {
    theme: "dark",
    accent: "#0a84ff",
    brightness: 100,
    volume: 70,
    wifi: true,
    bluetooth: true,
    cellular: true,
    airdrop: true,
    airplane: false,
    hotspot: false,
    vpn: false,
    orientationLock: false,
    focusMode: false,
    lowPower: false,
    flashlight: false,
    textScale: 100,
    glassBlur: 28,
    barGlassOpacity: 52,
    barGlassBlur: 28,
    barGlassSaturate: 135,
    barGlassSpecular: 32,
    animations: true,
    hour24: true
  };

  let state = { ...DEFAULTS };
  let isOpen = false;
  let connExpanded = false;
  let mediaExpanded = false;
  let playingMedia = false;
  let mediaElapsedSec = 6;
  const mediaDurationSec = 189;
  let mediaTimerId = null;

  let gestureActive = false;
  let startY = 0;
  let currentY = 0;

  let sheetDragActive = false;
  let sheetStartY = 0;
  let sheetCurrentY = 0;
  let sheetStartScrollTop = 0;

  let barGestureActive = false;
  let barStartY = 0;
  let barCurrentY = 0;

  let backdropEl = null;
  let sheetEl = null;
  let hitZoneEl = null;
  let flashlightOverlay = null;
  let wallpaperNavTimeout = null;

  function formatTime(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  // ===== LIQUID GLASS (zoptymalizowany pod 3 wybrane presety z liquid-glass.js) =====
  const LG_MODE_KEY = "zenios_lg_mode";
  const LG_MODES = {
    subtle: {
      label: "Subtelne",
      refraction: 28,
      bezel: 0.6,
      curvature: 4,
      ior: 1.8,
      invert: false,
      chroma: 0.6,
      blur: 0,
      specular: 0.15,
      specularWidth: 2.2,
      lightAngle: -140,
      sat: 145,
      bright: 1.05,
      tint: "rgba(255,255,255,0.06)",
      rim: 0.45
    },
    frosted: {
      label: "Mleczne",
      refraction: 60,
      bezel: 1,
      curvature: 4,
      ior: 2.4,
      invert: false,
      chroma: 0.6,
      blur: 12,
      specular: 0.45,
      specularWidth: 8,
      lightAngle: -140,
      sat: 165,
      bright: 1.08,
      tint: "rgba(255,255,255,0.12)",
      rim: 0.75
    },
    crystal: {
      label: "Kryształ",
      refraction: 60,
      bezel: 1,
      curvature: 4,
      ior: 2.4,
      invert: false,
      chroma: 0.6,
      blur: 0,
      specular: 1,
      specularWidth: 0.5,
      lightAngle: -150,
      sat: 135,
      bright: 1.04,
      tint: "rgba(255,255,255,0.03)",
      rim: 1.0
    }
  };
  const LG_MODE_ORDER = ["subtle", "frosted", "crystal"];
  const LG_NEUTRAL = 128;
  const LG_FILTER_SUPPORTED = /(Chrome|Chromium|Edg)\//.test(navigator.userAgent);
  const LG_SELECTORS = [
    ".lg-auto",
    ".lg-glass",
    ".app-tile-icon",
    ".lock-pill",
    ".auth-cancel-btn",
    ".switcher-card",
    ".sys-glass-bar",
    ".cc-top-btn",
    ".cc-top-pill",
    ".cc-card",
    ".cc-round",
    ".cc-focus-pill",
    ".cc-slider",
    ".cc-aa-pill",
    ".cc-conn-wide-pill",
    ".cc-conn-sq-tile",
    ".cc-media-modal",
    ".cc-glass-theme .settings-card",
    ".cc-glass-theme .settings-group",
    ".cc-glass-theme .settings-section",
    ".cc-glass-theme .settings-row"
  ];
  const LG_SELECTOR_LIST = LG_SELECTORS.join(",");
  const LG_SKIP_CLASSES = ["cc-sheet", "cc-backdrop", "cc-exp-overlay", "lg-skip"];
  const lgProfileCache = new Map();
  const lgMapCache = new Map();

  let lgMode = "subtle";
  try {
    const saved = localStorage.getItem(LG_MODE_KEY);
    if (saved && LG_MODES[saved]) lgMode = saved;
  } catch {}

  function lgProfileTable(curvature, ior) {
    const key = `${curvature}|${ior}`;
    let table = lgProfileCache.get(key);
    if (table) return table;
    const N = 512;
    table = new Float32Array(N + 1);
    let max = 0;
    for (let i = 0; i <= N; i++) {
      const s = Math.min(i / N, 1 - 1e-6);
      const a = Math.pow(1 - s, curvature);
      const slope = Math.pow(1 - s, curvature - 1) * Math.pow(Math.max(1 - a, 1e-9), 1 / curvature - 1);
      const theta = Math.atan(slope);
      const refracted = Math.asin(Math.sin(theta) / ior);
      const bend = Math.tan(theta - refracted);
      table[i] = bend;
      if (bend > max) max = bend;
    }
    for (let i = 0; i <= N; i++) table[i] /= max || 1;
    table[N] = 0;
    lgProfileCache.set(key, table);
    return table;
  }

  function lgRimLight(rim, facing) {
    const shade = 0.12 + 0.88 * (facing > 0 ? facing : -0.4 * facing);
    return LG_NEUTRAL + Math.round(127 * Math.min(1, rim * shade));
  }

  function lgWritePx(px, o, r, g, b, a) {
    px[o] = r;
    px[o + 1] = g;
    px[o + 2] = b;
    px[o + 3] = a;
  }

  function lgMapDataUrl(key, W, H, radius, mode) {
    if (lgMapCache.has(key)) return lgMapCache.get(key);

    const scale = Math.min(1, 180 / Math.max(W, H, 1));
    const mw = Math.max(2, Math.round(W * scale));
    const mh = Math.max(2, Math.round(H * scale));
    const canvas = document.createElement("canvas");
    canvas.width = mw;
    canvas.height = mh;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(mw, mh);
    const px = image.data;

    const sx = W / mw;
    const sy = H / mh;
    const hw = W / 2;
    const hh = H / 2;
    const r = Math.max(0, Math.min(radius, hw, hh));
    const bezel = Math.max(0.5, mode.bezel * Math.min(hw, hh));
    const table = lgProfileTable(mode.curvature, mode.ior);
    const N = table.length - 1;
    const rimWidth = Math.max(0.5, mode.specularWidth);
    const aa = Math.max(sx, sy);
    const angle = (mode.lightAngle * Math.PI) / 180;
    const lx = Math.cos(angle);
    const ly = Math.sin(angle);
    const dir = mode.invert ? -1 : 1;

    const qw = Math.ceil(mw / 2);
    const qh = Math.ceil(mh / 2);
    for (let j = 0; j < qh; j++) {
      const y = (j + 0.5) * sy - hh;
      for (let i = 0; i < qw; i++) {
        const x = (i + 0.5) * sx - hw;
        const qx = -x - (hw - r);
        const qy = -y - (hh - r);
        const ox = Math.max(qx, 0);
        const oy = Math.max(qy, 0);
        const corner = Math.hypot(ox, oy);
        const dist = corner + Math.min(Math.max(qx, qy), 0) - r;
        const alpha = Math.min(1, Math.max(0, 0.5 - dist / aa));
        if (alpha <= 0) continue;

        let nx, ny;
        if (qx > 0 && qy > 0) {
          nx = ox / corner;
          ny = oy / corner;
        } else if (qx > qy) {
          nx = 1;
          ny = 0;
        } else {
          nx = 0;
          ny = 1;
        }

        const inset = Math.max(0, -dist);
        const s = inset / bezel;
        const m = s >= 1 ? 0 : table[Math.min(N, Math.round(s * N))];
        const bx = Math.round(127 * m * nx * dir);
        const by = Math.round(127 * m * ny * dir);

        const crisp = Math.max(0, 1 - inset / rimWidth);
        const glow = Math.max(0, 1 - inset / (rimWidth * 5));
        const rim = mode.specular * (crisp * crisp + 0.3 * glow * glow);
        const a = Math.round(alpha * 255);

        const i2 = mw - 1 - i;
        const j2 = mh - 1 - j;
        lgWritePx(px, (j * mw + i) * 4, LG_NEUTRAL + bx, LG_NEUTRAL + by, lgRimLight(rim, -nx * lx - ny * ly), a);
        if (i2 !== i) lgWritePx(px, (j * mw + i2) * 4, LG_NEUTRAL - bx, LG_NEUTRAL + by, lgRimLight(rim, nx * lx - ny * ly), a);
        if (j2 !== j) lgWritePx(px, (j2 * mw + i) * 4, LG_NEUTRAL + bx, LG_NEUTRAL - by, lgRimLight(rim, -nx * lx + ny * ly), a);
        if (i2 !== i && j2 !== j) lgWritePx(px, (j2 * mw + i2) * 4, LG_NEUTRAL - bx, LG_NEUTRAL - by, lgRimLight(rim, nx * lx + ny * ly), a);
      }
    }
    ctx.putImageData(image, 0, 0);
    const url = canvas.toDataURL("image/png");
    if (lgMapCache.size >= 48) lgMapCache.delete(lgMapCache.keys().next().value);
    lgMapCache.set(key, url);
    return url;
  }

  function lgHolder(doc) {
    if (!doc || !doc.body) return null;
    let holder = doc.getElementById("cc-lg-svg");
    if (holder) return holder;
    holder = doc.createElement("div");
    holder.id = "cc-lg-svg";
    holder.setAttribute("aria-hidden", "true");
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
    holder.innerHTML = `<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs></defs></svg>`;
    doc.body.appendChild(holder);
    return holder;
  }

  function lgEnsureFilter(doc, id, href, W, H, mode) {
    if (doc.getElementById(id)) return true;
    const holder = lgHolder(doc);
    const defs = holder && holder.querySelector("defs");
    if (!defs) return false;

    const NS = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs) => {
      const el = doc.createElementNS(NS, tag);
      for (const k in attrs) el.setAttribute(k, String(attrs[k]));
      return el;
    };

    const f = mk("filter", {
      id,
      filterUnits: "objectBoundingBox",
      primitiveUnits: "objectBoundingBox",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      "color-interpolation-filters": "sRGB"
    });

    f.appendChild(mk("feFlood", { "flood-color": "rgb(128,128,128)", "flood-opacity": 1, result: "neutral" }));
    f.appendChild(mk("feImage", { href, preserveAspectRatio: "none", x: 0, y: 0, width: 1, height: 1, result: "lensShape" }));
    f.appendChild(mk("feComposite", { in: "lensShape", in2: "neutral", operator: "over", result: "map" }));

    let source = "SourceGraphic";
    if (mode.blur > 0) {
      f.appendChild(mk("feGaussianBlur", { in: "SourceGraphic", stdDeviation: `${mode.blur / W} ${mode.blur / H}`, result: "frosted" }));
      source = "frosted";
    }

    const baseScale = (2 * mode.refraction) / Math.max(W, 1);
    if (mode.chroma > 0) {
      const channels = [
        "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
        "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
        "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
      ];
      const scales = [baseScale, baseScale * (1 + mode.chroma / 2), baseScale * (1 + mode.chroma)];
      channels.forEach((values, i) => {
        f.appendChild(mk("feDisplacementMap", {
          in: source,
          in2: "map",
          scale: scales[i],
          xChannelSelector: "R",
          yChannelSelector: "G"
        }));
        f.appendChild(mk("feColorMatrix", { type: "matrix", values, result: `ch${i}` }));
      });
      f.appendChild(mk("feComposite", { in: "ch0", in2: "ch1", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result: "rg" }));
      f.appendChild(mk("feComposite", { in: "rg", in2: "ch2", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result: "refracted" }));
    } else {
      f.appendChild(mk("feDisplacementMap", {
        in: source,
        in2: "map",
        scale: baseScale,
        xChannelSelector: "R",
        yChannelSelector: "G",
        result: "refracted"
      }));
    }

    let lit = "refracted";
    if (mode.specular > 0) {
      f.appendChild(mk("feColorMatrix", {
        in: "map",
        type: "matrix",
        values: `0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 2 0 ${-(2 * LG_NEUTRAL) / 255}`,
        result: "rim"
      }));
      f.appendChild(mk("feComposite", { in: "rim", in2: "refracted", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result: "lit" }));
      lit = "lit";
    }

    f.appendChild(mk("feComposite", { in: lit, in2: "lensShape", operator: "in", result: "lens" }));
    f.appendChild(mk("feComposite", { in: "SourceGraphic", in2: "lensShape", operator: "out", result: "outside" }));
    f.appendChild(mk("feComposite", { in: "lens", in2: "outside", operator: "over" }));

    defs.appendChild(f);
    return true;
  }

  function lgApplyRefraction(doc, el) {
    if (!LG_FILTER_SUPPORTED) return;
    const win = doc.defaultView;
    if (!win) return;
    const W = el.offsetWidth;
    const H = el.offsetHeight;
    if (W < 8 || H < 8 || W > 900 || H > 1400) {
      if (el.__lgKey) {
        el.style.removeProperty("backdrop-filter");
        el.__lgKey = null;
      }
      return;
    }
    const cs = win.getComputedStyle(el);
    const rawRadius = cs.borderTopLeftRadius || "0";
    let radius = parseFloat(rawRadius) || 0;
    if (rawRadius.indexOf("%") >= 0) radius = (radius / 100) * Math.min(W, H);
    radius = Math.min(radius, W / 2, H / 2);

    const key = `${W}x${H}r${Math.round(radius)}m${lgMode}`;
    if (el.__lgKey === key) return;

    const mode = LG_MODES[lgMode];
    const id = "lgf-" + key.replace(/[^a-z0-9]/gi, "_");
    const href = lgMapDataUrl(key, W, H, radius, mode);
    if (!lgEnsureFilter(doc, id, href, W, H, mode)) return;

    el.__lgKey = key;
    el.style.setProperty(
      "backdrop-filter",
      `url(#${id}) saturate(${mode.sat}%) brightness(${mode.bright})`,
      "important"
    );
  }

  function lgDocState(doc) {
    if (doc.__lgState) return doc.__lgState;
    const win = doc.defaultView;
    const state = { ro: null, queued: new Set(), raf: 0 };
    if (win && win.ResizeObserver) {
      state.ro = new win.ResizeObserver((entries) => {
        entries.forEach((en) => state.queued.add(en.target));
        if (state.raf) return;
        state.raf = win.requestAnimationFrame(() => {
          state.raf = 0;
          state.queued.forEach((el) => { try { lgApplyRefraction(doc, el); } catch {} });
          state.queued.clear();
        });
      });
    }
    doc.__lgState = state;
    return state;
  }

  function scanLiquidGlass(doc) {
    const win = doc && doc.defaultView;
    if (!win || !doc.body) return;
    const state = lgDocState(doc);
    const listed = new Set(doc.body.querySelectorAll(LG_SELECTOR_LIST));
    const all = doc.body.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.closest && el.closest("#cc-lg-svg")) continue;
      let skip = false;
      for (const c of LG_SKIP_CLASSES) if (el.classList.contains(c)) { skip = true; break; }
      if (skip) continue;

      let isGlass = listed.has(el);
      if (!isGlass) {
        if (el.__lgChecked) continue;
        if (el.offsetWidth < 8 || el.offsetHeight < 8) continue;
        el.__lgChecked = true;
        const cs = win.getComputedStyle(el);
        const bf = cs.backdropFilter || cs.webkitBackdropFilter;
        if (!bf || bf === "none") continue;
        const r = el.getBoundingClientRect();
        if (r.width >= win.innerWidth * 0.95 && r.height >= win.innerHeight * 0.9) continue;
        el.classList.add("lg-auto");
        isGlass = true;
      }
      if (!el.__lgGlass) {
        el.__lgGlass = true;
        if (state.ro) state.ro.observe(el);
      }
      lgApplyRefraction(doc, el);
    }
  }

  function watchLiquidGlass(doc) {
    if (!doc || !doc.body || doc.__lgWatching) return;
    doc.__lgWatching = true;
    let timer = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        try { scanLiquidGlass(doc); } catch {}
      }, 400);
    };
    try {
      new MutationObserver(schedule).observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class"]
      });
    } catch {}
    schedule();
  }

  function prepareLiquidGlassDoc(doc) {
    if (!doc || !doc.documentElement) return;
    if (doc.documentElement.getAttribute("data-lg-mode") !== lgMode) {
      doc.documentElement.setAttribute("data-lg-mode", lgMode);
    }
    lgHolder(doc);
    watchLiquidGlass(doc);
  }

  function lgAllDocs() {
    const docs = [document];
    try {
      if (window.parent && window.parent !== window && window.parent.document) docs.push(window.parent.document);
    } catch {}
    document.querySelectorAll("iframe").forEach((frame) => {
      try { if (frame.contentDocument) docs.push(frame.contentDocument); } catch {}
    });
    return docs;
  }

  function lgUpdateModeButton() {
    const label = LG_MODES[lgMode].label;
    const scope = (typeof sheetEl !== "undefined" && sheetEl) ? sheetEl : document;
    const btn = scope.querySelector("#ccGlassMode");
    if (btn) btn.title = `Szkło: ${label}`;
    const txt = scope.querySelector("#ccGlassModeLabel");
    if (txt) txt.textContent = label;
  }

  function setLiquidGlassMode(mode) {
    if (!LG_MODES[mode]) return lgMode;
    lgMode = mode;
    try { localStorage.setItem(LG_MODE_KEY, mode); } catch {}
    lgAllDocs().forEach((doc) => {
      try {
        doc.documentElement.setAttribute("data-lg-mode", mode);
        const holder = doc.getElementById("cc-lg-svg");
        const defs = holder && holder.querySelector("defs");
        if (defs) defs.textContent = "";
        doc.querySelectorAll(".lg-auto, " + LG_SELECTOR_LIST).forEach((el) => {
          el.__lgKey = null;
          lgApplyRefraction(doc, el);
        });
      } catch {}
    });
    lgUpdateModeButton();
    return lgMode;
  }

  function cycleLiquidGlassMode() {
    const next = LG_MODE_ORDER[(LG_MODE_ORDER.indexOf(lgMode) + 1) % LG_MODE_ORDER.length];
    return setLiquidGlassMode(next);
  }

  window.ZeniLiquidGlass = {
    modes: LG_MODE_ORDER.slice(),
    getMode: () => lgMode,
    setMode: setLiquidGlassMode,
    cycleMode: cycleLiquidGlassMode,
    refresh: () => lgAllDocs().forEach((d) => { try { scanLiquidGlass(d); } catch {} })
  };

  function getLiquidGlassCss() {
    const sel = LG_SELECTORS.join(",\n      ");
    const vars = (name, m) => `
      html[data-lg-mode="${name}"] {
        --lg-blur: ${m.blur}px;
        --lg-bright: ${m.bright};
        --lg-sat: ${m.sat}%;
        --lg-tint: ${m.tint};
        --lg-rim: ${m.rim};
      }`;
    return `
      :root {
        --lg-blur: ${LG_MODES.subtle.blur}px;
        --lg-bright: ${LG_MODES.subtle.bright};
        --lg-sat: ${LG_MODES.subtle.sat}%;
        --lg-tint: ${LG_MODES.subtle.tint};
        --lg-rim: ${LG_MODES.subtle.rim};
      }
      ${vars("subtle", LG_MODES.subtle)}
      ${vars("frosted", LG_MODES.frosted)}
      ${vars("crystal", LG_MODES.crystal)}

      ${sel} {
        -webkit-backdrop-filter: blur(var(--lg-blur)) saturate(var(--lg-sat)) brightness(var(--lg-bright)) !important;
        backdrop-filter: blur(var(--lg-blur)) saturate(var(--lg-sat)) brightness(var(--lg-bright)) !important;
        box-shadow:
          inset 0 0 0 999px var(--lg-tint),
          inset 0 1px 1px rgba(255, 255, 255, calc(0.60 * var(--lg-rim))),
          inset 0 -1px 1px rgba(255, 255, 255, calc(0.20 * var(--lg-rim))),
          inset 1px 0 1px rgba(255, 255, 255, calc(0.16 * var(--lg-rim))),
          inset 0 0 22px rgba(255, 255, 255, calc(0.08 * var(--lg-rim))),
          0 10px 28px rgba(0, 0, 0, 0.28) !important;
      }
    `;
  }

  function getSharedGlassCss() {
    return `
      :root {
        --cc-glass-blur: 28px;
        --cc-glass-saturate: 135%;
        --cc-glass-bg: linear-gradient(
          180deg,
          rgba(255, 255, 255, 0.16) 0%,
          rgba(165, 170, 180, 0.24) 55%,
          rgba(120, 124, 134, 0.28) 100%
        );
        --cc-glass-surface: linear-gradient(
          180deg,
          rgba(255, 255, 255, 0.20) 0%,
          rgba(170, 175, 185, 0.28) 58%,
          rgba(128, 133, 143, 0.32) 100%
        );
        --cc-glass-border: 1px solid rgba(255, 255, 255, 0.22);
        --cc-glass-shadow:
          inset 0 1px 0.5px rgba(255, 255, 255, 0.42),
          inset 0 -1px 0.5px rgba(255, 255, 255, 0.12),
          0 12px 26px rgba(0, 0, 0, 0.22);
        --cc-glass-text: #ffffff;
        --cc-glass-muted: rgba(255, 255, 255, 0.74);
      }

      .cc-glass-theme .settings-screen,
      .cc-glass-theme .settings-view,
      .cc-glass-theme .settings-panel,
      .cc-glass-theme .settings-app,
      .cc-glass-theme [data-app="settings"],
      .cc-glass-theme [data-app-id="settings"] {
        color: var(--cc-glass-text);
      }

      .cc-glass-theme .settings-card,
      .cc-glass-theme .settings-group,
      .cc-glass-theme .settings-section,
      .cc-glass-theme .settings-row,
      .cc-glass-theme .settings-item,
      .cc-glass-theme .settings-pill,
      .cc-glass-theme [data-app="settings"] .card,
      .cc-glass-theme [data-app="settings"] .group,
      .cc-glass-theme [data-app="settings"] .row,
      .cc-glass-theme [data-app-id="settings"] .card,
      .cc-glass-theme [data-app-id="settings"] .group,
      .cc-glass-theme [data-app-id="settings"] .row {
        background: var(--cc-glass-surface);
        border: var(--cc-glass-border);
        box-shadow: var(--cc-glass-shadow);
        backdrop-filter: blur(var(--cc-glass-blur)) saturate(var(--cc-glass-saturate));
        -webkit-backdrop-filter: blur(var(--cc-glass-blur)) saturate(var(--cc-glass-saturate));
        color: var(--cc-glass-text);
      }

      .cc-glass-theme .settings-card,
      .cc-glass-theme .settings-group,
      .cc-glass-theme [data-app="settings"] .card,
      .cc-glass-theme [data-app-id="settings"] .card {
        border-radius: 26px;
      }

      .cc-glass-theme .settings-muted,
      .cc-glass-theme .settings-subtitle,
      .cc-glass-theme [data-app="settings"] .muted,
      .cc-glass-theme [data-app-id="settings"] .muted {
        color: var(--cc-glass-muted);
      }
    `;
  }

  function injectStylesIntoDocument(doc, idSuffix) {
    if (!doc || !doc.head) return;
    const styleId = `cc-injected-styles-${idSuffix}`;
    let style = doc.getElementById(styleId);
    if (!style) {
      style = doc.createElement("style");
      style.id = styleId;
      doc.head.appendChild(style);
    }

    if (idSuffix !== "main") {
      const css = getSharedGlassCss();
      if (style.textContent !== css) style.textContent = css;
      return;
    }

    style.textContent = `
      ${getSharedGlassCss()}

      .cc-hit-zone,
      .cc-backdrop,
      .cc-sheet,
      .cc-sheet *,
      .cc-sheet *::before,
      .cc-sheet *::after {
        box-sizing: border-box;
      }

      .cc-hit-zone {
        position: absolute;
        top: 0;
        right: 0;
        width: 58%;
        height: calc(62px + env(safe-area-inset-top, 0px));
        z-index: 210;
        touch-action: none;
        cursor: ns-resize;
      }

      .cc-backdrop {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        z-index: 220;
        background: rgba(20, 22, 27, 0.62);
        backdrop-filter: blur(28px) saturate(70%) brightness(0.72);
        -webkit-backdrop-filter: blur(28px) saturate(70%) brightness(0.72);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.24s ease;
      }

      .cc-backdrop.open {
        opacity: 1;
        pointer-events: auto;
      }

      .cc-sheet {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        z-index: 230;
        padding: calc(48px + env(safe-area-inset-top, 0px)) 18px calc(52px + env(safe-area-inset-bottom, 0px));
        overflow-y: auto;
        overflow-x: hidden;
        -webkit-overflow-scrolling: touch;
        transform: translate3d(0, -100%, 0);
        opacity: 0;
        pointer-events: none;
        will-change: transform, opacity;
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
      }

      .cc-sheet::-webkit-scrollbar {
        display: none;
      }

      .cc-sheet.open {
        transform: translate3d(0, 0, 0);
        opacity: 1;
        pointer-events: auto;
      }

      .cc-sheet.dragging {
        transition: none !important;
      }

      .cc-sheet.sub-expanded .cc-top-row,
      .cc-sheet.sub-expanded .cc-grid {
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }

      .cc-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
        transition: opacity 0.16s ease;
      }

      .cc-top-btn,
      .cc-top-pill,
      .cc-card,
      .cc-round,
      .cc-focus-pill,
      .cc-slider,
      .cc-aa-pill {
        border: var(--cc-glass-border);
        background: var(--cc-glass-bg);
        backdrop-filter: blur(var(--cc-glass-blur)) saturate(var(--cc-glass-saturate));
        -webkit-backdrop-filter: blur(var(--cc-glass-blur)) saturate(var(--cc-glass-saturate));
        box-shadow: var(--cc-glass-shadow);
        color: var(--cc-glass-text);
      }

      .cc-top-btn {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .cc-top-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 14px;
        border-radius: 999px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }

      .cc-grid {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 14px 12px;
        align-items: center;
        justify-items: center;
        transition: opacity 0.16s ease;
      }

      .cc-card {
        width: 100%;
        height: 154px;
        grid-column: span 2;
        border-radius: 34px;
        overflow: hidden;
        transition: transform 0.18s ease;
      }

      .cc-card.cc-pressing {
        transform: scale(1.03);
      }

      .cc-exp-overlay {
        position: absolute;
        inset: 0;
        z-index: 250;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px 24px;
        background: rgba(28, 30, 36, 0.72);
        backdrop-filter: blur(34px) saturate(65%) brightness(0.75);
        -webkit-backdrop-filter: blur(34px) saturate(65%) brightness(0.75);
      }

      .cc-exp-overlay.open {
        display: flex;
      }

      .cc-conn-sheet {
        width: 100%;
        max-width: 332px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .cc-conn-wide-pill,
      .cc-conn-sq-tile {
        border: 1px solid rgba(255, 255, 255, 0.24);
        background: var(--cc-glass-surface);
        backdrop-filter: blur(30px) saturate(130%);
        -webkit-backdrop-filter: blur(30px) saturate(130%);
        box-shadow:
          inset 0 1px 0.5px rgba(255, 255, 255, 0.48),
          inset 0 -1px 0.5px rgba(255, 255, 255, 0.14),
          0 14px 28px rgba(0, 0, 0, 0.28);
        color: #ffffff;
      }

      .cc-conn-wide-pill {
        width: 100%;
        border-radius: 999px;
        padding: 12px 18px;
        display: flex;
        align-items: center;
        gap: 14px;
        text-align: left;
        cursor: pointer;
      }

      .cc-conn-two-col {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }

      .cc-conn-sq-tile {
        width: 100%;
        height: 146px;
        border-radius: 34px;
        padding: 16px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        text-align: left;
        cursor: pointer;
      }

      .cc-conn-badge {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-size: 16px;
        font-weight: 700;
        flex-shrink: 0;
      }

      .cc-conn-sq-tile.blue-on .cc-conn-badge {
        background: #0a84ff;
        color: #ffffff;
      }

      .cc-conn-sq-tile.green-on .cc-conn-badge {
        background: #30d158;
        color: #ffffff;
      }

      .cc-conn-wide-pill.orange-on .cc-conn-badge {
        background: #ff9f0a;
        color: #ffffff;
      }

      .cc-conn-wide-pill.green-on .cc-conn-badge {
        background: #30d158;
        color: #ffffff;
      }

      .cc-conn-title {
        font-size: 15px;
        font-weight: 700;
        line-height: 1.2;
        color: #ffffff;
      }

      .cc-conn-sub {
        font-size: 13px;
        color: rgba(255, 255, 255, 0.78);
        line-height: 1.25;
        margin-top: 3px;
      }

      .cc-media-modal {
        width: 100%;
        max-width: 332px;
        border-radius: 40px;
        padding: 20px;
        border: 1px solid rgba(255, 255, 255, 0.24);
        background: var(--cc-glass-surface);
        backdrop-filter: blur(30px) saturate(135%);
        -webkit-backdrop-filter: blur(30px) saturate(135%);
        box-shadow:
          inset 0 1px 0.5px rgba(255, 255, 255, 0.5),
          inset 0 -1px 0.5px rgba(255, 255, 255, 0.14),
          0 22px 46px rgba(0, 0, 0, 0.36);
        color: #ffffff;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .cc-modal-cover {
        width: 100%;
        aspect-ratio: 1 / 1;
        border-radius: 26px;
        background: rgba(110, 116, 128, 0.45);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 56px;
        color: #ffffff;
      }

      .cc-modal-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .cc-modal-title {
        font-size: 18px;
        font-weight: 700;
        line-height: 1.2;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: #ffffff;
      }

      .cc-modal-artist {
        font-size: 14px;
        color: rgba(255, 255, 255, 0.72);
        margin-top: 2px;
      }

      .cc-modal-device-btn {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-size: 16px;
        cursor: pointer;
        flex-shrink: 0;
      }

      .cc-progress-wrap {
        width: 100%;
      }

      .cc-progress-bar {
        width: 100%;
        height: 5px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.24);
        overflow: hidden;
        cursor: pointer;
      }

      .cc-progress-fill {
        height: 100%;
        width: 5%;
        border-radius: 999px;
        background: #ffffff;
      }

      .cc-progress-times {
        display: flex;
        justify-content: space-between;
        font-size: 11.5px;
        color: rgba(255, 255, 255, 0.72);
        margin-top: 6px;
        font-variant-numeric: tabular-nums;
      }

      .cc-modal-transport {
        display: flex;
        align-items: center;
        justify-content: space-around;
        padding: 2px 10px;
      }

      .cc-modal-transport button {
        border: 0;
        background: transparent;
        color: #ffffff;
        font-size: 28px;
        cursor: pointer;
        padding: 4px 10px;
      }

      .cc-modal-vol-track {
        position: relative;
        width: 100%;
        height: 24px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.22);
        overflow: hidden;
        touch-action: none;
        cursor: ew-resize;
        display: flex;
        align-items: center;
      }

      .cc-modal-vol-fill {
        height: 100%;
        width: 70%;
        background: rgba(255, 255, 255, 0.95);
        pointer-events: none;
      }

      .cc-modal-vol-icons {
        position: absolute;
        inset: 0;
        padding: 0 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: #20232a;
        pointer-events: none;
        font-weight: 700;
      }

      .cc-modal-output-pill {
        align-self: center;
        padding: 8px 16px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }

      .cc-conn-grid {
        width: 100%;
        height: 100%;
        padding: 12px;
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        grid-template-rows: repeat(2, 1fr);
        gap: 8px;
        place-items: center;
      }

      .cc-big-conn {
        width: 56px;
        height: 56px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .cc-sub-cluster {
        width: 56px;
        height: 56px;
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        grid-template-rows: repeat(2, 1fr);
        gap: 4px;
        place-items: center;
      }

      .cc-sub-conn {
        width: 25px;
        height: 25px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-size: 10.5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .cc-big-conn.blue-on { background: #0a84ff; }
      .cc-big-conn.orange-on { background: #ff9f0a; }
      .cc-big-conn.green-on, .cc-sub-conn.green-on { background: #30d158; color: #ffffff; }
      .cc-sub-conn.white-on { background: #ffffff; color: #0a84ff; }

      .cc-media-wrap {
        width: 100%;
        height: 100%;
        padding: 13px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .cc-media-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
      }

      .cc-album-art {
        width: 42px;
        height: 42px;
        border-radius: 11px;
        background: rgba(255, 255, 255, 0.16);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .cc-airplay-badge {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.16);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .cc-media-label {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cc-media-btns {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 4px;
      }

      .cc-media-btns button {
        border: 0;
        background: transparent;
        color: #ffffff;
        font-size: 18px;
        cursor: pointer;
      }

      .cc-round {
        width: 68px;
        height: 68px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .cc-round.active-white {
        background: rgba(255, 255, 255, 0.94);
        color: #1c1f26;
      }

      .cc-round.active-yellow {
        background: rgba(255, 255, 255, 0.94);
        color: #ff9f0a;
      }

      .cc-focus-pill {
        grid-column: span 2;
        width: 100%;
        height: 68px;
        border-radius: 999px;
        padding: 0 12px;
        display: flex;
        align-items: center;
        gap: 10px;
        cursor: pointer;
      }

      .cc-focus-pill.active-white {
        background: rgba(255, 255, 255, 0.94);
        color: #1c1f26;
      }

      .cc-focus-icon {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.16);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .cc-focus-text {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.15;
        text-align: left;
      }

      .cc-slider,
      .cc-aa-pill {
        position: relative;
        grid-row: span 2;
        width: 68px;
        height: 150px;
        border-radius: 999px;
        overflow: hidden;
        cursor: pointer;
      }

      .cc-slider {
        touch-action: none;
        cursor: ns-resize;
      }

      .cc-aa-pill {
        grid-column: 4;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-end;
        padding-bottom: 18px;
      }

      .cc-slider-fill,
      .cc-aa-fill {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(255, 255, 255, 0.95);
        pointer-events: none;
      }

      .cc-slider-fill { height: 75%; }
      .cc-aa-fill { height: 36%; }

      .cc-slider-glyph {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 18px;
        z-index: 2;
        display: flex;
        justify-content: center;
        pointer-events: none;
      }

      .cc-aa-content {
        position: relative;
        z-index: 2;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        pointer-events: none;
      }

      .cc-aa-letters {
        font-size: 21px;
        font-weight: 800;
        color: #0a84ff;
      }

      .cc-aa-pct {
        font-size: 11px;
        font-weight: 700;
        color: #1c1f26;
      }

      .cc-svg {
        width: 24px;
        height: 24px;
        stroke: currentColor;
        stroke-width: 2;
        fill: none;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      ${getLiquidGlassCss()}

      .no-blur .lg-auto,
      .no-blur .cc-backdrop,
      .no-blur .cc-sheet,
      .no-blur .cc-exp-overlay,
      .no-blur .cc-top-btn,
      .no-blur .cc-top-pill,
      .no-blur .cc-card,
      .no-blur .cc-round,
      .no-blur .cc-focus-pill,
      .no-blur .cc-slider,
      .no-blur .cc-aa-pill,
      .no-blur .cc-conn-wide-pill,
      .no-blur .cc-conn-sq-tile,
      .no-blur .cc-media-modal,
      .no-blur .settings-card,
      .no-blur .settings-group,
      .no-blur .settings-section,
      .no-blur .settings-row {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
    `;
  }

  function applyGlassThemeToDoc(doc, suffix) {
    if (!doc) return;
    injectStylesIntoDocument(doc, suffix);
    doc.documentElement?.classList.add("cc-glass-theme");
    doc.body?.classList.add("cc-glass-theme");
    prepareLiquidGlassDoc(doc);
  }

  function syncGlassThemeEverywhere() {
    applyGlassThemeToDoc(document, "main");
    try {
      if (window.parent && window.parent !== window && window.parent.document) {
        applyGlassThemeToDoc(window.parent.document, "parent");
      }
    } catch {}

    document.querySelectorAll("iframe").forEach((frame, idx) => {
      try {
        if (frame.contentDocument) {
          applyGlassThemeToDoc(frame.contentDocument, `frame-${idx}`);
        }
      } catch {}
    });
  }

  function syncGlassThemeToFrames() {
    document.querySelectorAll("iframe").forEach((frame, idx) => {
      try {
        if (frame.contentDocument) {
          applyGlassThemeToDoc(frame.contentDocument, `frame-${idx}`);
        }
      } catch {}
    });
  }

  function injectStyles() {
    syncGlassThemeEverywhere();
  }

  function readSavedState() {
    try {
      if (window.LiquidThemeBridge && typeof window.LiquidThemeBridge.getSettings === "function") {
        state = { ...DEFAULTS, ...window.LiquidThemeBridge.getSettings() };
        return;
      }
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        state = { ...DEFAULTS, ...JSON.parse(raw) };
      }
    } catch {}
  }

  function applyBrightnessLayer() {
    const layer = document.getElementById("brightnessLayer");
    const bright = Math.max(25, Math.min(100, Number(state.brightness) || 100));
    if (layer) {
      layer.style.opacity = ((100 - bright) / 105).toFixed(3);
    }
  }

  function writeSavedState(broadcast = true) {
    if (window.LiquidThemeBridge && typeof window.LiquidThemeBridge.applySettings === "function") {
      state = window.LiquidThemeBridge.applySettings(state, { broadcast });
      return;
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state));
    } catch {}
    applyBrightnessLayer();
    if (broadcast) {
      const msg = {
        source: "GLASS_OS",
        type: "SETTINGS_UPDATED",
        payload: { settings: { ...state }, themeStyle: "cc-glass-theme" }
      };
      try { window.postMessage(msg, "*"); } catch {}
      document.querySelectorAll("iframe").forEach((frame) => {
        try { frame.contentWindow?.postMessage(msg, "*"); } catch {}
      });
    }
  }

  function applyVisualEffects() {
    syncGlassThemeEverywhere();

    const scale = Math.max(85, Math.min(130, Number(state.textScale) || 100));
    document.documentElement.style.fontSize = `${scale}%`;

    if (state.theme) {
      document.documentElement.setAttribute("data-theme", String(state.theme));
      if (document.body) {
        document.body.setAttribute("data-theme", String(state.theme));
      }
    }

    if (!flashlightOverlay) {
      flashlightOverlay = document.createElement("div");
      flashlightOverlay.style.cssText =
        "position:absolute;inset:0;background:rgba(255,250,235,0.22);pointer-events:none;z-index:140;opacity:0;";
      const shell = document.querySelector(".device-shell") || document.body;
      shell.appendChild(flashlightOverlay);
    }
    flashlightOverlay.style.opacity = state.flashlight ? "1" : "0";
    applyBrightnessLayer();
  }

  function syncMediaTimer() {
    if (mediaTimerId) {
      clearInterval(mediaTimerId);
      mediaTimerId = null;
    }
    if (playingMedia) {
      mediaTimerId = setInterval(() => {
        mediaElapsedSec += 1;
        if (mediaElapsedSec > mediaDurationSec) {
          mediaElapsedSec = 0;
        }
        syncMediaUI();
      }, 1000);
    }
  }

  function syncMediaUI() {
    if (!sheetEl) return;

    const labelText = playingMedia ? "Odtwarzanie · GlassOS" : "Nie odtwarza";
    const subText = playingMedia ? "GlassOS Audio" : "Wstrzymano";
    const playGlyph = playingMedia ? "❚❚" : "▶";

    const titleEl = sheetEl.querySelector("#ccMediaTitle");
    if (titleEl) titleEl.textContent = labelText;

    const modalTitleEl = sheetEl.querySelector("#ccModalTitle");
    if (modalTitleEl) modalTitleEl.textContent = labelText;

    const modalArtistEl = sheetEl.querySelector("#ccModalArtist");
    if (modalArtistEl) modalArtistEl.textContent = subText;

    const btnPlay = sheetEl.querySelector("#ccPlayToggle");
    if (btnPlay) btnPlay.textContent = playGlyph;

    const modalPlay = sheetEl.querySelector("#ccModalPlay");
    if (modalPlay) modalPlay.textContent = playGlyph;

    const pct = Math.max(0, Math.min(100, (mediaElapsedSec / mediaDurationSec) * 100));
    const fillEl = sheetEl.querySelector("#ccModalProgressFill");
    if (fillEl) fillEl.style.width = `${pct}%`;

    const elapsedEl = sheetEl.querySelector("#ccModalElapsed");
    if (elapsedEl) elapsedEl.textContent = formatTime(mediaElapsedSec);

    const remEl = sheetEl.querySelector("#ccModalRemaining");
    if (remEl) remEl.textContent = `-${formatTime(Math.max(0, mediaDurationSec - mediaElapsedSec))}`;
  }

  function syncUI() {
    if (!sheetEl) return;

    const airOn = Boolean(state.airplane);
    const wifiOn = Boolean(state.wifi) && !airOn;
    const dropOn = Boolean(state.airdrop) && !airOn;
    const cellOn = Boolean(state.cellular) && !airOn;
    const btOn = Boolean(state.bluetooth);
    const hotOn = Boolean(state.hotspot) && !airOn;
    const vpnOn = Boolean(state.vpn) && !airOn;

    sheetEl.querySelector("#ccAirplane")?.classList.toggle("orange-on", airOn);
    sheetEl.querySelector("#ccAirdrop")?.classList.toggle("blue-on", dropOn);
    sheetEl.querySelector("#ccWifi")?.classList.toggle("blue-on", wifiOn);
    sheetEl.querySelector("#ccCellular")?.classList.toggle("green-on", cellOn);
    sheetEl.querySelector("#ccBluetooth")?.classList.toggle("white-on", btOn);
    sheetEl.querySelector("#ccHotspot")?.classList.toggle("green-on", hotOn);

    sheetEl.querySelector("#ccExpAirplaneBtn")?.classList.toggle("orange-on", airOn);
    sheetEl.querySelector("#ccExpWifiBtn")?.classList.toggle("blue-on", wifiOn);
    sheetEl.querySelector("#ccExpAirdropBtn")?.classList.toggle("blue-on", dropOn);
    sheetEl.querySelector("#ccExpCellularBtn")?.classList.toggle("green-on", cellOn);
    sheetEl.querySelector("#ccExpBluetoothBtn")?.classList.toggle("blue-on", btOn);
    sheetEl.querySelector("#ccExpHotspotBtn")?.classList.toggle("green-on", hotOn);
    sheetEl.querySelector("#ccExpVpnBtn")?.classList.toggle("green-on", vpnOn);

    const setStatus = (id, text) => {
      const el = sheetEl.querySelector(id);
      if (el) el.textContent = text;
    };
    setStatus("#ccExpAirplaneStatus", airOn ? "Wł." : "Wył.");
    setStatus("#ccExpWifiStatus", wifiOn ? "Połączono" : "Wył.");
    setStatus("#ccExpAirdropStatus", dropOn ? "Tylko kontakty" : "Wył.");
    setStatus("#ccExpCellularStatus", cellOn ? "5G · Aktywne" : "Wył.");
    setStatus("#ccExpBluetoothStatus", btOn ? "Włączony" : "Wył.");
    setStatus("#ccExpHotspotStatus", hotOn ? "Wł." : "Wył.");
    setStatus("#ccExpVpnStatus", vpnOn ? "Połączono" : "Wył.");

    sheetEl.querySelector("#ccOrient")?.classList.toggle("active-white", Boolean(state.orientationLock));
    sheetEl.querySelector("#ccOrientAlt")?.classList.toggle("active-white", Boolean(state.orientationLock));
    sheetEl.querySelector("#ccFocus")?.classList.toggle("active-white", Boolean(state.focusMode));
    sheetEl.querySelector("#ccFocusRound")?.classList.toggle("active-white", Boolean(state.focusMode));
    sheetEl.querySelector("#ccFlash")?.classList.toggle("active-white", Boolean(state.flashlight));
    sheetEl.querySelector("#ccLowPower")?.classList.toggle("active-yellow", Boolean(state.lowPower));

    const bFill = sheetEl.querySelector("#ccBrightFill");
    const bright = Math.max(25, Math.min(100, Number(state.brightness) || 100));
    if (bFill) bFill.style.height = `${bright}%`;

    const vFill = sheetEl.querySelector("#ccVolFill");
    const vol = Math.max(0, Math.min(100, Number(state.volume) || 70));
    if (vFill) vFill.style.height = `${vol}%`;

    const modalVolFill = sheetEl.querySelector("#ccModalVolFill");
    if (modalVolFill) modalVolFill.style.width = `${vol}%`;

    const scale = Math.max(85, Math.min(130, Number(state.textScale) || 100));
    const aaVal = sheetEl.querySelector("#ccTextScaleVal");
    const aaFill = sheetEl.querySelector("#ccTextScaleFill");
    if (aaVal) aaVal.textContent = `${scale}%`;
    if (aaFill) aaFill.style.height = `${Math.round(((scale - 80) / 50) * 100)}%`;

    syncMediaUI();
    applyVisualEffects();
  }

  function syncExpandedModeClass() {
    if (!sheetEl) return;
    sheetEl.classList.toggle("sub-expanded", Boolean(connExpanded || mediaExpanded));
  }

  function resetOverlaysOnly() {
    connExpanded = false;
    mediaExpanded = false;
    sheetEl?.querySelector("#ccConnOverlay")?.classList.remove("open");
    sheetEl?.querySelector("#ccMediaOverlay")?.classList.remove("open");
    syncExpandedModeClass();
  }

  function setConnExpanded(expanded) {
    mediaExpanded = false;
    sheetEl?.querySelector("#ccMediaOverlay")?.classList.remove("open");
    connExpanded = Boolean(expanded);
    sheetEl?.querySelector("#ccConnOverlay")?.classList.toggle("open", connExpanded);
    syncExpandedModeClass();
  }

  function setMediaExpanded(expanded) {
    connExpanded = false;
    sheetEl?.querySelector("#ccConnOverlay")?.classList.remove("open");
    mediaExpanded = Boolean(expanded);
    sheetEl?.querySelector("#ccMediaOverlay")?.classList.toggle("open", mediaExpanded);
    syncExpandedModeClass();
  }

  function getSheetHeight() {
    if (!sheetEl) return 600;
    return Math.max(360, sheetEl.getBoundingClientRect().height || window.innerHeight || 600);
  }

  function hardResetCC() {
    gestureActive = false;
    sheetDragActive = false;
    barGestureActive = false;
    startY = 0;
    currentY = 0;
    sheetStartY = 0;
    sheetCurrentY = 0;
    sheetStartScrollTop = 0;
    barStartY = 0;
    barCurrentY = 0;
    isOpen = false;
    resetOverlaysOnly();

    if (sheetEl) {
      sheetEl.scrollTop = 0;
      sheetEl.classList.remove("open", "dragging", "sub-expanded");
      sheetEl.style.transform = "";
      sheetEl.style.opacity = "";
    }
    if (backdropEl) {
      backdropEl.classList.remove("open");
      backdropEl.style.opacity = "";
    }
  }

  function setOpen(nextOpen, dragOffsetPx = null) {
    if (!nextOpen) {
      hardResetCC();
      return;
    }

    isOpen = true;
    if (!sheetEl || !backdropEl) return;

    if (dragOffsetPx !== null) {
      const h = getSheetHeight();
      const clamped = Math.max(-h, Math.min(h, dragOffsetPx));
      const progress = Math.max(0, Math.min(1, 1 - Math.abs(clamped) / h));
      sheetEl.scrollTop = 0;
      sheetEl.classList.add("dragging", "open");
      backdropEl.classList.add("open");
      sheetEl.style.transform = `translate3d(0, ${clamped}px, 0)`;
      sheetEl.style.opacity = String(Math.max(0.2, progress));
      backdropEl.style.opacity = String(progress);
      return;
    }

    sheetEl.scrollTop = 0;
    sheetEl.classList.remove("dragging");
    sheetEl.style.transform = "";
    sheetEl.style.opacity = "";
    sheetEl.classList.add("open");
    backdropEl.classList.add("open");
    backdropEl.style.opacity = "";
  }

  function bindVerticalSlider(trackSelector, keyName, minVal, maxVal) {
    const track = sheetEl.querySelector(trackSelector);
    if (!track) return;

    const updateFromPointer = (clientY) => {
      const rect = track.getBoundingClientRect();
      if (!rect.height) return;
      const ratio = 1 - (clientY - rect.top) / rect.height;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      state[keyName] = Math.round(minVal + clampedRatio * (maxVal - minVal));
      syncUI();
      writeSavedState(true);
    };

    track.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      try { track.setPointerCapture(e.pointerId); } catch {}
      track.classList.add("dragging");
      updateFromPointer(e.clientY);
    });

    track.addEventListener("pointermove", (e) => {
      if (!track.classList.contains("dragging")) return;
      e.stopPropagation();
      updateFromPointer(e.clientY);
    });

    const endSlide = (e) => {
      if (!track.classList.contains("dragging")) return;
      e.stopPropagation();
      track.classList.remove("dragging");
      try { track.releasePointerCapture(e.pointerId); } catch {}
    };

    track.addEventListener("pointerup", endSlide);
    track.addEventListener("pointercancel", endSlide);
  }

  function bindHorizontalVolumeSlider(trackSelector) {
    const track = sheetEl.querySelector(trackSelector);
    if (!track) return;

    const updateFromPointer = (clientX) => {
      const rect = track.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = (clientX - rect.left) / rect.width;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      state.volume = Math.round(clampedRatio * 100);
      syncUI();
      writeSavedState(true);
    };

    track.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      try { track.setPointerCapture(e.pointerId); } catch {}
      updateFromPointer(e.clientX);
    });

    track.addEventListener("pointermove", (e) => {
      if (e.buttons === 0 && e.pressure === 0) return;
      e.stopPropagation();
      updateFromPointer(e.clientX);
    });

    const endSlide = (e) => {
      e.stopPropagation();
      try { track.releasePointerCapture(e.pointerId); } catch {}
    };

    track.addEventListener("pointerup", endSlide);
    track.addEventListener("pointercancel", endSlide);
  }

  function clickSettingsApp(doc) {
    if (!doc) return false;
    const direct = doc.querySelector(
      '[data-app-id="settings"], [data-app="settings"], .app-tile[data-app="settings"], .app-icon[data-app="settings"]'
    );
    if (direct && typeof direct.click === "function") {
      direct.click();
      return true;
    }

    const items = doc.querySelectorAll(".app-tile, .app-icon, .dock-item, .home-app, button, a");
    for (const el of items) {
      const txt = `${el.dataset.appId || ""} ${el.dataset.app || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.textContent || ""}`
        .trim()
        .toLowerCase();
      if (txt.length > 0 && txt.length < 50 && (txt.includes("ustawienia") || txt.includes("settings"))) {
        if (typeof el.click === "function") {
          el.click();
          return true;
        }
      }
    }
    return false;
  }

  function clickWallpaperInSettings(doc) {
    if (!doc) return false;
    const items = doc.querySelectorAll("button, a, [role='tab'], [data-tab], [data-section], [data-settings-tab], li");
    for (const el of items) {
      const meta = `${el.dataset.tab || ""} ${el.dataset.section || ""} ${el.dataset.settingsTab || ""} ${el.id || ""} ${el.textContent || ""}`
        .trim()
        .toLowerCase();
      if (meta.length > 0 && meta.length < 40 && (meta.includes("tapet") || meta.includes("wallpaper"))) {
        if (typeof el.click === "function") {
          el.click();
          return true;
        }
      }
    }
    return false;
  }

  function resetSettingsFrames(goToWallpaper) {
    const resetMsg = {
      source: "GLASS_OS",
      type: "RESET_VIEW",
      tab: goToWallpaper ? "wallpaper" : "main"
    };
    try { window.postMessage(resetMsg, "*"); } catch {}
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage(resetMsg, "*");
    } catch {}
    document.querySelectorAll("iframe").forEach((frame) => {
      try { frame.contentWindow?.postMessage(resetMsg, "*"); } catch {}
    });
  }

  function goToSettingsOrWallpaper(goToWallpaper) {
    if (wallpaperNavTimeout) {
      clearTimeout(wallpaperNavTimeout);
      wallpaperNavTimeout = null;
    }

    hardResetCC();
    syncGlassThemeEverywhere();

    const msg = {
      source: "CC_BRIDGE",
      type: "OPEN_APP",
      appId: "settings",
      tab: goToWallpaper ? "wallpaper" : undefined,
      themeStyle: "cc-glass-theme"
    };
    try { window.postMessage(msg, "*"); } catch {}
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*");
    } catch {}

    clickSettingsApp(document);
    try {
      if (window.parent && window.parent !== window && window.parent.document) {
        clickSettingsApp(window.parent.document);
      }
    } catch {}

    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        frame.contentWindow?.postMessage(msg, "*");
        if (frame.contentDocument) {
          applyGlassThemeToDoc(frame.contentDocument, "frame");
          clickSettingsApp(frame.contentDocument);
        }
      } catch {}
    });

    resetSettingsFrames(goToWallpaper);

    if (goToWallpaper) {
      wallpaperNavTimeout = setTimeout(() => {
        wallpaperNavTimeout = null;
        syncGlassThemeEverywhere();
        clickWallpaperInSettings(document);
        document.querySelectorAll("iframe").forEach((frame) => {
          try {
            if (frame.contentDocument) clickWallpaperInSettings(frame.contentDocument);
          } catch {}
        });
      }, 120);
    }
  }

  function exitToHomeMenu() {
    hardResetCC();
    const homeMsg = { source: "CC_BRIDGE", type: "GO_HOME" };
    try { window.postMessage(homeMsg, "*"); } catch {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(homeMsg, "*");
      }
    } catch {}
    if (window.glassOS && typeof window.glassOS.returnHome === "function") {
      window.glassOS.returnHome();
    }
  }

  function openRecentsFallback() {
    hardResetCC();
    if (window.glassOS && typeof window.glassOS.openRecents === "function") {
      window.glassOS.openRecents();
      return;
    }
    try { window.postMessage({ source: "CC_BRIDGE", type: "OPEN_RECENTS" }, "*"); } catch {}
  }

  function attachSheetSwipeCloser() {
    if (!sheetEl) return;

    sheetEl.addEventListener("pointerdown", (e) => {
      if (!isOpen || connExpanded || mediaExpanded) return;
      if (e.target.closest("button, .cc-slider, .cc-aa-pill, .cc-card")) return;
      sheetDragActive = true;
      sheetStartY = e.clientY;
      sheetCurrentY = e.clientY;
      sheetStartScrollTop = sheetEl.scrollTop;
    });

    sheetEl.addEventListener("pointermove", (e) => {
      if (!sheetDragActive || !isOpen) return;
      sheetCurrentY = e.clientY;
      const deltaY = sheetCurrentY - sheetStartY;

      if (sheetStartScrollTop <= 1 && deltaY < -8) {
        setOpen(true, deltaY);
      } else if (sheetStartScrollTop <= 1 && deltaY > 8) {
        setOpen(true, deltaY * 0.65);
      }
    });

    const finishSheetSwipe = () => {
      if (!sheetDragActive) return;
      const deltaY = sheetCurrentY - sheetStartY;
      sheetDragActive = false;
      if (sheetStartScrollTop <= 1 && deltaY < -45) {
        hardResetCC();
      } else if (sheetStartScrollTop <= 1 && deltaY > 65) {
        exitToHomeMenu();
      } else if (isOpen) {
        setOpen(true);
      }
    };

    sheetEl.addEventListener("pointerup", finishSheetSwipe);
    sheetEl.addEventListener("pointercancel", finishSheetSwipe);
  }

  function attachGestureBarCloser() {
    const barZone = document.getElementById("gestureBarZone");
    if (!barZone) return;

    barZone.addEventListener(
      "pointerdown",
      (e) => {
        if (!isOpen) {
          hardResetCC();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        barGestureActive = true;
        barStartY = e.clientY;
        barCurrentY = e.clientY;
        try { barZone.setPointerCapture(e.pointerId); } catch {}
      },
      true
    );

    barZone.addEventListener(
      "pointermove",
      (e) => {
        if (!barGestureActive || !isOpen) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        barCurrentY = e.clientY;
        const delta = barCurrentY - barStartY;
        if (Math.abs(delta) > 6) {
          setOpen(true, delta * 0.75);
        }
      },
      true
    );

    const finishBarGesture = (e) => {
      try { barZone.releasePointerCapture(e.pointerId); } catch {}
      if (!barGestureActive) {
        hardResetCC();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const delta = barCurrentY - barStartY;
      barGestureActive = false;
      if (delta > 32) {
        exitToHomeMenu();
      } else if (delta < -16 || Math.abs(delta) < 10) {
        hardResetCC();
      } else {
        setOpen(true);
      }
    };

    barZone.addEventListener("pointerup", finishBarGesture, true);
    barZone.addEventListener("pointercancel", finishBarGesture, true);
  }

  function attachLongPress(cardEl, onLongPress) {
    if (!cardEl) return;
    let holdTimer = null;
    let downY = 0;
    let suppressNextTap = false;

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      cardEl.classList.remove("cc-pressing");
    };

    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      suppressNextTap = false;
      downY = e.clientY;
      cardEl.classList.add("cc-pressing");
      clearHold();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        suppressNextTap = true;
        cardEl.classList.remove("cc-pressing");
        onLongPress();
      }, 300);
    });

    cardEl.addEventListener("pointermove", (e) => {
      if (!holdTimer) return;
      if (Math.abs(e.clientY - downY) > 10) {
        clearHold();
      }
    });

    cardEl.addEventListener("pointerup", clearHold);
    cardEl.addEventListener("pointercancel", clearHold);
    cardEl.addEventListener("pointerleave", clearHold);

    cardEl.addEventListener(
      "click",
      (e) => {
        if (suppressNextTap) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          suppressNextTap = false;
        }
      },
      true
    );
  }

  function buildDOM() {
    readSavedState();
    injectStyles();
    if (!window.__ccLiquidSyncTimer) {
      window.__ccLiquidSyncTimer = setInterval(syncGlassThemeToFrames, 1500);
    }

    document.querySelectorAll(".cc-hit-zone, .cc-backdrop, .cc-sheet").forEach((el) => el.remove());

    hitZoneEl = document.createElement("div");
    hitZoneEl.className = "cc-hit-zone";
    hitZoneEl.setAttribute("aria-label", "Centrum sterowania");

    backdropEl = document.createElement("div");
    backdropEl.className = "cc-backdrop";

    sheetEl = document.createElement("div");
    sheetEl.className = "cc-sheet";
    sheetEl.innerHTML = `
      <div class="cc-top-row">
        <button type="button" class="cc-top-btn" id="ccOpenSettings" title="Ustawienia">
          <svg class="cc-svg" style="width:18px;height:18px;" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        </button>
        <div class="cc-top-pill" id="ccSettingsPill">
          <span>⚙ Ustawienia</span>
        </div>
        <button type="button" class="cc-top-btn" id="ccCloseBtn" title="Wyjdź do menu">
          <svg class="cc-svg" style="width:17px;height:17px;" viewBox="0 0 24 24"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>
        </button>
      </div>

      <div class="cc-grid">
        <div class="cc-card" id="ccConnCard" title="Przytrzymaj, aby rozwinąć">
          <div class="cc-conn-grid">
            <button type="button" class="cc-big-conn" id="ccAirplane" title="Tryb samolotowy">
              <svg class="cc-svg" viewBox="0 0 24 24"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"></path></svg>
            </button>
            <button type="button" class="cc-big-conn" id="ccAirdrop" title="AirDrop">
              <svg class="cc-svg" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-7.07 17.07"></path><path d="M12 6a6 6 0 0 0-4.24 10.24"></path><path d="M12 10a2 2 0 0 0-1.41 3.41"></path><path d="M19.07 19.07A10 10 0 0 0 12 2"></path><path d="M16.24 16.24A6 6 0 0 0 12 6"></path><circle cx="12" cy="12" r="1"></circle></svg>
            </button>
            <button type="button" class="cc-big-conn" id="ccWifi" title="Wi-Fi">
              <svg class="cc-svg" viewBox="0 0 24 24"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>
            </button>
            <div class="cc-sub-cluster">
              <button type="button" class="cc-sub-conn" id="ccCellular" title="Dane komórkowe">📶</button>
              <button type="button" class="cc-sub-conn" id="ccBluetooth" title="Bluetooth">ᛒ</button>
              <button type="button" class="cc-sub-conn" id="ccHotspot" title="Hotspot">⛓</button>
              <button type="button" class="cc-sub-conn" id="ccWallpaperQuick" title="Tapety">✎</button>
            </div>
          </div>
        </div>

        <div class="cc-card" id="ccMediaCard" title="Przytrzymaj, aby rozwinąć">
          <div class="cc-media-wrap">
            <div class="cc-media-top">
              <div class="cc-album-art">♫</div>
              <div class="cc-airplay-badge">◎</div>
            </div>
            <div class="cc-media-label" id="ccMediaTitle">Nie odtwarza</div>
            <div class="cc-media-btns">
              <button type="button" id="ccPrev" aria-label="Poprzedni">⏮</button>
              <button type="button" id="ccPlayToggle" aria-label="Odtwórz">▶</button>
              <button type="button" id="ccNext" aria-label="Następny">⏭</button>
            </div>
          </div>
        </div>

        <button type="button" class="cc-round" id="ccOrient" title="Blokada obrotu">
          <svg class="cc-svg" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path></svg>
        </button>

        <button type="button" class="cc-round" id="ccRecentsBtn" title="Ostatnie okna">
          <svg class="cc-svg" viewBox="0 0 24 24"><rect x="3" y="4" width="13" height="10" rx="2"></rect><rect x="8" y="10" width="13" height="10" rx="2"></rect></svg>
        </button>

        <div class="cc-slider" id="ccBrightTrack" title="Jasność">
          <div class="cc-slider-fill" id="ccBrightFill"></div>
          <div class="cc-slider-glyph">
            <svg class="cc-svg" style="color:#ff9f0a;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></svg>
          </div>
        </div>

        <div class="cc-slider" id="ccVolTrack" title="Głośność">
          <div class="cc-slider-fill" id="ccVolFill"></div>
          <div class="cc-slider-glyph">
            <svg class="cc-svg" style="color:#0a84ff;" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
          </div>
        </div>

        <button type="button" class="cc-focus-pill" id="ccFocus">
          <span class="cc-focus-icon">
            <svg class="cc-svg" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>
          </span>
          <span class="cc-focus-text">Skupie-<br>nie</span>
        </button>

        <button type="button" class="cc-round" id="ccFlash" title="Latarka">
          <svg class="cc-svg" viewBox="0 0 24 24"><path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12z"></path><line x1="6" y1="6" x2="18" y2="6"></line></svg>
        </button>

        <button type="button" class="cc-round" id="ccLowPower" title="Bateria">
          <svg class="cc-svg" viewBox="0 0 24 24"><rect x="2" y="7" width="16" height="10" rx="2"></rect><line x1="22" y1="11" x2="22" y2="13"></line><line x1="6" y1="11" x2="6" y2="13"></line></svg>
        </button>

        <button type="button" class="cc-round" id="ccNotesRound" title="Tapety">
          <svg class="cc-svg" viewBox="0 0 24 24"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
        </button>

        <button type="button" class="cc-aa-pill" id="ccTextScale" title="Rozmiar tekstu">
          <div class="cc-aa-fill" id="ccTextScaleFill"></div>
          <div class="cc-aa-content">
            <span class="cc-aa-letters">AA</span>
            <span class="cc-aa-pct" id="ccTextScaleVal">100%</span>
          </div>
        </button>

        <button type="button" class="cc-round" id="ccOrientAlt" title="Obrót">
          <svg class="cc-svg" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M8 12h8"></path></svg>
        </button>

        <button type="button" class="cc-round" id="ccFocusRound" title="Skupienie">
          <svg class="cc-svg" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>
        </button>

        <button type="button" class="cc-round" id="ccGlassMode" title="Szkło: Subtelne" style="flex-direction:column;gap:3px;">
          <svg class="cc-svg" style="width:22px;height:22px;" viewBox="0 0 24 24"><path d="M12 3 3 9l9 12 9-12z"></path><path d="M3 9h18"></path></svg>
          <span id="ccGlassModeLabel" style="font-size:10px;font-weight:700;letter-spacing:0.2px;">Subtelne</span>
        </button>

        <button type="button" class="cc-round" id="ccSettingsRound" title="Ustawienia">
          <svg class="cc-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
        </button>
      </div>

      <div class="cc-exp-overlay" id="ccConnOverlay">
        <div class="cc-conn-sheet">
          <button type="button" class="cc-conn-wide-pill" id="ccExpAirplaneBtn">
            <span class="cc-conn-badge">✈</span>
            <span>
              <div class="cc-conn-title">Tryb samolotowy</div>
              <div class="cc-conn-sub" id="ccExpAirplaneStatus">Wył.</div>
            </span>
          </button>

          <div class="cc-conn-two-col">
            <button type="button" class="cc-conn-sq-tile" id="ccExpWifiBtn">
              <span class="cc-conn-badge">📶</span>
              <span>
                <div class="cc-conn-title">Wi-Fi</div>
                <div class="cc-conn-sub" id="ccExpWifiStatus">Połączono</div>
              </span>
            </button>

            <button type="button" class="cc-conn-sq-tile" id="ccExpAirdropBtn">
              <span class="cc-conn-badge">◎</span>
              <span>
                <div class="cc-conn-title">AirDrop</div>
                <div class="cc-conn-sub" id="ccExpAirdropStatus">Tylko kontakty</div>
              </span>
            </button>

            <button type="button" class="cc-conn-sq-tile" id="ccExpCellularBtn">
              <span class="cc-conn-badge">▤</span>
              <span>
                <div class="cc-conn-title">Dane komórkowe</div>
                <div class="cc-conn-sub" id="ccExpCellularStatus">5G · Aktywne</div>
              </span>
            </button>

            <button type="button" class="cc-conn-sq-tile" id="ccExpBluetoothBtn">
              <span class="cc-conn-badge">ᛒ</span>
              <span>
                <div class="cc-conn-title">Bluetooth</div>
                <div class="cc-conn-sub" id="ccExpBluetoothStatus">Włączony</div>
              </span>
            </button>
          </div>

          <button type="button" class="cc-conn-wide-pill" id="ccExpHotspotBtn">
            <span class="cc-conn-badge">⛓</span>
            <span>
              <div class="cc-conn-title">Hotspot osobisty</div>
              <div class="cc-conn-sub" id="ccExpHotspotStatus">Wył.</div>
            </span>
          </button>

          <button type="button" class="cc-conn-wide-pill" id="ccExpVpnBtn">
            <span class="cc-conn-badge">🛡</span>
            <span>
              <div class="cc-conn-title">VPN</div>
              <div class="cc-conn-sub" id="ccExpVpnStatus">Wył.</div>
            </span>
          </button>
        </div>
      </div>

      <div class="cc-exp-overlay" id="ccMediaOverlay">
        <div class="cc-media-modal">
          <div class="cc-modal-cover">♫</div>
          <div class="cc-modal-meta-row">
            <div style="min-width:0;">
              <div class="cc-modal-title" id="ccModalTitle">Nie odtwarza</div>
              <div class="cc-modal-artist" id="ccModalArtist">Wstrzymano</div>
            </div>
            <button type="button" class="cc-modal-device-btn" id="ccModalDevicesBtn" title="Urządzenia">👥</button>
          </div>

          <div class="cc-progress-wrap">
            <div class="cc-progress-bar" id="ccModalProgressBar">
              <div class="cc-progress-fill" id="ccModalProgressFill"></div>
            </div>
            <div class="cc-progress-times">
              <span id="ccModalElapsed">0:06</span>
              <span id="ccModalRemaining">-3:03</span>
            </div>
          </div>

          <div class="cc-modal-transport">
            <button type="button" id="ccModalPrev" aria-label="Poprzedni">⏮</button>
            <button type="button" id="ccModalPlay" aria-label="Odtwórz">▶</button>
            <button type="button" id="ccModalNext" aria-label="Następny">⏭</button>
          </div>

          <div class="cc-modal-vol-track" id="ccModalVolTrack" title="Głośność">
            <div class="cc-modal-vol-fill" id="ccModalVolFill"></div>
            <div class="cc-modal-vol-icons">
              <span>🔈</span>
              <span>🔊</span>
            </div>
          </div>

          <button type="button" class="cc-modal-output-pill" id="ccModalOutputBtn">◎ Wyjście audio</button>
        </div>
      </div>
    `;

    const shell = document.querySelector(".device-shell") || document.body;
    shell.appendChild(hitZoneEl);
    shell.appendChild(backdropEl);
    shell.appendChild(sheetEl);

    attachSheetSwipeCloser();
    attachGestureBarCloser();

    hitZoneEl.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      hardResetCC();
      gestureActive = true;
      startY = e.clientY;
      currentY = e.clientY;
      try { hitZoneEl.setPointerCapture(e.pointerId); } catch {}
      setOpen(true, -getSheetHeight());
    });

    hitZoneEl.addEventListener("pointermove", (e) => {
      if (!gestureActive) return;
      currentY = e.clientY;
      const h = getSheetHeight();
      const delta = Math.max(0, currentY - startY);
      setOpen(true, -h + Math.min(h, delta * 1.15));
    });

    const finishPullDown = (e) => {
      try { hitZoneEl.releasePointerCapture(e.pointerId); } catch {}
      if (!gestureActive) {
        hardResetCC();
        return;
      }
      const delta = Math.max(0, currentY - startY);
      gestureActive = false;
      setOpen(delta > 24);
    };

    hitZoneEl.addEventListener("pointerup", finishPullDown);
    hitZoneEl.addEventListener("pointercancel", finishPullDown);

    backdropEl.addEventListener("click", () => hardResetCC());
    sheetEl.querySelector("#ccCloseBtn")?.addEventListener("click", () => exitToHomeMenu());

    attachLongPress(sheetEl.querySelector("#ccConnCard"), () => setConnExpanded(true));
    attachLongPress(sheetEl.querySelector("#ccMediaCard"), () => setMediaExpanded(true));

    const connOverlay = sheetEl.querySelector("#ccConnOverlay");
    connOverlay?.addEventListener("click", (e) => {
      if (e.target === connOverlay) setConnExpanded(false);
    });

    const mediaOverlay = sheetEl.querySelector("#ccMediaOverlay");
    mediaOverlay?.addEventListener("click", (e) => {
      if (e.target === mediaOverlay) setMediaExpanded(false);
    });

    const toggleAirplane = () => {
      state.airplane = !state.airplane;
      if (state.airplane) {
        state.wifi = false;
        state.cellular = false;
        state.hotspot = false;
        state.vpn = false;
      }
      syncUI();
      writeSavedState(true);
    };

    const toggleWifi = () => {
      state.wifi = !state.wifi;
      if (state.wifi) state.airplane = false;
      syncUI();
      writeSavedState(true);
    };

    const toggleCellular = () => {
      state.cellular = !state.cellular;
      if (state.cellular) state.airplane = false;
      syncUI();
      writeSavedState(true);
    };

    const toggleBluetooth = () => {
      state.bluetooth = !state.bluetooth;
      syncUI();
      writeSavedState(true);
    };

    const toggleHotspot = () => {
      state.hotspot = !state.hotspot;
      if (state.hotspot) state.airplane = false;
      syncUI();
      writeSavedState(true);
    };

    const toggleVpn = () => {
      state.vpn = !state.vpn;
      if (state.vpn) state.airplane = false;
      syncUI();
      writeSavedState(true);
    };

    sheetEl.querySelector("#ccAirplane")?.addEventListener("click", toggleAirplane);
    sheetEl.querySelector("#ccExpAirplaneBtn")?.addEventListener("click", toggleAirplane);

    sheetEl.querySelector("#ccAirdrop")?.addEventListener("click", () => {
      state.airdrop = !state.airdrop;
      syncUI();
      writeSavedState(true);
    });
    sheetEl.querySelector("#ccExpAirdropBtn")?.addEventListener("click", () => {
      state.airdrop = !state.airdrop;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccWifi")?.addEventListener("click", toggleWifi);
    sheetEl.querySelector("#ccExpWifiBtn")?.addEventListener("click", toggleWifi);

    sheetEl.querySelector("#ccCellular")?.addEventListener("click", toggleCellular);
    sheetEl.querySelector("#ccExpCellularBtn")?.addEventListener("click", toggleCellular);

    sheetEl.querySelector("#ccBluetooth")?.addEventListener("click", toggleBluetooth);
    sheetEl.querySelector("#ccExpBluetoothBtn")?.addEventListener("click", toggleBluetooth);

    sheetEl.querySelector("#ccHotspot")?.addEventListener("click", toggleHotspot);
    sheetEl.querySelector("#ccExpHotspotBtn")?.addEventListener("click", toggleHotspot);

    sheetEl.querySelector("#ccExpVpnBtn")?.addEventListener("click", toggleVpn);

    sheetEl.querySelector("#ccWallpaperQuick")?.addEventListener("click", () => goToSettingsOrWallpaper(true));
    sheetEl.querySelector("#ccNotesRound")?.addEventListener("click", () => goToSettingsOrWallpaper(true));
    sheetEl.querySelector("#ccGlassMode")?.addEventListener("click", () => cycleLiquidGlassMode());
    lgUpdateModeButton();

    const toggleFocus = () => {
      state.focusMode = !state.focusMode;
      syncUI();
      writeSavedState(true);
    };
    sheetEl.querySelector("#ccFocus")?.addEventListener("click", toggleFocus);
    sheetEl.querySelector("#ccFocusRound")?.addEventListener("click", toggleFocus);

    const toggleOrient = () => {
      state.orientationLock = !state.orientationLock;
      syncUI();
      writeSavedState(true);
    };
    sheetEl.querySelector("#ccOrient")?.addEventListener("click", toggleOrient);
    sheetEl.querySelector("#ccOrientAlt")?.addEventListener("click", toggleOrient);

    sheetEl.querySelector("#ccFlash")?.addEventListener("click", () => {
      state.flashlight = !state.flashlight;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccLowPower")?.addEventListener("click", () => {
      state.lowPower = !state.lowPower;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccTextScale")?.addEventListener("click", () => {
      state.textScale = state.textScale >= 120 ? 100 : (Number(state.textScale) || 100) + 10;
      syncUI();
      writeSavedState(true);
    });

    const togglePlay = () => {
      playingMedia = !playingMedia;
      syncMediaTimer();
      syncMediaUI();
    };

    const stepTrack = (deltaSec) => {
      mediaElapsedSec = Math.max(0, Math.min(mediaDurationSec, mediaElapsedSec + deltaSec));
      syncMediaUI();
    };

    sheetEl.querySelector("#ccPlayToggle")?.addEventListener("click", togglePlay);
    sheetEl.querySelector("#ccModalPlay")?.addEventListener("click", togglePlay);
    sheetEl.querySelector("#ccPrev")?.addEventListener("click", () => stepTrack(-15));
    sheetEl.querySelector("#ccModalPrev")?.addEventListener("click", () => stepTrack(-15));
    sheetEl.querySelector("#ccNext")?.addEventListener("click", () => stepTrack(15));
    sheetEl.querySelector("#ccModalNext")?.addEventListener("click", () => stepTrack(15));

    sheetEl.querySelector("#ccModalProgressBar")?.addEventListener("click", (e) => {
      const bar = e.currentTarget;
      const rect = bar.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      mediaElapsedSec = Math.round(ratio * mediaDurationSec);
      syncMediaUI();
    });

    sheetEl.querySelector("#ccModalDevicesBtn")?.addEventListener("click", () => {
      state.bluetooth = !state.bluetooth;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccModalOutputBtn")?.addEventListener("click", () => {
      state.bluetooth = !state.bluetooth;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccOpenSettings")?.addEventListener("click", () => goToSettingsOrWallpaper(false));
    sheetEl.querySelector("#ccSettingsPill")?.addEventListener("click", () => goToSettingsOrWallpaper(false));
    sheetEl.querySelector("#ccSettingsRound")?.addEventListener("click", () => goToSettingsOrWallpaper(false));

    sheetEl.querySelector("#ccRecentsBtn")?.addEventListener("click", openRecentsFallback);

    bindVerticalSlider("#ccBrightTrack", "brightness", 25, 100);
    bindVerticalSlider("#ccVolTrack", "volume", 0, 100);
    bindHorizontalVolumeSlider("#ccModalVolTrack");

    if (window.LiquidThemeBridge && typeof window.LiquidThemeBridge.subscribe === "function") {
      window.LiquidThemeBridge.subscribe((nextSettings) => {
        state = { ...state, ...nextSettings };
        syncUI();
      });
    }

    syncUI();
    hardResetCC();
  }

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.source === "GLASS_OS" && (msg.type === "INIT_STATE" || msg.type === "SETTINGS_UPDATED") && msg.payload?.settings) {
      state = { ...state, ...msg.payload.settings };
      syncUI();
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === SETTINGS_KEY && e.newValue) {
      try {
        state = { ...state, ...JSON.parse(e.newValue) };
        syncUI();
      } catch {}
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildDOM);
  } else {
    buildDOM();
  }
})();
