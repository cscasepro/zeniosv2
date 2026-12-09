(function () {
  const SETTINGS_KEY = "glassos_settings_v1";

  const DEFAULTS = {
    brightness: 100,
    volume: 70,
    wifi: true,
    bluetooth: true,
    cellular: true,
    airdrop: true,
    airplane: false,
    hotspot: false,
    orientationLock: false,
    focusMode: false,
    lowPower: false,
    flashlight: false,
    textScale: 100,
    glassBlur: 24,
    barGlassOpacity: 64,
    barGlassBlur: 24,
    barGlassSaturate: 150,
    barGlassSpecular: 24,
    animations: true,
    hour24: true
  };

  let state = { ...DEFAULTS };
  let isOpen = false;
  let connExpanded = false;
  let playingMedia = false;

  let gestureActive = false;
  let startY = 0;
  let currentY = 0;

  let backdropEl = null;
  let sheetEl = null;
  let hitZoneEl = null;
  let flashlightOverlay = null;
  let tabRetryTimer = null;

  function injectStyles() {
    let style = document.getElementById("cc-injected-styles");
    if (!style) {
      style = document.createElement("style");
      style.id = "cc-injected-styles";
      document.head.appendChild(style);
    }

    style.textContent = `
      .cc-hit-zone {
        position: absolute;
        top: 0;
        right: 0;
        width: 52%;
        height: calc(56px + env(safe-area-inset-top, 0px));
        z-index: 150;
        touch-action: none;
        cursor: ns-resize;
      }

      .cc-backdrop {
        position: absolute;
        inset: 0;
        z-index: 165;
        background:
          radial-gradient(circle at 22% 18%, rgba(168, 128, 255, 0.2), transparent 55%),
          radial-gradient(circle at 82% 28%, rgba(112, 165, 255, 0.14), transparent 55%),
          rgba(10, 10, 18, 0.44);
        backdrop-filter: blur(30px) saturate(172%);
        -webkit-backdrop-filter: blur(30px) saturate(172%);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.28s var(--ease-ios, cubic-bezier(0.2, 0.9, 0.3, 1));
      }

      .cc-backdrop.open {
        opacity: 1;
        pointer-events: auto;
      }

      .cc-sheet {
        position: absolute;
        inset: 0;
        z-index: 175;
        padding: calc(50px + env(safe-area-inset-top, 0px)) 20px calc(48px + env(safe-area-inset-bottom, 0px));
        overflow-y: auto;
        overflow-x: hidden;
        transform: translate3d(0, -100%, 0);
        opacity: 0;
        pointer-events: none;
        will-change: transform, opacity;
        transition:
          transform 0.38s var(--ease-ios, cubic-bezier(0.2, 0.9, 0.3, 1)),
          opacity 0.26s var(--ease-ios, cubic-bezier(0.2, 0.9, 0.3, 1));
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

      .no-blur .cc-backdrop,
      .no-blur .cc-card,
      .no-blur .cc-round,
      .no-blur .cc-focus-pill,
      .no-blur .cc-slider,
      .no-blur .cc-aa-pill,
      .no-blur .cc-top-btn,
      .no-blur .cc-top-pill,
      .no-blur .cc-conn-expanded-panel {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }

      .cc-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
      }

      .cc-top-btn {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.24),
          rgba(165, 145, 225, 0.14)
        );
        backdrop-filter: blur(24px) saturate(168%);
        -webkit-backdrop-filter: blur(24px) saturate(168%);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.44),
          0 6px 16px rgba(0, 0, 0, 0.22);
        color: #ffffff;
        font-size: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.15s ease;
      }

      .cc-top-btn:active {
        transform: scale(0.92);
      }

      .cc-top-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 14px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.26);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.22),
          rgba(165, 145, 225, 0.14)
        );
        backdrop-filter: blur(24px) saturate(168%);
        -webkit-backdrop-filter: blur(24px) saturate(168%);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.4),
          0 6px 16px rgba(0, 0, 0, 0.22);
        color: #ffffff;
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
      }

      .cc-card {
        width: 100%;
        height: 154px;
        grid-column: span 2;
        border-radius: 34px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.24),
          rgba(150, 125, 210, 0.14) 55%,
          rgba(110, 95, 175, 0.12)
        );
        backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        -webkit-backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        box-shadow:
          inset 0 1.2px 0 rgba(255, 255, 255, 0.46),
          0 14px 30px rgba(8, 6, 18, 0.34);
        overflow: hidden;
        transition: transform 0.22s cubic-bezier(0.22, 1.15, 0.36, 1), box-shadow 0.22s ease;
      }

      .cc-card.cc-pressing {
        transform: scale(1.05);
        box-shadow:
          inset 0 1.4px 0 rgba(255, 255, 255, 0.65),
          0 20px 42px rgba(8, 6, 18, 0.45);
      }

      .cc-conn-overlay {
        position: fixed;
        inset: 0;
        z-index: 210;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px 20px;
        background: rgba(8, 8, 16, 0.45);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
      }

      .cc-conn-overlay.open {
        display: flex;
      }

      .cc-conn-expanded-panel {
        width: 100%;
        max-width: 360px;
        border-radius: 36px;
        padding: 18px;
        border: 1px solid rgba(255, 255, 255, 0.32);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.26),
          rgba(150, 125, 210, 0.18) 55%,
          rgba(95, 80, 160, 0.16)
        );
        backdrop-filter: blur(34px) saturate(185%);
        -webkit-backdrop-filter: blur(34px) saturate(185%);
        box-shadow:
          inset 0 1.4px 0 rgba(255, 255, 255, 0.55),
          0 24px 50px rgba(5, 4, 14, 0.55);
        animation: ccPopIn 0.24s cubic-bezier(0.22, 1.2, 0.36, 1);
      }

      @keyframes ccPopIn {
        from {
          transform: scale(0.86);
          opacity: 0;
        }
        to {
          transform: scale(1);
          opacity: 1;
        }
      }

      .cc-conn-expanded-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 14px;
        color: #ffffff;
        font-size: 14px;
        font-weight: 700;
      }

      .cc-conn-expanded-close {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.25);
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-size: 13px;
        cursor: pointer;
      }

      .cc-conn-expanded-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 14px 10px;
        justify-items: center;
      }

      .cc-exp-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        background: transparent;
        border: 0;
        color: #ffffff;
        padding: 4px;
      }

      .cc-exp-circle {
        width: 58px;
        height: 58px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.25);
        background: rgba(255, 255, 255, 0.16);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        transition: transform 0.14s ease, background-color 0.2s ease, color 0.2s ease;
      }

      .cc-exp-item:active .cc-exp-circle {
        transform: scale(0.9);
      }

      .cc-exp-circle.blue-on {
        background: #0a84ff;
        border-color: rgba(255, 255, 255, 0.4);
      }

      .cc-exp-circle.orange-on {
        background: #ff9f0a;
        border-color: rgba(255, 255, 255, 0.4);
      }

      .cc-exp-circle.green-on {
        background: #30d158;
        border-color: rgba(255, 255, 255, 0.4);
      }

      .cc-exp-circle.white-on {
        background: #ffffff;
        color: #0a84ff;
      }

      .cc-exp-label {
        font-size: 11px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.92);
        text-align: center;
        line-height: 1.15;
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
        border: 1px solid rgba(255, 255, 255, 0.22);
        background: rgba(255, 255, 255, 0.16);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.14s ease, background-color 0.18s ease, color 0.18s ease;
      }

      .cc-big-conn:active,
      .cc-sub-conn:active {
        transform: scale(0.9);
      }

      .cc-big-conn.blue-on {
        background: #0a84ff;
        border-color: rgba(255, 255, 255, 0.36);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.48),
          0 4px 14px rgba(10, 132, 255, 0.42);
        color: #ffffff;
      }

      .cc-big-conn.orange-on {
        background: #ff9f0a;
        border-color: rgba(255, 255, 255, 0.36);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.48),
          0 4px 14px rgba(255, 159, 10, 0.42);
        color: #ffffff;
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
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: rgba(255, 255, 255, 0.16);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
        color: rgba(255, 255, 255, 0.84);
        font-size: 10.5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.14s ease, background-color 0.18s ease, color 0.18s ease;
      }

      .cc-sub-conn.green-on {
        background: #30d158;
        color: #ffffff;
        border-color: rgba(255, 255, 255, 0.32);
      }

      .cc-sub-conn.white-on {
        background: #ffffff;
        color: #0a84ff;
        border-color: rgba(255, 255, 255, 0.9);
      }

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
        border: 1px solid rgba(255, 255, 255, 0.22);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3);
        display: flex;
        align-items: center;
        justify-content: center;
        color: rgba(255, 255, 255, 0.65);
        font-size: 17px;
      }

      .cc-airplay-badge {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        color: rgba(255, 255, 255, 0.9);
        font-size: 13px;
      }

      .cc-media-label {
        font-size: 13px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.95);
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
        padding: 2px 6px;
      }

      .cc-media-btns button:active {
        transform: scale(0.88);
      }

      .cc-round {
        width: 68px;
        height: 68px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.24),
          rgba(150, 125, 210, 0.14)
        );
        backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        -webkit-backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        box-shadow:
          inset 0 1.2px 0 rgba(255, 255, 255, 0.46),
          0 10px 24px rgba(8, 6, 18, 0.3);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.15s ease, background-color 0.2s ease, color 0.2s ease;
      }

      .cc-round:active {
        transform: scale(0.91);
      }

      .cc-round.active-white {
        background: rgba(255, 255, 255, 0.96);
        color: #11131a;
        border-color: rgba(255, 255, 255, 0.98);
      }

      .cc-round.active-yellow {
        background: rgba(255, 255, 255, 0.96);
        color: #ff9f0a;
        border-color: rgba(255, 255, 255, 0.98);
      }

      .cc-focus-pill {
        grid-column: span 2;
        width: 100%;
        height: 68px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          165deg,
          rgba(255, 255, 255, 0.24),
          rgba(150, 125, 210, 0.14)
        );
        backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        -webkit-backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        box-shadow:
          inset 0 1.2px 0 rgba(255, 255, 255, 0.46),
          0 10px 24px rgba(8, 6, 18, 0.3);
        padding: 0 12px;
        display: flex;
        align-items: center;
        gap: 10px;
        color: #ffffff;
        cursor: pointer;
        transition: transform 0.15s ease, background-color 0.2s ease, color 0.2s ease;
      }

      .cc-focus-pill:active {
        transform: scale(0.96);
      }

      .cc-focus-pill.active-white {
        background: rgba(255, 255, 255, 0.96);
        color: #11131a;
      }

      .cc-focus-icon {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.16);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .cc-focus-pill.active-white .cc-focus-icon {
        background: #5e5ce6;
        color: #ffffff;
      }

      .cc-focus-text {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.15;
        text-align: left;
      }

      .cc-slider {
        position: relative;
        grid-row: span 2;
        width: 68px;
        height: 150px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          180deg,
          rgba(255, 255, 255, 0.2),
          rgba(150, 125, 210, 0.13)
        );
        backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        -webkit-backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        box-shadow:
          inset 0 1.2px 0 rgba(255, 255, 255, 0.46),
          0 10px 24px rgba(8, 6, 18, 0.3);
        overflow: hidden;
        touch-action: none;
        cursor: ns-resize;
      }

      .cc-slider-fill {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 75%;
        background: rgba(255, 255, 255, 0.96);
        transition: height 0.14s ease;
        pointer-events: none;
      }

      .cc-slider.dragging .cc-slider-fill {
        transition: none;
      }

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

      .cc-aa-pill {
        position: relative;
        grid-column: 4;
        grid-row: span 2;
        width: 68px;
        height: 150px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: linear-gradient(
          180deg,
          rgba(255, 255, 255, 0.2),
          rgba(150, 125, 210, 0.13)
        );
        backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        -webkit-backdrop-filter: blur(var(--bar-blur, 28px)) saturate(var(--bar-saturate, 172%));
        box-shadow:
          inset 0 1.2px 0 rgba(255, 255, 255, 0.46),
          0 10px 24px rgba(8, 6, 18, 0.3);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-end;
        padding-bottom: 18px;
        gap: 4px;
        cursor: pointer;
        overflow: hidden;
        transition: transform 0.15s ease;
      }

      .cc-aa-pill:active {
        transform: scale(0.95);
      }

      .cc-aa-fill {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 36%;
        background: rgba(255, 255, 255, 0.96);
        transition: height 0.22s ease;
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
        letter-spacing: -0.5px;
        line-height: 1;
      }

      .cc-aa-pct {
        font-size: 11px;
        font-weight: 700;
        color: #11131a;
        font-variant-numeric: tabular-nums;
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

      .cc-handle-footer {
        margin-top: 16px;
        display: flex;
        justify-content: center;
      }

      .cc-handle-bar {
        width: 42px;
        height: 5px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.45);
        cursor: pointer;
      }
    `;
  }

  function readSavedState() {
    try {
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
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state));
    } catch {}

    applyBrightnessLayer();

    if (window.LiquidThemeBridge && typeof window.LiquidThemeBridge.applySettings === "function") {
      window.LiquidThemeBridge.applySettings(state);
    }

    if (broadcast) {
      const msg = {
        source: "GLASS_OS",
        type: "SETTINGS_UPDATED",
        payload: { settings: { ...state } }
      };
      try {
        window.postMessage(msg, "*");
      } catch {}
      document.querySelectorAll("iframe").forEach((frame) => {
        try {
          frame.contentWindow?.postMessage(msg, "*");
        } catch {}
      });
    }
  }

  function applyVisualEffects() {
    const scale = Math.max(85, Math.min(130, Number(state.textScale) || 100));
    document.documentElement.style.fontSize = `${scale}%`;

    if (!flashlightOverlay) {
      flashlightOverlay = document.createElement("div");
      flashlightOverlay.style.cssText =
        "position:fixed;inset:0;background:rgba(255,250,235,0.22);pointer-events:none;z-index:160;opacity:0;transition:opacity 0.2s ease;";
      document.body.appendChild(flashlightOverlay);
    }
    flashlightOverlay.style.opacity = state.flashlight ? "1" : "0";
    applyBrightnessLayer();
  }

  function syncUI() {
    if (!sheetEl) return;

    const airOn = Boolean(state.airplane);
    const wifiOn = Boolean(state.wifi) && !airOn;
    const dropOn = Boolean(state.airdrop) && !airOn;
    const cellOn = Boolean(state.cellular) && !airOn;
    const btOn = Boolean(state.bluetooth);
    const hotOn = Boolean(state.hotspot) && !airOn;

    sheetEl.querySelector("#ccAirplane")?.classList.toggle("orange-on", airOn);
    sheetEl.querySelector("#ccAirdrop")?.classList.toggle("blue-on", dropOn);
    sheetEl.querySelector("#ccWifi")?.classList.toggle("blue-on", wifiOn);
    sheetEl.querySelector("#ccCellular")?.classList.toggle("green-on", cellOn);
    sheetEl.querySelector("#ccBluetooth")?.classList.toggle("white-on", btOn);
    sheetEl.querySelector("#ccHotspot")?.classList.toggle("green-on", hotOn);

    sheetEl.querySelector("#ccExpAirplane")?.classList.toggle("orange-on", airOn);
    sheetEl.querySelector("#ccExpAirdrop")?.classList.toggle("blue-on", dropOn);
    sheetEl.querySelector("#ccExpWifi")?.classList.toggle("blue-on", wifiOn);
    sheetEl.querySelector("#ccExpCellular")?.classList.toggle("green-on", cellOn);
    sheetEl.querySelector("#ccExpBluetooth")?.classList.toggle("white-on", btOn);
    sheetEl.querySelector("#ccExpHotspot")?.classList.toggle("green-on", hotOn);

    sheetEl.querySelector("#ccOrient")?.classList.toggle("active-white", Boolean(state.orientationLock));
    sheetEl.querySelector("#ccOrientAlt")?.classList.toggle("active-white", Boolean(state.orientationLock));
    sheetEl.querySelector("#ccFocus")?.classList.toggle("active-white", Boolean(state.focusMode));
    sheetEl.querySelector("#ccFocusRound")?.classList.toggle("active-white", Boolean(state.focusMode));
    sheetEl.querySelector("#ccFlash")?.classList.toggle("active-white", Boolean(state.flashlight));
    sheetEl.querySelector("#ccLowPower")?.classList.toggle("active-yellow", Boolean(state.lowPower));

    const btnPlay = sheetEl.querySelector("#ccPlayToggle");
    if (btnPlay) btnPlay.textContent = playingMedia ? "❚❚" : "▶";

    const bFill = sheetEl.querySelector("#ccBrightFill");
    const bright = Math.max(25, Math.min(100, Number(state.brightness) || 100));
    if (bFill) bFill.style.height = `${bright}%`;

    const vFill = sheetEl.querySelector("#ccVolFill");
    const vol = Math.max(0, Math.min(100, Number(state.volume) || 70));
    if (vFill) vFill.style.height = `${vol}%`;

    const scale = Math.max(85, Math.min(130, Number(state.textScale) || 100));
    const aaVal = sheetEl.querySelector("#ccTextScaleVal");
    const aaFill = sheetEl.querySelector("#ccTextScaleFill");
    if (aaVal) aaVal.textContent = `${scale}%`;
    if (aaFill) aaFill.style.height = `${Math.round(((scale - 80) / 50) * 100)}%`;

    applyVisualEffects();
  }

  function setConnExpanded(next) {
    connExpanded = Boolean(next);
    const overlay = sheetEl?.querySelector("#ccConnOverlay");
    if (overlay) overlay.classList.toggle("open", connExpanded);
  }

  function setOpen(nextOpen, dragOffsetPx = null) {
    isOpen = nextOpen;
    if (!nextOpen) setConnExpanded(false);
    if (!sheetEl || !backdropEl) return;

    if (dragOffsetPx !== null) {
      sheetEl.classList.add("dragging", "open");
      backdropEl.classList.add("open");
      const clamped = Math.min(0, dragOffsetPx);
      sheetEl.style.transform = `translate3d(0, ${clamped}px, 0)`;
      sheetEl.style.opacity = String(Math.max(0.2, 1 + clamped / 420));
      return;
    }

    sheetEl.classList.remove("dragging");
    sheetEl.style.transform = "";
    sheetEl.style.opacity = "";
    sheetEl.classList.toggle("open", isOpen);
    backdropEl.classList.toggle("open", isOpen);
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
      track.setPointerCapture(e.pointerId);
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
      try {
        track.releasePointerCapture(e.pointerId);
      } catch {}
    };

    track.addEventListener("pointerup", endSlide);
    track.addEventListener("pointercancel", endSlide);
  }

  function sendRealClick(el) {
    if (!el) return false;
    try {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {}
    try {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      if (typeof el.click === "function") el.click();
      return true;
    } catch {
      return false;
    }
  }

  function isVisibleElement(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = el.ownerDocument?.defaultView?.getComputedStyle(el);
    if (!style) return true;
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function clickTabInScope(doc, tabKeywords) {
    const candidates = Array.from(
      doc.querySelectorAll(
        "button, a, [role='tab'], [role='button'], [data-tab], [data-section], [data-settings-tab], [data-page], .settings-item, .settings-row, .nav-item, li"
      )
    );
    for (const el of candidates) {
      if (!isVisibleElement(el)) continue;
      const attrVal = `${el.dataset.tab || ""} ${el.dataset.section || ""} ${el.dataset.settingsTab || ""} ${el.dataset.page || ""} ${el.id || ""} ${el.className || ""}`.toLowerCase();
      const textVal = (el.textContent || "").trim().toLowerCase();
      const matchesAttr = tabKeywords.some((k) => attrVal.includes(k));
      const matchesText = textVal.length > 0 && textVal.length < 45 && tabKeywords.some((k) => textVal.includes(k));
      if (matchesAttr || matchesText) {
        if (sendRealClick(el)) return true;
      }
    }
    return false;
  }

  function clickAppInScope(doc, appId, labelKeywords) {
    const direct = Array.from(
      doc.querySelectorAll(
        `[data-app-id="${appId}"], [data-app="${appId}"], .app-tile[data-app="${appId}"], .app-icon[data-app="${appId}"], #app-${appId}`
      )
    ).find(isVisibleElement);
    if (direct && sendRealClick(direct)) return true;

    const tiles = Array.from(
      doc.querySelectorAll(".app-tile, .app-icon, .dock-item, .home-app, [data-app-id], [data-app], button, a")
    );
    for (const el of tiles) {
      if (!isVisibleElement(el)) continue;
      const combined = `${el.dataset.appId || ""} ${el.dataset.app || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.textContent || ""}`
        .trim()
        .toLowerCase();
      if (combined.length > 0 && combined.length < 60 && labelKeywords.some((k) => combined.includes(k))) {
        if (sendRealClick(el)) return true;
      }
    }
    return false;
  }

  function triggerTabNavigation(subTab) {
    const keywords = ["tapet", "wallpaper", "ekran", "screen", "wygląd", subTab].filter(Boolean);
    let done = clickTabInScope(document, keywords);
    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        if (frame.contentDocument && clickTabInScope(frame.contentDocument, keywords)) {
          done = true;
        }
      } catch {}
    });
    return done;
  }

  function openAppByClick(appId, subTab = null) {
    clearTimeout(tabRetryTimer);

    if (subTab) {
      try {
        sessionStorage.setItem("glassos_open_settings_tab", subTab);
      } catch {}
    }

    const msg = {
      source: "CC_BRIDGE",
      type: "OPEN_APP",
      appId,
      tab: subTab || undefined,
      section: subTab || undefined
    };
    try {
      window.postMessage(msg, "*");
    } catch {}

    const keywordsMap = {
      settings: ["ustawienia", "settings"],
      notes: ["notatnik", "notatki", "notes"]
    };
    const kw = keywordsMap[appId] || [appId];

    clickAppInScope(document, appId, kw);

    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        frame.contentWindow?.postMessage(msg, "*");
        if (frame.contentDocument) {
          clickAppInScope(frame.contentDocument, appId, kw);
        }
      } catch {}
    });

    if (subTab) {
      let attempts = 0;
      const retryTab = () => {
        attempts += 1;
        const clicked = triggerTabNavigation(subTab);
        if (!clicked && attempts < 8) {
          tabRetryTimer = setTimeout(retryTab, 120);
        }
      };
      tabRetryTimer = setTimeout(retryTab, 90);
    }
  }

  function openRecentsFallback() {
    window.postMessage({ source: "CC_BRIDGE", type: "OPEN_RECENTS" }, "*");
    const recents = document.getElementById("recentsScreen");
    if (recents && !recents.classList.contains("open")) {
      recents.classList.add("open");
    }
  }

  function buildDOM() {
    injectStyles();
    readSavedState();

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
        <button type="button" class="cc-top-btn" id="ccCloseBtn" title="Zamknij">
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
              <button type="button" class="cc-sub-conn" id="ccWallpaperQuick" title="Zmiana ekranu i tapet">✎</button>
            </div>
          </div>
        </div>

        <div class="cc-card">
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

        <button type="button" class="cc-round" id="ccNotesRound" title="Zmiana ekranu i tapet">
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

        <button type="button" class="cc-round" id="ccSettingsRound" title="Ustawienia">
          <svg class="cc-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
        </button>
      </div>

      <div class="cc-handle-footer">
        <div class="cc-handle-bar" id="ccBottomHandle" title="Zamknij"></div>
      </div>

      <div class="cc-conn-overlay" id="ccConnOverlay">
        <div class="cc-conn-expanded-panel" id="ccConnExpandedPanel">
          <div class="cc-conn-expanded-head">
            <span>Łączność</span>
            <button type="button" class="cc-conn-expanded-close" id="ccConnClose" title="Zamknij">✕</button>
          </div>
          <div class="cc-conn-expanded-grid">
            <button type="button" class="cc-exp-item" id="ccExpAirplaneBtn">
              <span class="cc-exp-circle" id="ccExpAirplane">✈</span>
              <span class="cc-exp-label">Samolot</span>
            </button>
            <button type="button" class="cc-exp-item" id="ccExpWifiBtn">
              <span class="cc-exp-circle" id="ccExpWifi">📶</span>
              <span class="cc-exp-label">Wi-Fi</span>
            </button>
            <button type="button" class="cc-exp-item" id="ccExpBluetoothBtn">
              <span class="cc-exp-circle" id="ccExpBluetooth">ᛒ</span>
              <span class="cc-exp-label">Bluetooth</span>
            </button>
            <button type="button" class="cc-exp-item" id="ccExpCellularBtn">
              <span class="cc-exp-circle" id="ccExpCellular">▤</span>
              <span class="cc-exp-label">Dane kom.</span>
            </button>
            <button type="button" class="cc-exp-item" id="ccExpHotspotBtn">
              <span class="cc-exp-circle" id="ccExpHotspot">⛓</span>
              <span class="cc-exp-label">Hotspot</span>
            </button>
            <button type="button" class="cc-exp-item" id="ccExpWallpaperBtn">
              <span class="cc-exp-circle" id="ccExpWallpaper">✎</span>
              <span class="cc-exp-label">Tapety i ekran</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const shell = document.querySelector(".device-shell") || document.body;
    shell.appendChild(hitZoneEl);
    shell.appendChild(backdropEl);
    shell.appendChild(sheetEl);

    hitZoneEl.addEventListener("pointerdown", (e) => {
      gestureActive = true;
      startY = e.clientY;
      currentY = e.clientY;
      try {
        hitZoneEl.setPointerCapture(e.pointerId);
      } catch {}
      setOpen(true, -320);
    });

    hitZoneEl.addEventListener("pointermove", (e) => {
      if (!gestureActive) return;
      currentY = e.clientY;
      const delta = Math.max(0, currentY - startY);
      setOpen(true, -320 + Math.min(320, delta * 1.15));
    });

    const finishPullDown = (e) => {
      if (!gestureActive) return;
      gestureActive = false;
      try {
        hitZoneEl.releasePointerCapture(e.pointerId);
      } catch {}
      const delta = Math.max(0, currentY - startY);
      if (delta > 36) {
        setOpen(true);
      } else {
        setOpen(false);
      }
    };

    hitZoneEl.addEventListener("pointerup", finishPullDown);
    hitZoneEl.addEventListener("pointercancel", finishPullDown);

    backdropEl.addEventListener("click", () => setOpen(false));
    sheetEl.querySelector("#ccCloseBtn")?.addEventListener("click", () => setOpen(false));
    sheetEl.querySelector("#ccBottomHandle")?.addEventListener("click", () => setOpen(false));

    const connCard = sheetEl.querySelector("#ccConnCard");
    let connHoldTimer = null;
    let suppressNextTap = false;

    const clearConnHold = () => {
      clearTimeout(connHoldTimer);
      connHoldTimer = null;
      connCard?.classList.remove("cc-pressing");
    };

    connCard?.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      suppressNextTap = false;
      connCard.classList.add("cc-pressing");
      clearTimeout(connHoldTimer);
      connHoldTimer = setTimeout(() => {
        suppressNextTap = true;
        connCard.classList.remove("cc-pressing");
        setConnExpanded(true);
      }, 280);
    });

    connCard?.addEventListener("pointerup", clearConnHold);
    connCard?.addEventListener("pointercancel", clearConnHold);
    connCard?.addEventListener("pointerleave", clearConnHold);

    connCard?.addEventListener("click", (e) => {
      if (suppressNextTap) {
        e.preventDefault();
        e.stopImmediatePropagation();
        suppressNextTap = false;
      }
    });

    const connOverlay = sheetEl.querySelector("#ccConnOverlay");
    connOverlay?.addEventListener("click", (e) => {
      if (e.target === connOverlay) setConnExpanded(false);
    });
    sheetEl.querySelector("#ccConnClose")?.addEventListener("click", () => setConnExpanded(false));

    const toggleAirplane = () => {
      state.airplane = !state.airplane;
      if (state.airplane) {
        state.wifi = false;
        state.cellular = false;
        state.hotspot = false;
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

    const openScreenSettings = () => {
      setOpen(false);
      openAppByClick("settings", "wallpaper");
    };

    sheetEl.querySelector("#ccAirplane")?.addEventListener("click", toggleAirplane);
    sheetEl.querySelector("#ccExpAirplaneBtn")?.addEventListener("click", toggleAirplane);

    sheetEl.querySelector("#ccAirdrop")?.addEventListener("click", () => {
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

    sheetEl.querySelector("#ccWallpaperQuick")?.addEventListener("click", openScreenSettings);
    sheetEl.querySelector("#ccNotesRound")?.addEventListener("click", openScreenSettings);
    sheetEl.querySelector("#ccExpWallpaperBtn")?.addEventListener("click", openScreenSettings);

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

    sheetEl.querySelector("#ccPlayToggle")?.addEventListener("click", () => {
      playingMedia = !playingMedia;
      const title = sheetEl.querySelector("#ccMediaTitle");
      if (title) title.textContent = playingMedia ? "Odtwarzanie · GlassOS" : "Nie odtwarza";
      syncUI();
    });

    const openSettings = () => {
      setOpen(false);
      openAppByClick("settings");
    };
    sheetEl.querySelector("#ccOpenSettings")?.addEventListener("click", openSettings);
    sheetEl.querySelector("#ccSettingsPill")?.addEventListener("click", openSettings);
    sheetEl.querySelector("#ccSettingsRound")?.addEventListener("click", openSettings);

    sheetEl.querySelector("#ccRecentsBtn")?.addEventListener("click", () => {
      setOpen(false);
      openRecentsFallback();
    });

    bindVerticalSlider("#ccBrightTrack", "brightness", 25, 100);
    bindVerticalSlider("#ccVolTrack", "volume", 0, 100);

    syncUI();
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
