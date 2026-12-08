(function () {
  const SETTINGS_KEY = "glassos_settings_v1";

  const DEFAULTS = {
    brightness: 100,
    glassBlur: 24,
    barGlassOpacity: 78,
    barGlassBlur: 24,
    barGlassSaturate: 145,
    barGlassSpecular: 18,
    animations: true,
    hour24: true,
    focusMode: false,
    wallpaper: ""
  };

  let currentSettings = { ...DEFAULTS };
  const listeners = new Set();
  let overlayEl = null;

  function ensureBrightnessOverlay() {
    if (overlayEl) return overlayEl;
    overlayEl = document.createElement("div");
    overlayEl.className = "sys-brightness-overlay";
    document.addEventListener("DOMContentLoaded", () => {
      if (!overlayEl.parentNode) document.body.appendChild(overlayEl);
    });
    if (document.body) document.body.appendChild(overlayEl);
    return overlayEl;
  }

  function applySettings(next) {
    currentSettings = { ...currentSettings, ...(next || {}) };

    const barOpacity = Math.max(20, Math.min(96, Number(currentSettings.barGlassOpacity) ?? 78)) / 100;
    const barBlur = Math.max(0, Math.min(48, Number(currentSettings.barGlassBlur ?? currentSettings.glassBlur) ?? 24));
    const barSaturate = Math.max(100, Math.min(220, Number(currentSettings.barGlassSaturate) ?? 145));
    const barSpecular = Math.max(0, Math.min(100, Number(currentSettings.barGlassSpecular) ?? 18)) / 100;
    const brightness = Math.max(25, Math.min(100, Number(currentSettings.brightness) ?? 100));

    const style = document.documentElement.style;
    style.setProperty("--sys-bar-opacity", String(barOpacity));
    style.setProperty("--sys-bar-blur", `${barBlur}px`);
    style.setProperty("--sys-bar-saturate", `${barSaturate}%`);
    style.setProperty("--sys-bar-specular", String(barSpecular));

    document.documentElement.classList.toggle("sys-no-blur", barBlur === 0);
    document.documentElement.classList.toggle("sys-no-anim", currentSettings.animations === false);

    const overlay = ensureBrightnessOverlay();
    if (overlay) {
      overlay.style.opacity = ((100 - brightness) / 110).toFixed(3);
    }

    listeners.forEach((fn) => {
      try {
        fn(currentSettings);
      } catch {}
    });
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        applySettings(JSON.parse(raw));
        return;
      }
    } catch {}
    applySettings(DEFAULTS);
  }

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;

    if (msg.source === "GLASS_OS") {
      if ((msg.type === "INIT_STATE" || msg.type === "SETTINGS_UPDATED") && msg.payload?.settings) {
        applySettings(msg.payload.settings);
      }
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === SETTINGS_KEY && e.newValue) {
      try {
        applySettings(JSON.parse(e.newValue));
      } catch {}
    }
  });

  loadFromStorage();
  try {
    window.parent.postMessage({ source: "APP_BRIDGE", type: "REQUEST_STATE" }, "*");
  } catch {}

  window.LiquidThemeBridge = {
    getSettings: () => ({ ...currentSettings }),
    applySettings,
    onChange(fn) {
      listeners.add(fn);
      fn({ ...currentSettings });
      return () => listeners.delete(fn);
    }
  };
})();
