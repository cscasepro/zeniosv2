(function () {
  const SETTINGS_KEY = "glassos_settings_v1";

  const DEFAULTS = {
    brightness: 100,
    volume: 70,
    wifi: true,
    bluetooth: false,
    cellular: true,
    airdrop: true,
    airplane: false,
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
  let playingMedia = false;

  let gestureActive = false;
  let startY = 0;
  let currentY = 0;

  let backdropEl = null;
  let sheetEl = null;
  let hitZoneEl = null;
  let flashlightOverlay = null;

  function readSavedState() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        state = { ...DEFAULTS, ...JSON.parse(raw) };
      }
    } catch {}
  }

  function writeSavedState(broadcast = true) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state));
    } catch {}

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
    document.documentElement.style.fontSize = `${Math.max(85, Math.min(130, Number(state.textScale) || 100))}%`;

    if (!flashlightOverlay) {
      flashlightOverlay = document.createElement("div");
      flashlightOverlay.style.cssText =
        "position:fixed;inset:0;background:rgba(255,250,235,0.22);pointer-events:none;z-index:160;opacity:0;transition:opacity 0.2s ease;";
      document.body.appendChild(flashlightOverlay);
    }
    flashlightOverlay.style.opacity = state.flashlight ? "1" : "0";
  }

  function syncUI() {
    if (!sheetEl) return;

    const btnAirplane = sheetEl.querySelector("#ccAirplane");
    const btnWifi = sheetEl.querySelector("#ccWifi");
    const btnCellular = sheetEl.querySelector("#ccCellular");
    const btnBluetooth = sheetEl.querySelector("#ccBluetooth");
    const btnAirdrop = sheetEl.querySelector("#ccAirdrop");
    const btnOrient = sheetEl.querySelector("#ccOrient");
    const btnFocus = sheetEl.querySelector("#ccFocus");
    const btnFlash = sheetEl.querySelector("#ccFlash");
    const btnLowPower = sheetEl.querySelector("#ccLowPower");
    const btnPlay = sheetEl.querySelector("#ccPlayToggle");

    btnAirplane?.classList.toggle("accent-on", Boolean(state.airplane));
    btnWifi?.classList.toggle("active-blue", Boolean(state.wifi) && !state.airplane);
    btnCellular?.classList.toggle("active-green", Boolean(state.cellular) && !state.airplane);
    btnBluetooth?.classList.toggle("active-blue", Boolean(state.bluetooth));
    btnAirdrop?.classList.toggle("active-blue", Boolean(state.airdrop));

    btnOrient?.classList.toggle("on", Boolean(state.orientationLock));
    btnFocus?.classList.toggle("on", Boolean(state.focusMode));
    btnFlash?.classList.toggle("on", Boolean(state.flashlight));
    btnLowPower?.classList.toggle("on", Boolean(state.lowPower));

    if (btnPlay) {
      btnPlay.textContent = playingMedia ? "❚❚" : "▶";
    }

    const bFill = sheetEl.querySelector("#ccBrightFill");
    const bVal = sheetEl.querySelector("#ccBrightVal");
    const bright = Math.max(25, Math.min(100, Number(state.brightness) || 100));
    if (bFill) bFill.style.height = `${bright}%`;
    if (bVal) bVal.textContent = `${bright}%`;

    const vFill = sheetEl.querySelector("#ccVolFill");
    const vVal = sheetEl.querySelector("#ccVolVal");
    const vol = Math.max(0, Math.min(100, Number(state.volume) || 70));
    if (vFill) vFill.style.height = `${vol}%`;
    if (vVal) vVal.textContent = `${vol}%`;

    const aaVal = sheetEl.querySelector("#ccTextScaleVal");
    if (aaVal) aaVal.textContent = `${Number(state.textScale) || 100}%`;

    applyVisualEffects();
  }

  function setOpen(nextOpen, dragOffsetPx = null) {
    isOpen = nextOpen;
    if (!sheetEl || !backdropEl) return;

    if (dragOffsetPx !== null) {
      sheetEl.classList.add("dragging");
      sheetEl.classList.add("open");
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
      const val = Math.round(minVal + clampedRatio * (maxVal - minVal));
      state[keyName] = val;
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

  function buildDOM() {
    readSavedState();

    hitZoneEl = document.createElement("div");
    hitZoneEl.className = "cc-hit-zone";
    hitZoneEl.setAttribute("aria-label", "Centrum sterowania");

    backdropEl = document.createElement("div");
    backdropEl.className = "cc-backdrop";

    sheetEl = document.createElement("div");
    sheetEl.className = "cc-sheet";
    sheetEl.innerHTML = `
      <div class="cc-top-bar">
        <button type="button" class="cc-top-pill" id="ccOpenSettings">
          <span>⚙</span>
          <span>Ustawienia</span>
        </button>
        <button type="button" class="cc-icon-circle" id="ccCloseBtn" aria-label="Zamknij">✕</button>
      </div>

      <div class="cc-grid">
        <div class="cc-tile span-2 row-2">
          <div class="cc-conn-matrix">
            <button type="button" class="cc-mini-btn" id="ccAirplane" title="Tryb samolotowy">✈</button>
            <button type="button" class="cc-mini-btn" id="ccAirdrop" title="AirDrop">◎</button>
            <button type="button" class="cc-mini-btn" id="ccWifi" title="Wi-Fi">⌁</button>
            <button type="button" class="cc-mini-btn" id="ccCellular" title="Dane komórkowe">📶</button>
            <button type="button" class="cc-mini-btn" id="ccBluetooth" title="Bluetooth">ᛒ</button>
            <button type="button" class="cc-mini-btn" id="ccFocus" title="Skupienie">☾</button>
          </div>
        </div>

        <div class="cc-tile span-2 row-2">
          <div class="cc-media-box">
            <div class="cc-media-title" id="ccMediaTitle">Nie odtwarza</div>
            <div class="cc-media-controls">
              <button type="button" id="ccPrev" aria-label="Poprzedni">⏮</button>
              <button type="button" id="ccPlayToggle" aria-label="Odtwórz/Pauza">▶</button>
              <button type="button" id="ccNext" aria-label="Następny">⏭</button>
            </div>
          </div>
        </div>

        <button type="button" class="cc-tile square" id="ccOrient">
          <span style="font-size:18px;">↻</span>
          <span class="cc-label">Obrót</span>
        </button>

        <button type="button" class="cc-tile square" id="ccRecentsBtn">
          <span style="font-size:17px;">❐</span>
          <span class="cc-label">Okna</span>
        </button>

        <div class="cc-slider-track row-2" id="ccBrightTrack">
          <div class="cc-slider-fill" id="ccBrightFill"></div>
          <div class="cc-slider-icon">
            <span>☀</span>
            <span class="cc-slider-val" id="ccBrightVal">100%</span>
          </div>
        </div>

        <div class="cc-slider-track row-2" id="ccVolTrack">
          <div class="cc-slider-fill" id="ccVolFill"></div>
          <div class="cc-slider-icon">
            <span>🔊</span>
            <span class="cc-slider-val" id="ccVolVal">70%</span>
          </div>
        </div>

        <button type="button" class="cc-tile square" id="ccFlash">
          <span style="font-size:18px;">🔦</span>
          <span class="cc-label">Latarka</span>
        </button>

        <button type="button" class="cc-tile square" id="ccLowPower">
          <span style="font-size:18px;">🔋</span>
          <span class="cc-label">Bateria</span>
        </button>

        <button type="button" class="cc-tile pill-wide" id="ccTextScale">
          <span style="font-size:16px;font-weight:800;color:var(--accent);">AA</span>
          <span class="cc-label" style="font-size:13px;">Rozmiar tekstu</span>
          <span class="cc-slider-val" id="ccTextScaleVal" style="margin-left:auto;">100%</span>
        </button>
      </div>

      <div class="cc-handle-bottom">
        <div class="cc-handle-pill" id="ccBottomHandle" title="Zamknij"></div>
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
      hitZoneEl.setPointerCapture(e.pointerId);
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

    sheetEl.querySelector("#ccAirplane")?.addEventListener("click", () => {
      state.airplane = !state.airplane;
      if (state.airplane) {
        state.wifi = false;
        state.cellular = false;
      }
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccWifi")?.addEventListener("click", () => {
      state.wifi = !state.wifi;
      if (state.wifi) state.airplane = false;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccCellular")?.addEventListener("click", () => {
      state.cellular = !state.cellular;
      if (state.cellular) state.airplane = false;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccBluetooth")?.addEventListener("click", () => {
      state.bluetooth = !state.bluetooth;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccAirdrop")?.addEventListener("click", () => {
      state.airdrop = !state.airdrop;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccFocus")?.addEventListener("click", () => {
      state.focusMode = !state.focusMode;
      syncUI();
      writeSavedState(true);
    });

    sheetEl.querySelector("#ccOrient")?.addEventListener("click", () => {
      state.orientationLock = !state.orientationLock;
      syncUI();
      writeSavedState(true);
    });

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

    sheetEl.querySelector("#ccOpenSettings")?.addEventListener("click", () => {
      setOpen(false);
      window.postMessage({ source: "CC_BRIDGE", type: "OPEN_APP", appId: "settings" }, "*");
    });

    sheetEl.querySelector("#ccRecentsBtn")?.addEventListener("click", () => {
      setOpen(false);
      window.postMessage({ source: "CC_BRIDGE", type: "OPEN_RECENTS" }, "*");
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
