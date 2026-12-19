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

  let backdropEl = null;
  let sheetEl = null;
  let hitZoneEl = null;
  let flashlightOverlay = null;
  let initialized = false;

  function formatTime(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function ensureSvgDisplacementFilter(doc) {
    if (!doc || !doc.body) return;
    if (doc.getElementById("cc-liquid-svg-defs")) return;

    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "cc-liquid-svg-defs";
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;";
    svg.innerHTML = `
      <defs>
        <filter id="cc-liquid-refract" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="2" seed="7" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="3.5" result="softNoise" />
          <feDisplacementMap in="SourceGraphic" in2="softNoise" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    `;
    doc.body.appendChild(svg);
  }

  function getSharedGlassCss() {
    const blur = Math.max(4, Math.min(60, Number(state.glassBlur) || 28));
    const sat = Math.max(80, Math.min(240, Number(state.barGlassSaturate) || 135));
    const spec = Math.max(0, Math.min(100, Number(state.barGlassSpecular) || 32)) / 100;
    const opacity = Math.max(15, Math.min(95, Number(state.barGlassOpacity) || 52)) / 100;

    return `
      :root {
        --cc-glass-blur: ${blur}px;
        --cc-glass-saturate: ${sat}%;
        --cc-glass-spec: ${spec.toFixed(2)};
        --cc-glass-bg: linear-gradient(
          165deg,
          rgba(255, 255, 255, ${(0.18 * (0.6 + opacity)).toFixed(3)}) 0%,
          rgba(175, 185, 205, ${(0.22 * opacity + 0.08).toFixed(3)}) 52%,
          rgba(110, 118, 134, ${(0.30 * opacity + 0.10).toFixed(3)}) 100%
        );
        --cc-glass-surface: linear-gradient(
          165deg,
          rgba(255, 255, 255, ${(0.24 * (0.6 + opacity)).toFixed(3)}) 0%,
          rgba(175, 185, 205, ${(0.26 * opacity + 0.10).toFixed(3)}) 55%,
          rgba(118, 126, 142, ${(0.34 * opacity + 0.12).toFixed(3)}) 100%
        );
        --cc-glass-border: 1px solid rgba(255, 255, 255, 0.28);
        --cc-glass-shadow:
          inset 0 1px 0.75px rgba(255, 255, 255, 0.56),
          inset 0 -1px 1px rgba(255, 255, 255, 0.16),
          inset 0 0 18px rgba(255, 255, 255, ${(0.12 * spec).toFixed(3)}),
          0 14px 32px rgba(0, 0, 0, 0.28);
        --cc-glass-text: #ffffff;
        --cc-glass-muted: rgba(255, 255, 255, 0.76);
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
    ensureSvgDisplacementFilter(doc);

    const styleId = `cc-injected-styles-${idSuffix}`;
    let style = doc.getElementById(styleId);
    if (!style) {
      style = doc.createElement("style");
      style.id = styleId;
      doc.head.appendChild(style);
    }

    if (idSuffix !== "main") {
      style.textContent = getSharedGlassCss();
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
        background:
          radial-gradient(circle at 20% 15%, rgba(10, 132, 255, 0.16), transparent 55%),
          radial-gradient(circle at 85% 80%, rgba(255, 159, 10, 0.12), transparent 55%),
          rgba(16, 19, 26, 0.58);
        backdrop-filter: blur(calc(var(--cc-glass-blur) * 1.15)) saturate(145%) brightness(0.76);
        -webkit-backdrop-filter: blur(calc(var(--cc-glass-blur) * 1.15)) saturate(145%) brightness(0.76);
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
      .cc-aa-pill,
      .cc-conn-wide-pill,
      .cc-conn-sq-tile,
      .cc-media-modal {
        position: relative;
        --mx: 50%;
        --my: 20%;
        border: var(--cc-glass-border);
        background:
          radial-gradient(
            240px circle at var(--mx) var(--my),
            rgba(255, 255, 255, calc(0.32 * var(--cc-glass-spec))),
            transparent 62%
          ),
          var(--cc-glass-bg);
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
        background: rgba(20, 23, 30, 0.68);
        backdrop-filter: blur(calc(var(--cc-glass-blur) * 1.2)) saturate(140%) brightness(0.78);
        -webkit-backdrop-filter: blur(calc(var(--cc-glass-blur) * 1.2)) saturate(140%) brightness(0.78);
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

      .cc-conn-sq-tile.blue-on .cc-conn-badge { background: #0a84ff; }
      .cc-conn-sq-tile.green-on .cc-conn-badge { background: #30d158; }
      .cc-conn-wide-pill.orange-on .cc-conn-badge { background: #ff9f0a; }
      .cc-conn-wide-pill.green-on .cc-conn-badge { background: #30d158; }

      .cc-conn-title { font-size: 15px; font-weight: 700; line-height: 1.2; color: #ffffff; }
      .cc-conn-sub { font-size: 13px; color: rgba(255, 255, 255, 0.78); line-height: 1.25; margin-top: 3px; }

      .cc-media-modal {
        width: 100%;
        max-width: 332px;
        border-radius: 40px;
        padding: 20px;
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

      .cc-modal-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .cc-modal-title { font-size: 18px; font-weight: 700; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .cc-modal-artist { font-size: 14px; color: rgba(255, 255, 255, 0.72); margin-top: 2px; }

      .cc-modal-device-btn {
        width: 40px; height: 40px; border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff; font-size: 16px; cursor: pointer; flex-shrink: 0;
      }

      .cc-progress-wrap { width: 100%; }
      .cc-progress-bar { width: 100%; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.24); overflow: hidden; cursor: pointer; }
      .cc-progress-fill { height: 100%; width: 5%; border-radius: 999px; background: #ffffff; }
      .cc-progress-times { display: flex; justify-content: space-between; font-size: 11.5px; color: rgba(255, 255, 255, 0.72); margin-top: 6px; font-variant-numeric: tabular-nums; }

      .cc-modal-transport { display: flex; align-items: center; justify-content: space-around; padding: 2px 10px; }
      .cc-modal-transport button { border: 0; background: transparent; color: #ffffff; font-size: 28px; cursor: pointer; padding: 4px 10px; }

      .cc-modal-vol-track {
        position: relative; width: 100%; height: 24px; border-radius: 999px;
        background: rgba(255, 255, 255, 0.22); overflow: hidden; touch-action: none; cursor: ew-resize; display: flex; align-items: center;
      }
      .cc-modal-vol-fill { height: 100%; width: 70%; background: rgba(255, 255, 255, 0.95); pointer-events: none; }
      .cc-modal-vol-icons {
        position: absolute; inset: 0; padding: 0 10px; display: flex; align-items: center; justify-content: space-between;
        font-size: 11px; color: #20232a; pointer-events: none; font-weight: 700;
      }

      .cc-modal-output-pill {
        align-self: center; padding: 8px 16px; border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.16);
        color: #ffffff; font-size: 13px; font-weight: 600; cursor: pointer;
      }

      .cc-conn-grid { width: 100%; height: 100%; padding: 12px; display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr); gap: 8px; place-items: center; }
      .cc-big-conn { width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.16); color: #ffffff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .cc-sub-cluster { width: 56px; height: 56px; display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr); gap: 4px; place-items: center; }
      .cc-sub-conn { width: 25px; height: 25px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.16); color: #ffffff; font-size: 10.5px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }

      .cc-big-conn.blue-on { background: #0a84ff; }
      .cc-big-conn.orange-on { background: #ff9f0a; }
      .cc-big-conn.green-on, .cc-sub-conn.green-on { background: #30d158; color: #ffffff; }
      .cc-sub-conn.white-on { background: #ffffff; color: #0a84ff; }

      .cc-media-wrap { width: 100%; height: 100%; padding: 13px; display: flex; flex-direction: column; justify-content: space-between; }
      .cc-media-top { display: flex; align-items: flex-start; justify-content: space-between; }
      .cc-album-art { width: 42px; height: 42px; border-radius: 11px; background: rgba(255, 255, 255, 0.16); display: flex; align-items: center; justify-content: center; }
      .cc-airplay-badge { width: 28px; height: 28px; border-radius: 50%; background: rgba(255, 255, 255, 0.16); display: flex; align-items: center; justify-content: center; }
      .cc-media-label { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .cc-media-btns { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
      .cc-media-btns button { border: 0; background: transparent; color: #ffffff; font-size: 18px; cursor: pointer; }

      .cc-round { width: 68px; height: 68px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .cc-round.active-white { background: rgba(255, 255, 255, 0.94); color: #1c1f26; }
      .cc-round.active-yellow { background: rgba(255, 255, 255, 0.94); color: #ff9f0a; }

      .cc-focus-pill { grid-column: span 2; width: 100%; height: 68px; border-radius: 999px; padding: 0 12px; display: flex; align-items: center; gap: 10px; cursor: pointer; }
      .cc-focus-pill.active-white { background: rgba(255, 255, 255, 0.94); color: #1c1f26; }
      .cc-focus-icon { width: 44px; height: 44px; border-radius: 50%; background: rgba(255, 255, 255, 0.16); display: inline-flex; align-items: center; justify-content: center; }
      .cc-focus-text { font-size: 13px; font-weight: 600; line-height: 1.15; text-align: left; }

      .cc-slider, .cc-aa-pill { position: relative; grid-row: span 2; width: 68px; height: 150px; border-radius: 999px; overflow: hidden; cursor: pointer; }
      .cc-slider { touch-action: none; cursor: ns-resize; }
      .cc-aa-pill { grid-column: 4; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 18px; }

      .cc-slider-fill, .cc-aa-fill { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(255, 255, 255, 0.95); pointer-events: none; }
      .cc-slider-fill { height: 75%; }
      .cc-aa-fill { height: 36%; }

      .cc-slider-glyph { position: absolute; left: 0; right: 0; bottom: 18px; z-index: 2; display: flex; justify-content: center; pointer-events: none; color: #1c1f26; }
      .cc-aa-content { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 3px; pointer-events: none; }
      .cc-aa-letters { font-size: 21px; font-weight: 800; color: #0a84ff; }
      .cc-aa-pct { font-size: 11px; font-weight: 700; color: #1c1f26; }

      .cc-svg { width: 24px; height: 24px; stroke: currentColor; stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; }

      .cc-liquid-refract-active .cc-card,
      .cc-liquid-refract-active .cc-round,
      .cc-liquid-refract-active .cc-focus-pill {
        filter: url(#cc-liquid-refract);
      }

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
        filter: none !important;
      }
    `;
  }

  function applyGlassThemeToDoc(doc, suffix) {
    if (!doc) return;
    injectStylesIntoDocument(doc, suffix);
    doc.documentElement?.classList.add("cc-glass-theme");
    doc.body?.classList.add("cc-glass-theme");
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
    sheetEl.querySelector("#ccFocus")?.classList.toggle("active-white", Boolean(state.focusMode));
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
    startY = 0;
    currentY = 0;
    sheetStartY = 0;
    sheetCurrentY = 0;
    sheetStartScrollTop = 0;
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

  function bindVerticalSlider(trackSelector, keyName, min = 0, max = 100) {
    const track = sheetEl?.querySelector(trackSelector);
    if (!track) return;

    const applyClientY = (clientY) => {
      const rect = track.getBoundingClientRect();
      const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
      const clamped = Math.max(0, Math.min(1, ratio));
      state[keyName] = Math.round(min + clamped * (max - min));
      syncUI();
      writeSavedState(true);
    };

    track.addEventListener("pointerdown", (e) => {
      track.setPointerCapture(e.pointerId);
      applyClientY(e.clientY);
    });

    track.addEventListener("pointermove", (e) => {
      if (!track.hasPointerCapture(e.pointerId)) return;
      applyClientY(e.clientY);
    });
  }

  function bindSpecularHighlight(root) {
    root.addEventListener(
      "pointermove",
      (e) => {
        const target = e.target.closest(
          ".cc-top-btn, .cc-top-pill, .cc-card, .cc-round, .cc-focus-pill, .cc-slider, .cc-aa-pill, .cc-conn-wide-pill, .cc-conn-sq-tile, .cc-media-modal"
        );
        if (!target) return;
        const r = target.getBoundingClientRect();
        const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
        const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
        target.style.setProperty("--mx", `${x.toFixed(1)}%`);
        target.style.setProperty("--my", `${y.toFixed(1)}%`);
      },
      { passive: true }
    );
  }

  function buildControlCenterDOM() {
    const host = document.querySelector(".device-shell") || document.body;
    if (!host) return;

    hitZoneEl = document.createElement("div");
    hitZoneEl.className = "cc-hit-zone";

    backdropEl = document.createElement("div");
    backdropEl.className = "cc-backdrop";

    sheetEl = document.createElement("div");
    sheetEl.className = "cc-sheet";
    sheetEl.innerHTML = `
      <div class="cc-top-row">
        <button id="ccAddBtn" class="cc-top-btn" type="button" title="Opcje szkła">+</button>
        <button id="ccCloseBtn" class="cc-top-pill" type="button">Gotowe</button>
      </div>

      <div class="cc-grid">
        <div id="ccConnCard" class="cc-card">
          <div class="cc-conn-grid">
            <button id="ccAirplane" class="cc-big-conn" type="button" title="Samolot">✈</button>
            <button id="ccAirdrop" class="cc-big-conn" type="button" title="AirDrop">◎</button>
            <button id="ccWifi" class="cc-big-conn" type="button" title="Wi-Fi">⌁</button>
            <div class="cc-sub-cluster">
              <button id="ccCellular" class="cc-sub-conn" type="button" title="5G">5G</button>
              <button id="ccBluetooth" class="cc-sub-conn" type="button" title="BT">B</button>
              <button id="ccHotspot" class="cc-sub-conn" type="button" title="Hotspot">⌖</button>
              <button id="ccExpConnBtn" class="cc-sub-conn" type="button" title="Więcej">⋯</button>
            </div>
          </div>
        </div>

        <div id="ccMediaCard" class="cc-card">
          <div class="cc-media-wrap">
            <div class="cc-media-top">
              <div class="cc-album-art">♪</div>
              <button id="ccExpMediaBtn" class="cc-airplay-badge" type="button" title="Powiększ">⤢</button>
            </div>
            <div id="ccMediaTitle" class="cc-media-label">Nie odtwarza</div>
            <div class="cc-media-btns">
              <button id="ccPrevTrack" type="button">⏮</button>
              <button id="ccPlayToggle" type="button">▶</button>
              <button id="ccNextTrack" type="button">⏭</button>
            </div>
          </div>
        </div>

        <button id="ccOrient" class="cc-round" type="button" title="Blokada obrotu">⟳</button>
        <button id="ccFocus" class="cc-focus-pill" type="button">
          <span class="cc-focus-icon">☾</span>
          <span class="cc-focus-text">Nie<br>przeszkadzać</span>
        </button>

        <div id="ccBrightTrack" class="cc-slider" title="Jasność">
          <div id="ccBrightFill" class="cc-slider-fill"></div>
          <span class="cc-slider-glyph">☀</span>
        </div>

        <div id="ccVolTrack" class="cc-slider" title="Głośność">
          <div id="ccVolFill" class="cc-slider-fill"></div>
          <span class="cc-slider-glyph">🔊</span>
        </div>

        <button id="ccFlash" class="cc-round" type="button" title="Latarka">⚡</button>
        <button id="ccLowPower" class="cc-round" type="button" title="Oszczędzanie">🔋</button>

        <div id="ccTextScaleTrack" class="cc-aa-pill" title="Skala tekstu">
          <div id="ccTextScaleFill" class="cc-aa-fill"></div>
          <div class="cc-aa-content">
            <span class="cc-aa-letters">AA</span>
            <span id="ccTextScaleVal" class="cc-aa-pct">100%</span>
          </div>
        </div>
      </div>

      <div id="ccConnOverlay" class="cc-exp-overlay">
        <div class="cc-conn-sheet">
          <button id="ccExpAirplaneBtn" class="cc-conn-wide-pill" type="button">
            <span class="cc-conn-badge">✈</span>
            <span><div class="cc-conn-title">Tryb samolotowy</div><div id="ccExpAirplaneStatus" class="cc-conn-sub">Wył.</div></span>
          </button>
          <div class="cc-conn-two-col">
            <button id="ccExpWifiBtn" class="cc-conn-sq-tile" type="button">
              <span class="cc-conn-badge">⌁</span>
              <span><div class="cc-conn-title">Wi-Fi</div><div id="ccExpWifiStatus" class="cc-conn-sub">Połączono</div></span>
            </button>
            <button id="ccExpBluetoothBtn" class="cc-conn-sq-tile" type="button">
              <span class="cc-conn-badge">B</span>
              <span><div class="cc-conn-title">Bluetooth</div><div id="ccExpBluetoothStatus" class="cc-conn-sub">Włączony</div></span>
            </button>
          </div>
          <div class="cc-conn-two-col">
            <button id="ccExpAirdropBtn" class="cc-conn-sq-tile" type="button">
              <span class="cc-conn-badge">◎</span>
              <span><div class="cc-conn-title">AirDrop</div><div id="ccExpAirdropStatus" class="cc-conn-sub">Tylko kontakty</div></span>
            </button>
            <button id="ccExpCellularBtn" class="cc-conn-sq-tile" type="button">
              <span class="cc-conn-badge">5G</span>
              <span><div class="cc-conn-title">Dane kom.</div><div id="ccExpCellularStatus" class="cc-conn-sub">5G · Aktywne</div></span>
            </button>
          </div>
          <button id="ccExpHotspotBtn" class="cc-conn-wide-pill" type="button">
            <span class="cc-conn-badge">⌖</span>
            <span><div class="cc-conn-title">Hotspot osobisty</div><div id="ccExpHotspotStatus" class="cc-conn-sub">Wył.</div></span>
          </button>
          <button id="ccExpVpnBtn" class="cc-conn-wide-pill" type="button">
            <span class="cc-conn-badge">🛡</span>
            <span><div class="cc-conn-title">VPN</div><div id="ccExpVpnStatus" class="cc-conn-sub">Wył.</div></span>
          </button>
        </div>
      </div>

      <div id="ccMediaOverlay" class="cc-exp-overlay">
        <div class="cc-media-modal">
          <div class="cc-modal-cover">♪</div>
          <div class="cc-modal-meta-row">
            <div>
              <div id="ccModalTitle" class="cc-modal-title">Nie odtwarza</div>
              <div id="ccModalArtist" class="cc-modal-artist">Wstrzymano</div>
            </div>
            <button id="ccModalClose" class="cc-modal-device-btn" type="button">✕</button>
          </div>
          <div class="cc-progress-wrap">
            <div id="ccModalProgressBar" class="cc-progress-bar">
              <div id="ccModalProgressFill" class="cc-progress-fill"></div>
            </div>
            <div class="cc-progress-times">
              <span id="ccModalElapsed">0:06</span>
              <span id="ccModalRemaining">-3:03</span>
            </div>
          </div>
          <div class="cc-modal-transport">
            <button id="ccModalPrev" type="button">⏮</button>
            <button id="ccModalPlay" type="button">▶</button>
            <button id="ccModalNext" type="button">⏭</button>
          </div>
          <div id="ccModalVolTrack" class="cc-modal-vol-track">
            <div id="ccModalVolFill" class="cc-modal-vol-fill"></div>
            <div class="cc-modal-vol-icons"><span>🔈</span><span>🔊</span></div>
          </div>
          <button id="ccModalOutput" class="cc-modal-output-pill" type="button">Głośnik urządzenia</button>
        </div>
      </div>
    `;

    host.appendChild(hitZoneEl);
    host.appendChild(backdropEl);
    host.appendChild(sheetEl);

    bindSpecularHighlight(sheetEl);
    bindEvents();
  }

  function toggleKey(key, extra = {}) {
    state[key] = !state[key];
    Object.assign(state, extra);
    syncUI();
    writeSavedState(true);
  }

  function bindEvents() {
    hitZoneEl.addEventListener("pointerdown", (e) => {
      gestureActive = true;
      startY = e.clientY;
      currentY = e.clientY;
      hitZoneEl.setPointerCapture(e.pointerId);
    });

    hitZoneEl.addEventListener("pointermove", (e) => {
      if (!gestureActive) return;
      currentY = e.clientY;
      const delta = Math.max(0, currentY - startY);
      const h = getSheetHeight();
      setOpen(true, -h + Math.min(h, delta));
    });

    const finishOpenGesture = () => {
      if (!gestureActive) return;
      gestureActive = false;
      const delta = currentY - startY;
      setOpen(delta > 70);
    };
    hitZoneEl.addEventListener("pointerup", finishOpenGesture);
    hitZoneEl.addEventListener("pointercancel", finishOpenGesture);

    sheetEl.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, .cc-slider, .cc-aa-pill, .cc-modal-vol-track, .cc-progress-bar")) return;
      sheetDragActive = true;
      sheetStartY = e.clientY;
      sheetCurrentY = e.clientY;
      sheetStartScrollTop = sheetEl.scrollTop;
    });

    sheetEl.addEventListener("pointermove", (e) => {
      if (!sheetDragActive || sheetStartScrollTop > 0) return;
      sheetCurrentY = e.clientY;
      const dy = sheetCurrentY - sheetStartY;
      if (dy < -12) {
        setOpen(true, dy);
      }
    });

    const finishSheetDrag = () => {
      if (!sheetDragActive) return;
      sheetDragActive = false;
      const dy = sheetCurrentY - sheetStartY;
      if (dy < -95) {
        setOpen(false);
      } else {
        setOpen(true);
      }
    };
    sheetEl.addEventListener("pointerup", finishSheetDrag);
    sheetEl.addEventListener("pointercancel", finishSheetDrag);

    backdropEl.addEventListener("click", () => {
      if (connExpanded || mediaExpanded) {
        resetOverlaysOnly();
      } else {
        setOpen(false);
      }
    });

    sheetEl.querySelector("#ccCloseBtn")?.addEventListener("click", () => {
      if (connExpanded || mediaExpanded) resetOverlaysOnly();
      else setOpen(false);
    });

    sheetEl.querySelector("#ccAddBtn")?.addEventListener("click", () => {
      sheetEl.classList.toggle("cc-liquid-refract-active");
    });

    sheetEl.querySelector("#ccAirplane")?.addEventListener("click", () => toggleKey("airplane"));
    sheetEl.querySelector("#ccWifi")?.addEventListener("click", () => toggleKey("wifi", { airplane: false }));
    sheetEl.querySelector("#ccAirdrop")?.addEventListener("click", () => toggleKey("airdrop", { airplane: false }));
    sheetEl.querySelector("#ccCellular")?.addEventListener("click", () => toggleKey("cellular", { airplane: false }));
    sheetEl.querySelector("#ccBluetooth")?.addEventListener("click", () => toggleKey("bluetooth"));
    sheetEl.querySelector("#ccHotspot")?.addEventListener("click", () => toggleKey("hotspot", { airplane: false }));

    sheetEl.querySelector("#ccExpConnBtn")?.addEventListener("click", () => setConnExpanded(true));
    sheetEl.querySelector("#ccExpMediaBtn")?.addEventListener("click", () => setMediaExpanded(true));
    sheetEl.querySelector("#ccModalClose")?.addEventListener("click", () => resetOverlaysOnly());

    sheetEl.querySelector("#ccExpAirplaneBtn")?.addEventListener("click", () => toggleKey("airplane"));
    sheetEl.querySelector("#ccExpWifiBtn")?.addEventListener("click", () => toggleKey("wifi", { airplane: false }));
    sheetEl.querySelector("#ccExpBluetoothBtn")?.addEventListener("click", () => toggleKey("bluetooth"));
    sheetEl.querySelector("#ccExpAirdropBtn")?.addEventListener("click", () => toggleKey("airdrop", { airplane: false }));
    sheetEl.querySelector("#ccExpCellularBtn")?.addEventListener("click", () => toggleKey("cellular", { airplane: false }));
    sheetEl.querySelector("#ccExpHotspotBtn")?.addEventListener("click", () => toggleKey("hotspot", { airplane: false }));
    sheetEl.querySelector("#ccExpVpnBtn")?.addEventListener("click", () => toggleKey("vpn", { airplane: false }));

    const togglePlay = () => {
      playingMedia = !playingMedia;
      syncMediaTimer();
      syncMediaUI();
    };
    sheetEl.querySelector("#ccPlayToggle")?.addEventListener("click", togglePlay);
    sheetEl.querySelector("#ccModalPlay")?.addEventListener("click", togglePlay);

    const stepTrack = (delta) => {
      mediaElapsedSec = delta > 0 ? 0 : Math.max(0, mediaElapsedSec - 15);
      syncMediaUI();
    };
    sheetEl.querySelector("#ccPrevTrack")?.addEventListener("click", () => stepTrack(-1));
    sheetEl.querySelector("#ccModalPrev")?.addEventListener("click", () => stepTrack(-1));
    sheetEl.querySelector("#ccNextTrack")?.addEventListener("click", () => stepTrack(1));
    sheetEl.querySelector("#ccModalNext")?.addEventListener("click", () => stepTrack(1));

    sheetEl.querySelector("#ccModalProgressBar")?.addEventListener("click", (e) => {
      const bar = e.currentTarget;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      mediaElapsedSec = Math.round(ratio * mediaDurationSec);
      syncMediaUI();
    });

    const volTrack = sheetEl.querySelector("#ccModalVolTrack");
    if (volTrack) {
      const updateVol = (clientX) => {
        const rect = volTrack.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        state.volume = Math.round(ratio * 100);
        syncUI();
        writeSavedState(true);
      };
      volTrack.addEventListener("pointerdown", (e) => {
        volTrack.setPointerCapture(e.pointerId);
        updateVol(e.clientX);
      });
      volTrack.addEventListener("pointermove", (e) => {
        if (volTrack.hasPointerCapture(e.pointerId)) updateVol(e.clientX);
      });
    }

    sheetEl.querySelector("#ccOrient")?.addEventListener("click", () => toggleKey("orientationLock"));
    sheetEl.querySelector("#ccFocus")?.addEventListener("click", () => toggleKey("focusMode"));
    sheetEl.querySelector("#ccFlash")?.addEventListener("click", () => toggleKey("flashlight"));
    sheetEl.querySelector("#ccLowPower")?.addEventListener("click", () => toggleKey("lowPower"));

    bindVerticalSlider("#ccBrightTrack", "brightness", 25, 100);
    bindVerticalSlider("#ccVolTrack", "volume", 0, 100);
    bindVerticalSlider("#ccTextScaleTrack", "textScale", 85, 130);

    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data || data.source !== "GLASS_OS") return;
      if (data.type === "SETTINGS_UPDATED" && data.payload?.settings) {
        state = { ...DEFAULTS, ...data.payload.settings };
        syncUI();
      }
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;
    readSavedState();
    buildControlCenterDOM();
    syncUI();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.GlassCC = {
    open: () => setOpen(true),
    close: () => setOpen(false),
    getState: () => ({ ...state }),
    setState: (patch) => {
      state = { ...state, ...(patch || {}) };
      syncUI();
      writeSavedState(true);
    },
    toggleRefractionFilter: () => {
      sheetEl?.classList.toggle("cc-liquid-refract-active");
    }
  };
})();
