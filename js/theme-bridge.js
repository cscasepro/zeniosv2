(function () {
  const SETTINGS_KEY = "glassos_settings_v1";
  const listeners = new Set();

  const THEMES = {
    dark: {
      theme: "dark",
      accent: "#0a84ff",
      surfaceBg: "#050608",
      surfaceCard: "24, 26, 33",
      textPrimary: "#f5f7fa",
      textMuted: "rgba(245, 247, 250, 0.64)"
    },
    glass: {
      theme: "glass",
      accent: "#5ac8fa",
      surfaceBg: "#0b0d18",
      surfaceCard: "42, 38, 66",
      textPrimary: "#ffffff",
      textMuted: "rgba(255, 255, 255, 0.72)"
    },
    amoled: {
      theme: "amoled",
      accent: "#30d158",
      surfaceBg: "#000000",
      surfaceCard: "14, 15, 19",
      textPrimary: "#ffffff",
      textMuted: "rgba(255, 255, 255, 0.62)"
    },
    light: {
      theme: "light",
      accent: "#007aff",
      surfaceBg: "#eef1f6",
      surfaceCard: "255, 255, 255",
      textPrimary: "#11131a",
      textMuted: "rgba(17, 19, 26, 0.64)"
    }
  };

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
    glassBlur: 24,
    barGlassOpacity: 62,
    barGlassBlur: 24,
    barGlassSaturate: 155,
    barGlassSpecular: 28,
    animations: true,
    hour24: true
  };

  function readStorage() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULTS };
      return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function applyToDocument(doc, cfg) {
    if (!doc || !doc.documentElement) return;
    const root = doc.documentElement;
    const merged = { ...DEFAULTS, ...(cfg || {}) };
    const preset = THEMES[merged.theme] || THEMES.dark;

    const opacity = Math.max(0.12, Math.min(0.95, (Number(merged.barGlassOpacity) || 62) / 100));
    const blur = Math.max(0, Math.min(60, Number(merged.barGlassBlur ?? merged.glassBlur) || 24));
    const sat = Math.max(80, Math.min(240, Number(merged.barGlassSaturate) || 155));
    const spec = Math.max(0, Math.min(1, (Number(merged.barGlassSpecular) || 28) / 100));
    const scale = Math.max(85, Math.min(130, Number(merged.textScale) || 100));
    const accentColor = merged.accent || preset.accent;

    root.setAttribute("data-theme", String(merged.theme || "dark"));
    root.dataset.theme = String(merged.theme || "dark");

    root.style.setProperty("--accent", accentColor);
    root.style.setProperty("--lg-bg", preset.surfaceBg);
    root.style.setProperty("--lg-card-rgb", preset.surfaceCard);
    root.style.setProperty("--lg-text", preset.textPrimary);
    root.style.setProperty("--lg-muted", preset.textMuted);
    root.style.setProperty("--bar-opacity", String(opacity));
    root.style.setProperty("--bar-blur", `${blur}px`);
    root.style.setProperty("--glass-blur", `${blur}px`);
    root.style.setProperty("--bar-saturate", `${sat}%`);
    root.style.setProperty("--bar-specular", String(spec));
    root.style.fontSize = `${scale}%`;

    if (doc.body) {
      doc.body.setAttribute("data-theme", String(merged.theme || "dark"));
      doc.body.classList.toggle("no-blur", blur === 0);
      doc.body.classList.toggle("animations-off", merged.animations === false);
    }
  }

  function broadcast(cfg, originWin) {
    const payload = { ...DEFAULTS, ...(cfg || {}) };
    const msg = {
      source: "GLASS_OS",
      type: "SETTINGS_UPDATED",
      payload: { settings: payload }
    };

    const targets = [window];
    try {
      if (window.parent && window.parent !== window) targets.push(window.parent);
    } catch {}
    try {
      if (window.top && window.top !== window && !targets.includes(window.top)) targets.push(window.top);
    } catch {}

    targets.forEach((win) => {
      if (win === originWin) return;
      try { win.postMessage(msg, "*"); } catch {}
      try {
        win.document?.querySelectorAll("iframe").forEach((frame) => {
          try { frame.contentWindow?.postMessage(msg, "*"); } catch {}
        });
      } catch {}
    });
  }

  function applySettings(partialOrFull, options = {}) {
    const current = readStorage();
    const next = { ...current, ...(partialOrFull || {}) };

    if (options.persist !== false) {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {}
    }

    applyToDocument(document, next);
    try {
      if (window.parent && window.parent !== window && window.parent.document) {
        applyToDocument(window.parent.document, next);
      }
    } catch {}
    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        if (frame.contentDocument) applyToDocument(frame.contentDocument, next);
      } catch {}
    });

    listeners.forEach((fn) => {
      try { fn(next); } catch {}
    });

    if (options.broadcast !== false) {
      broadcast(next, options.originWin || null);
    }

    return next;
  }

  function subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  window.LiquidThemeBridge = {
    key: SETTINGS_KEY,
    defaults: DEFAULTS,
    themes: THEMES,
    getSettings: readStorage,
    applySettings,
    subscribe
  };

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.source === "GLASS_OS" && (msg.type === "SETTINGS_UPDATED" || msg.type === "INIT_STATE") && msg.payload?.settings) {
      applySettings(msg.payload.settings, { broadcast: false, originWin: event.source });
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === SETTINGS_KEY && e.newValue) {
      try {
        applySettings(JSON.parse(e.newValue), { broadcast: false });
      } catch {}
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => applySettings(readStorage(), { broadcast: false }));
  } else {
    applySettings(readStorage(), { broadcast: false });
  }
})();
