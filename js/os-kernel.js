const DEFAULT_SETTINGS = {
  brightness: 100,        // 25 - 100 (%)
  glassBlur: 24,          // 0 - 48 (px)
  barGlassOpacity: 62,    // 15 - 92 (%) — wypełnienie pasków i kart
  barGlassBlur: 24,       // 0 - 48 (px) — rozmycie pasków i kart
  barGlassSaturate: 145,  // 100 - 220 (%) — nasycenie szkła na paskach
  barGlassSpecular: 24,   // 0 - 100 (%) — połysk krawędzi Liquid Glass
  animations: true,       // true / false
  hour24: true,           // true / false
  lockOnStart: true,      // true / false
  focusMode: false,       // true / false
  virtualWifi: true,
  virtualBluetooth: false,
  securityType: "none",   // "none" | "pattern" | "pin"
  securitySecret: "",     // np. "0-1-2-5-8" dla wzoru lub "1234" dla PIN
  wallpaper: null         // null | "WallPapers/Tapeta1.png" | "WallPapers/Tapeta2.png" | "WallPapers/Tapeta3.png"
};

class PatternPad {
  constructor(container, { onComplete } = {}) {
    this.container = container;
    this.onComplete = onComplete;
    this.nodes = [];
    this.selected = [];
    this.dragging = false;
    this.pointerPos = null;
    this.build();
  }

  build() {
    this.container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "pattern-box";

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pattern-svg");
    svg.setAttribute("viewBox", "0 0 264 264");
    this.svg = svg;

    const grid = document.createElement("div");
    grid.className = "pattern-grid";

    for (let i = 0; i < 9; i++) {
      const node = document.createElement("div");
      node.className = "pattern-node";
      node.dataset.index = String(i);
      const dot = document.createElement("div");
      dot.className = "pattern-dot";
      node.appendChild(dot);
      grid.appendChild(node);
      this.nodes.push(node);
    }

    box.appendChild(svg);
    box.appendChild(grid);
    this.container.appendChild(box);
    this.box = box;

    box.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      box.setPointerCapture(e.pointerId);
      this.clearState();
      this.dragging = true;
      this.handlePointer(e);
    });

    box.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      this.handlePointer(e);
    });

    const finish = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.pointerPos = null;
      this.drawLines();
      if (this.selected.length > 0 && typeof this.onComplete === "function") {
        this.onComplete(this.selected.join("-"), this.selected.length);
      }
    };

    box.addEventListener("pointerup", finish);
    box.addEventListener("pointercancel", finish);
  }

  getNodeCenter(idx) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    return {
      x: 44 + col * 88,
      y: 44 + row * 88
    };
  }

  getIntermediateNode(a, b) {
    const r1 = Math.floor(a / 3), c1 = a % 3;
    const r2 = Math.floor(b / 3), c2 = b % 3;
    if ((r1 + r2) % 2 === 0 && (c1 + c2) % 2 === 0) {
      const mid = ((r1 + r2) / 2) * 3 + (c1 + c2) / 2;
      if (mid !== a && mid !== b) return mid;
    }
    return null;
  }

  activateNode(idx) {
    if (this.selected.includes(idx)) return;
    if (this.selected.length > 0) {
      const prev = this.selected[this.selected.length - 1];
      const mid = this.getIntermediateNode(prev, idx);
      if (mid !== null && !this.selected.includes(mid)) {
        this.selected.push(mid);
        this.nodes[mid].classList.add("active");
      }
    }
    this.selected.push(idx);
    this.nodes[idx].classList.add("active");
  }

  handlePointer(e) {
    const rect = this.box.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 264;
    const y = ((e.clientY - rect.top) / rect.height) * 264;
    this.pointerPos = { x, y };

    for (let i = 0; i < 9; i++) {
      const c = this.getNodeCenter(i);
      const dist = Math.hypot(x - c.x, y - c.y);
      if (dist <= 28) {
        this.activateNode(i);
      }
    }
    this.drawLines();
  }

  drawLines(isError = false) {
    this.svg.innerHTML = "";
    if (this.selected.length === 0) return;

    const strokeColor = isError ? "#ff453a" : "#0a84ff";
    const points = this.selected.map((idx) => this.getNodeCenter(idx));
    if (this.dragging && this.pointerPos) {
      points.push(this.pointerPos);
    }

    for (let i = 0; i < points.length - 1; i++) {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", String(points[i].x));
      line.setAttribute("y1", String(points[i].y));
      line.setAttribute("x2", String(points[i + 1].x));
      line.setAttribute("y2", String(points[i + 1].y));
      line.setAttribute("stroke", strokeColor);
      line.setAttribute("stroke-width", "5");
      line.setAttribute("stroke-linecap", "round");
      this.svg.appendChild(line);
    }
  }

  showError() {
    this.nodes.forEach((n) => {
      if (n.classList.contains("active")) n.classList.add("error");
    });
    this.drawLines(true);
    setTimeout(() => this.clearState(), 550);
  }

  clearState() {
    this.selected = [];
    this.pointerPos = null;
    this.svg.innerHTML = "";
    this.nodes.forEach((n) => n.classList.remove("active", "error"));
  }
}

class SystemKernel {
  constructor() {
    this.settings = this.loadSettings();
    this.appContexts = this.loadAppContexts();
    this.processes = new Map();
    this.activeAppId = null;
    this.isLocked = Boolean(this.settings.lockOnStart);
    this.isRecentsOpen = false;
    this.batteryState = {
      supported: false,
      level: null,
      charging: false
    };

    this.bindDOM();
    this.bindAppMessages();
    this.applySystemSettings();
    this.renderHomeScreen();
    this.startClock();
    this.initBatteryMonitor();
    this.initNetworkMonitor();
    this.initLockScreenGesture();
    this.initBottomBarGesture();
    this.initEdgeBackGesture();

    if (!this.isLocked) {
      this.lockScreen.classList.add("hidden");
    }
  }

  bindDOM() {
    this.shell = document.getElementById("deviceShell");
    this.wallpaperImage = document.getElementById("wallpaperImage");
    this.brightnessLayer = document.getElementById("brightnessLayer");
    this.statusBar = document.getElementById("statusBar");
    this.statusTime = document.getElementById("statusTime");
    this.batteryPct = document.getElementById("batteryPct");
    this.batteryFill = document.getElementById("batteryFill");

    this.lockScreen = document.getElementById("lockScreen");
    this.lockMainStage = document.getElementById("lockMainStage");
    this.lockAuthStage = document.getElementById("lockAuthStage");
    this.lockAuthTitle = document.getElementById("lockAuthTitle");
    this.lockAuthSubtitle = document.getElementById("lockAuthSubtitle");
    this.lockAuthBody = document.getElementById("lockAuthBody");
    this.lockAuthCancel = document.getElementById("lockAuthCancel");
    this.lockClock = document.getElementById("lockClock");
    this.lockDate = document.getElementById("lockDate");
    this.lockStatusPill = document.getElementById("lockStatusPill");

    this.homeScreen = document.getElementById("homeScreen");
    this.appGrid = document.getElementById("appGrid");
    this.processesLayer = document.getElementById("processesLayer");

    this.recentsScreen = document.getElementById("recentsScreen");
    this.recentsList = document.getElementById("recentsList");
    this.recentsEmpty = document.getElementById("recentsEmpty");
    this.clearAllRecentsBtn = document.getElementById("clearAllRecents");

    this.gestureBarZone = document.getElementById("gestureBarZone");
    this.gestureBarIndicator = document.getElementById("gestureBarIndicator");

    this.clearAllRecentsBtn.addEventListener("click", () => this.terminateAllProcesses());
    this.lockAuthCancel.addEventListener("click", () => this.hideLockAuth());
  }

  loadAppContexts() {
    try {
      const raw = localStorage.getItem("glassos_app_contexts_v1");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  saveAppContext(appId, patch) {
    if (!appId) return;
    const prev = this.appContexts[appId] || { view: "menu", label: "Menu", updatedAt: "" };
    this.appContexts[appId] = {
      ...prev,
      ...patch,
      updatedAt: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
    };
    try {
      localStorage.setItem("glassos_app_contexts_v1", JSON.stringify(this.appContexts));
    } catch {
      // ignoruj
    }
  }

  captureContextFromEvent(event, data) {
    let matchedAppId = data?.appId || null;
    if (!matchedAppId && event.source) {
      for (const [id, proc] of this.processes.entries()) {
        if (proc.element.querySelector("iframe")?.contentWindow === event.source) {
          matchedAppId = id;
          break;
        }
      }
    }
    if (!matchedAppId) return;

    const payload = data?.payload || data || {};
    const view = payload.view || payload.route || payload.screen || payload.tab || payload.section || "menu";
    const label =
      payload.label ||
      payload.title ||
      (view === "menu" ? "Menu główne" : String(view));

    this.saveAppContext(matchedAppId, { view, label });
    const proc = this.processes.get(matchedAppId);
    if (proc) {
      proc.currentContext = { view, label };
      const titleEl = proc.element.querySelector(".floating-title");
      if (titleEl) {
        titleEl.textContent = `${proc.config.name} · ${label}`;
      }
    }
  }

  bindAppMessages() {
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data) return;

      if (
        data.type === "CONTEXT_CHANGED" ||
        data.type === "ROUTE_CHANGED" ||
        data.type === "VIEW_CHANGED" ||
        data.type === "APP_STATE_CHANGED"
      ) {
        this.captureContextFromEvent(event, data);
      }

      if (data.source !== "SETTINGS_APP") return;

      if (data.type === "UPDATE_SETTINGS") {
        this.saveSettings(data.payload);
      } else if (data.type === "RESET_SETTINGS") {
        this.resetSettings();
      } else if (data.type === "REQUEST_STATE") {
        this.broadcastToApps("INIT_STATE", this.getSystemSnapshot());
      }
    });
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem("glassos_settings_v1");
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    try {
      localStorage.setItem("glassos_settings_v1", JSON.stringify(this.settings));
    } catch {
      // brak dostępu do localStorage
    }
    this.applySystemSettings();
    this.updateClockDisplay();
    this.broadcastToApps("SETTINGS_UPDATED", this.getSystemSnapshot());
  }

  resetSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    try {
      localStorage.removeItem("glassos_settings_v1");
    } catch {
      // ignoruj
    }
    this.applySystemSettings();
    this.updateClockDisplay();
    this.broadcastToApps("SETTINGS_UPDATED", this.getSystemSnapshot());
  }

  applyWallpaper() {
    if (!this.wallpaperImage) return;
    const allowed = [
      "WallPapers/Tapeta1.png",
      "WallPapers/Tapeta2.png",
      "WallPapers/Tapeta3.png"
    ];
    const target = this.settings.wallpaper;

    if (!target || !allowed.includes(target)) {
      this.wallpaperImage.classList.remove("visible");
      this.wallpaperImage.removeAttribute("src");
      return;
    }

    const probe = new Image();
    probe.onload = () => {
      if (this.settings.wallpaper === target) {
        this.wallpaperImage.src = target;
        this.wallpaperImage.classList.add("visible");
      }
    };
    probe.onerror = () => {
      this.wallpaperImage.classList.remove("visible");
      this.wallpaperImage.removeAttribute("src");
    };
    probe.src = target;
  }

  applySystemSettings() {
    this.applyWallpaper();

    const brightness = Math.max(25, Math.min(100, Number(this.settings.brightness) || 100));
    const overlayOpacity = (100 - brightness) / 108;
    this.brightnessLayer.style.opacity = overlayOpacity.toFixed(3);

    const barOpacity = Math.max(15, Math.min(92, Number(this.settings.barGlassOpacity) ?? 62)) / 100;
    const barBlur = Math.max(0, Math.min(48, Number(this.settings.barGlassBlur ?? this.settings.glassBlur) ?? 24));
    const barSaturate = Math.max(100, Math.min(220, Number(this.settings.barGlassSaturate) ?? 145));
    const barSpecular = Math.max(0, Math.min(100, Number(this.settings.barGlassSpecular) ?? 24)) / 100;

    document.documentElement.style.setProperty("--bar-opacity", String(barOpacity));
    document.documentElement.style.setProperty("--bar-blur", `${barBlur}px`);
    document.documentElement.style.setProperty("--bar-saturate", `${barSaturate}%`);
    document.documentElement.style.setProperty("--bar-specular", String(barSpecular));
    document.documentElement.style.setProperty("--glass-blur", `${barBlur}px`);

    this.shell.classList.toggle("no-blur", barBlur === 0);
    this.shell.classList.toggle("no-animations", !this.settings.animations);

    if (this.lockStatusPill) {
      const secSuffix =
        this.settings.securityType === "pattern"
          ? " · Wzór"
          : this.settings.securityType === "pin"
          ? " · PIN"
          : "";
      this.lockStatusPill.textContent = this.settings.focusMode
        ? `Tryb skupienia${secSuffix} · Przesuń w górę`
        : `Przesuń w górę, aby odblokować${secSuffix}`;
    }
  }

  getNetworkSnapshot() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    return {
      online: Boolean(navigator.onLine),
      effectiveType: conn && conn.effectiveType ? conn.effectiveType : null,
      downlink: conn && typeof conn.downlink === "number" ? conn.downlink : null
    };
  }

  getSystemSnapshot() {
    return {
      settings: { ...this.settings },
      battery: { ...this.batteryState },
      network: this.getNetworkSnapshot(),
      appContexts: { ...this.appContexts },
      runningApps: Array.from(this.processes.values()).map((p) => ({
        id: p.config.id,
        name: p.config.name,
        openedAt: p.openedAt,
        floating: Boolean(p.isFloating),
        context: p.currentContext || this.appContexts[p.config.id] || { view: "menu", label: "Menu" }
      })),
      activeAppId: this.activeAppId
    };
  }

  broadcastToApps(type, payload) {
    this.processes.forEach((proc) => {
      const win = proc.element.querySelector("iframe")?.contentWindow;
      if (win) {
        win.postMessage({ source: "GLASS_OS", type, payload }, "*");
      }
    });
  }

  startClock() {
    this.updateClockDisplay();
    setInterval(() => this.updateClockDisplay(), 1000);
  }

  updateClockDisplay() {
    const now = new Date();
    const formattedTime = now.toLocaleTimeString("pl-PL", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: !this.settings.hour24
    });
    const formattedDate = now.toLocaleDateString("pl-PL", {
      weekday: "long",
      day: "numeric",
      month: "long"
    });

    this.statusTime.textContent = formattedTime;
    this.lockClock.textContent = formattedTime;
    this.lockDate.textContent = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  }

  async initBatteryMonitor() {
    if (typeof navigator.getBattery !== "function") {
      this.renderBatteryUnavailable();
      return;
    }

    try {
      const battery = await navigator.getBattery();
      this.batteryState.supported = true;

      const syncBattery = () => {
        this.batteryState.level = Math.round(battery.level * 100);
        this.batteryState.charging = Boolean(battery.charging);
        this.renderBattery();
        this.broadcastToApps("BATTERY_UPDATED", { ...this.batteryState });
      };

      syncBattery();
      battery.addEventListener("levelchange", syncBattery);
      battery.addEventListener("chargingchange", syncBattery);
    } catch {
      this.renderBatteryUnavailable();
    }
  }

  renderBatteryUnavailable() {
    this.batteryState = { supported: false, level: null, charging: false };
    this.batteryPct.textContent = "—";
    this.batteryFill.style.width = "0%";
    this.batteryFill.classList.remove("low");
  }

  renderBattery() {
    if (!this.batteryState.supported || this.batteryState.level === null) {
      this.renderBatteryUnavailable();
      return;
    }
    const pct = this.batteryState.level;
    this.batteryPct.textContent = `${pct}%`;
    this.batteryFill.style.width = `${Math.max(4, pct)}%`;
    this.batteryFill.classList.toggle("low", pct <= 20 && !this.batteryState.charging);
  }

  initNetworkMonitor() {
    const emitNet = () => this.broadcastToApps("NETWORK_UPDATED", this.getNetworkSnapshot());
    window.addEventListener("online", emitNet);
    window.addEventListener("offline", emitNet);
  }

  renderHomeScreen() {
    this.appGrid.innerHTML = "";
    APPS_REGISTRY.forEach((app) => {
      const tile = document.createElement("div");
      tile.className = "app-tile";
      tile.innerHTML = `
        <div class="app-tile-icon">${app.iconSvg || ""}</div>
        <span class="app-tile-label">${app.name}</span>
      `;
      tile.addEventListener("click", () => this.launchApp(app.id));
      this.appGrid.appendChild(tile);
    });
  }

  completeUnlock() {
    this.isLocked = false;
    this.hideLockAuth();
    this.lockScreen.style.transform = "";
    this.lockScreen.classList.add("hidden");
  }

  showLockAuth() {
    this.lockScreen.style.transform = "translateY(0px)";
    this.lockMainStage.classList.add("hidden");
    this.lockAuthStage.classList.remove("hidden");
    this.lockAuthSubtitle.classList.remove("error");
    this.lockAuthBody.innerHTML = "";

    if (this.settings.securityType === "pattern") {
      this.lockAuthTitle.textContent = "Narysuj wzór";
      this.lockAuthSubtitle.textContent = "Przesuń palcem po punktach";

      const pad = new PatternPad(this.lockAuthBody, {
        onComplete: (seq) => {
          if (seq === this.settings.securitySecret) {
            this.completeUnlock();
          } else {
            this.lockAuthSubtitle.textContent = "Nieprawidłowy wzór";
            this.lockAuthSubtitle.classList.add("error");
            pad.showError();
          }
        }
      });
    } else if (this.settings.securityType === "pin") {
      this.lockAuthTitle.textContent = "Wprowadź PIN";
      this.lockAuthSubtitle.textContent = "4 cyfry";
      this.renderPinPad(this.lockAuthBody, (entered) => {
        if (entered === this.settings.securitySecret) {
          this.completeUnlock();
          return true;
        }
        this.lockAuthSubtitle.textContent = "Nieprawidłowy PIN";
        this.lockAuthSubtitle.classList.add("error");
        return false;
      });
    }
  }

  hideLockAuth() {
    this.lockAuthStage.classList.add("hidden");
    this.lockMainStage.classList.remove("hidden");
    this.lockAuthBody.innerHTML = "";
  }

  renderPinPad(container, onVerify) {
    let buffer = "";
    const dotsWrap = document.createElement("div");
    dotsWrap.className = "pin-dots";
    const dots = [];
    for (let i = 0; i < 4; i++) {
      const d = document.createElement("div");
      d.className = "pin-dot";
      dotsWrap.appendChild(d);
      dots.push(d);
    }

    const keypad = document.createElement("div");
    keypad.className = "pin-keypad";
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

    const updateDots = () => {
      dots.forEach((d, idx) => d.classList.toggle("filled", idx < buffer.length));
    };

    keys.forEach((k) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = k === "" ? "pin-key empty" : "pin-key";
      btn.textContent = k;
      btn.addEventListener("click", () => {
        if (k === "⌫") {
          buffer = buffer.slice(0, -1);
          updateDots();
          return;
        }
        if (buffer.length >= 4) return;
        buffer += k;
        updateDots();
        if (buffer.length === 4) {
          const ok = onVerify(buffer);
          if (!ok) {
            setTimeout(() => {
              buffer = "";
              updateDots();
            }, 250);
          }
        }
      });
      keypad.appendChild(btn);
    });

    container.appendChild(dotsWrap);
    container.appendChild(keypad);
  }

  initLockScreenGesture() {
    let startY = 0;
    let deltaY = 0;
    let active = false;

    this.lockMainStage.addEventListener("pointerdown", (e) => {
      if (!this.isLocked) return;
      active = true;
      startY = e.clientY;
      deltaY = 0;
      this.lockScreen.style.transition = "none";
    });

    window.addEventListener("pointermove", (e) => {
      if (!active || !this.isLocked) return;
      deltaY = Math.min(0, e.clientY - startY);
      this.lockScreen.style.transform = `translateY(${deltaY}px)`;
    });

    window.addEventListener("pointerup", () => {
      if (!active || !this.isLocked) return;
      active = false;
      this.lockScreen.style.transition = "";
      if (deltaY < -110) {
        if (this.settings.securityType !== "none" && this.settings.securitySecret) {
          this.showLockAuth();
        } else {
          this.completeUnlock();
        }
      } else {
        this.lockScreen.style.transform = "translateY(0px)";
      }
      deltaY = 0;
    });
  }

  resetWindowTransform(winEl) {
    if (!winEl) return;
    winEl.classList.remove("dragging-gesture");
    winEl.style.transform = "";
    winEl.style.borderRadius = "";
  }

  // Przełącza aplikację w pływające okno, zachowując ją żywą w tle i zapisując jej kontekst
  enableFloatingWindow(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;
    const ctx = proc.currentContext || this.appContexts[appId] || { view: "menu", label: "Menu" };
    this.saveAppContext(appId, ctx);

    const winEl = proc.element;
    proc.isFloating = true;
    this.resetWindowTransform(winEl);
    winEl.classList.remove("active");
    winEl.classList.add("floating-window");
    winEl.style.left = "36px";
    winEl.style.top = "72px";

    const titleEl = winEl.querySelector(".floating-title");
    if (titleEl) {
      titleEl.textContent = `${proc.config.name} · ${ctx.label}`;
    }

    const iframeWin = winEl.querySelector("iframe")?.contentWindow;
    iframeWin?.postMessage(
      { source: "GLASS_OS", type: "FLOATING_MODE_ENTERED", payload: { appId, context: ctx } },
      "*"
    );

    this.activeAppId = null;
    this.homeScreen.classList.remove("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  // Przywraca aplikację na pełny ekran z zapisanym miejscem/widokiem (bez ubijania procesu w tle)
  restoreFullscreenWindow(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;
    const ctx = proc.currentContext || this.appContexts[appId] || { view: "menu", label: "Menu" };
    this.saveAppContext(appId, ctx);

    const winEl = proc.element;
    proc.isFloating = false;
    winEl.classList.remove("floating-window");
    winEl.style.left = "";
    winEl.style.top = "";
    this.resetWindowTransform(winEl);
    winEl.classList.add("active");

    const iframeWin = winEl.querySelector("iframe")?.contentWindow;
    iframeWin?.postMessage(
      { source: "GLASS_OS", type: "RESTORE_CONTEXT", payload: { appId, context: ctx } },
      "*"
    );

    this.activeAppId = appId;
    this.homeScreen.classList.add("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  attachFloatingHandle(proc) {
    const { config, element: winEl } = proc;
    const ctx = proc.currentContext || this.appContexts[config.id] || { view: "menu", label: "Menu" };
    const handle = document.createElement("div");
    handle.className = "floating-handle";
    handle.innerHTML = `
      <span class="floating-title">${config.name} · ${ctx.label}</span>
      <span class="floating-pill"></span>
      <span class="floating-actions">
        <button type="button" class="floating-btn" title="Otwórz na pełnym ekranie">⤢</button>
        <button type="button" class="floating-btn" title="Zamknij">×</button>
      </span>
    `;

    const [expandBtn, closeBtn] = handle.querySelectorAll(".floating-btn");
    expandBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.restoreFullscreenWindow(config.id);
    });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.terminateProcess(config.id);
    });

    let dragStartX = 0;
    let dragStartY = 0;
    let origLeft = 36;
    let origTop = 72;
    let moving = false;

    handle.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".floating-btn")) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      moving = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      origLeft = parseFloat(winEl.style.left) || 36;
      origTop = parseFloat(winEl.style.top) || 72;
    });

    handle.addEventListener("pointermove", (e) => {
      if (!moving) return;
      const shellRect = this.shell.getBoundingClientRect();
      const maxX = Math.max(8, shellRect.width - winEl.offsetWidth - 8);
      const maxY = Math.max(48, shellRect.height - winEl.offsetHeight - 42);
      const nextLeft = Math.max(8, Math.min(maxX, origLeft + (e.clientX - dragStartX)));
      const nextTop = Math.max(48, Math.min(maxY, origTop + (e.clientY - dragStartY)));
      winEl.style.left = `${nextLeft}px`;
      winEl.style.top = `${nextTop}px`;
    });

    const stopMove = () => {
      moving = false;
    };
    handle.addEventListener("pointerup", stopMove);
    handle.addEventListener("pointercancel", stopMove);

    winEl.insertBefore(handle, winEl.firstChild);
  }

  launchApp(appId) {
    if (this.isLocked) return;
    const config = APPS_REGISTRY.find((item) => item.id === appId);
    if (!config) return;

    this.closeRecents();

    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      const prevProc = this.processes.get(this.activeAppId);
      const prevCtx = prevProc.currentContext || this.appContexts[this.activeAppId] || { view: "menu", label: "Menu" };
      this.saveAppContext(this.activeAppId, prevCtx);
      prevProc.element.classList.remove("active");
      this.resetWindowTransform(prevProc.element);
    }

    const savedCtx = this.appContexts[appId] || { view: "menu", label: "Menu" };

    if (!this.processes.has(appId)) {
      const winEl = document.createElement("div");
      winEl.className = "process-window";
      winEl.dataset.appId = appId;

      const iframe = document.createElement("iframe");
      iframe.src = config.entry;
      iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      iframe.addEventListener("load", () => {
        iframe.contentWindow?.postMessage(
          {
            source: "GLASS_OS",
            type: "INIT_STATE",
            payload: {
              ...this.getSystemSnapshot(),
              restoredContext: savedCtx
            }
          },
          "*"
        );
      });

      winEl.appendChild(iframe);
      this.processesLayer.appendChild(winEl);

      const proc = {
        config,
        element: winEl,
        openedAt: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }),
        isFloating: false,
        currentContext: savedCtx
      };
      this.attachFloatingHandle(proc);
      this.processes.set(appId, proc);
    }

    const target = this.processes.get(appId);
    target.currentContext = savedCtx;
    if (target.isFloating) {
      this.restoreFullscreenWindow(appId);
      return;
    }

    target.element.querySelector("iframe")?.contentWindow?.postMessage(
      { source: "GLASS_OS", type: "RESTORE_CONTEXT", payload: { appId, context: savedCtx } },
      "*"
    );

    this.resetWindowTransform(target.element);
    requestAnimationFrame(() => {
      target.element.classList.add("active");
    });

    this.activeAppId = appId;
    this.homeScreen.classList.add("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  // Szybki ruch w górę: zapisuje aktualne miejsce (np. menu) i chowa aplikację na pulpit (proces zostaje żywy w tle)
  returnHome() {
    this.closeRecents();
    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      const proc = this.processes.get(this.activeAppId);
      const ctx = proc.currentContext || this.appContexts[this.activeAppId] || { view: "menu", label: "Menu" };
      this.saveAppContext(this.activeAppId, ctx);

      proc.element.querySelector("iframe")?.contentWindow?.postMessage(
        { source: "GLASS_OS", type: "BACKGROUND_SAVED", payload: { appId: this.activeAppId, context: ctx } },
        "*"
      );

      proc.isFloating = false;
      proc.element.classList.remove("active", "floating-window");
      proc.element.style.left = "";
      proc.element.style.top = "";
      this.resetWindowTransform(proc.element);
    }
    this.activeAppId = null;
    this.homeScreen.classList.remove("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  terminateProcess(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;
    proc.element.remove();
    this.processes.delete(appId);

    if (this.activeAppId === appId) {
      this.activeAppId = null;
      this.homeScreen.classList.remove("dimmed");
    }

    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
    if (this.isRecentsOpen) {
      this.renderRecents();
    }
  }

  terminateAllProcesses() {
    Array.from(this.processes.keys()).forEach((id) => this.terminateProcess(id));
  }

  openRecents() {
    if (this.isLocked) return;
    this.isRecentsOpen = true;
    this.homeScreen.classList.add("dimmed");
    this.renderRecents();
    this.recentsScreen.classList.add("open");
  }

  closeRecents() {
    this.isRecentsOpen = false;
    this.recentsScreen.classList.remove("open");
    if (!this.activeAppId) {
      this.homeScreen.classList.remove("dimmed");
    }
  }

  renderRecents() {
    this.recentsList.innerHTML = "";
    const list = Array.from(this.processes.values());

    if (list.length === 0) {
      this.recentsEmpty.style.display = "flex";
      return;
    }

    this.recentsEmpty.style.display = "none";

    list.forEach(({ config, openedAt, currentContext }) => {
      const ctx = currentContext || this.appContexts[config.id] || { view: "menu", label: "Menu" };
      const card = document.createElement("div");
      card.className = "recent-card";
      card.innerHTML = `
        <div class="recent-card-head">
          <span class="recent-card-name">${config.name}</span>
          <button type="button" class="recent-kill-btn" aria-label="Zamknij ${config.name}">×</button>
        </div>
        <div class="recent-card-body">
          <div>Widok: <strong>${ctx.label}</strong></div>
          <div>Uruchomiono: ${openedAt}</div>
          <div>W tle · Przesuń w górę, aby zamknąć</div>
        </div>
        <div class="recent-card-foot">Kliknij, aby wrócić w to samo miejsce</div>
      `;

      card.addEventListener("click", (e) => {
        if (e.target.closest(".recent-kill-btn")) return;
        this.launchApp(config.id);
      });

      card.querySelector(".recent-kill-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        this.terminateProcess(config.id);
      });

      let cStartY = 0;
      let cDeltaY = 0;
      let cDragging = false;

      card.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".recent-kill-btn")) return;
        e.stopPropagation();
        card.setPointerCapture(e.pointerId);
        cDragging = true;
        cStartY = e.clientY;
        cDeltaY = 0;
        card.style.transition = "none";
      });

      card.addEventListener("pointermove", (e) => {
        if (!cDragging) return;
        cDeltaY = Math.min(0, e.clientY - cStartY);
        card.style.transform = `translateY(${cDeltaY}px)`;
        card.style.opacity = String(Math.max(0.2, 1 + cDeltaY / 220));
      });

      const finishCardDrag = () => {
        if (!cDragging) return;
        cDragging = false;
        card.style.transition = "";
        if (cDeltaY < -95) {
          this.terminateProcess(config.id);
        } else {
          card.style.transform = "";
          card.style.opacity = "";
        }
        cDeltaY = 0;
      };

      card.addEventListener("pointerup", finishCardDrag);
      card.addEventListener("pointercancel", finishCardDrag);

      this.recentsList.appendChild(card);
    });
  }

  // Dolny pasek gestów stoi nieruchomo w miejscu.
  // Szybki ruch w górę (< 260 ms) -> chowa/zamyka aplikację na pulpit i zapisuje miejsce (np. menu).
  // Dłuższe przytrzymanie (>= 260 ms) i przeciągnięcie w górę -> po puszczeniu przełącza w pływające okno.
  initBottomBarGesture() {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let currentX = 0;
    let currentY = 0;
    let tracking = false;
    let longHoldReady = false;
    let holdTimer = null;

    const getActiveWin = () =>
      this.activeAppId && this.processes.has(this.activeAppId)
        ? this.processes.get(this.activeAppId).element
        : null;

    const resetBar = () => {
      tracking = false;
      longHoldReady = false;
      clearTimeout(holdTimer);
    };

    const snapBackActiveWin = (winEl) => {
      if (!winEl) return;
      winEl.classList.remove("dragging-gesture");
      winEl.style.transform = "translate3d(0, 0, 0) scale(1) rotate(0deg)";
      winEl.style.borderRadius = "0px";
      setTimeout(() => {
        if (!winEl.classList.contains("dragging-gesture")) {
          winEl.style.transform = "";
          winEl.style.borderRadius = "";
        }
      }, 240);
    };

    this.gestureBarZone.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      e.preventDefault();
      this.gestureBarZone.setPointerCapture(e.pointerId);
      tracking = true;
      longHoldReady = false;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
      currentX = e.clientX;
      currentY = e.clientY;
      clearTimeout(holdTimer);

      const winEl = getActiveWin();
      if (winEl && !this.isRecentsOpen) {
        winEl.classList.add("dragging-gesture");
      }

      holdTimer = setTimeout(() => {
        if (tracking) {
          longHoldReady = true;
        }
      }, 260);
    });

    this.gestureBarZone.addEventListener("pointermove", (e) => {
      if (!tracking) return;
      currentX = e.clientX;
      currentY = e.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;
      const upwardTravel = Math.max(0, -dy);
      const progress = Math.min(1, upwardTravel / 180);

      const winEl = getActiveWin();
      if (winEl && !this.isRecentsOpen) {
        const scale = Math.max(0.54, 1 - progress * 0.36);
        const radius = Math.round(progress * 38);
        const tiltDeg = Math.max(-12, Math.min(12, dx * 0.045));
        winEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale.toFixed(3)}) rotate(${tiltDeg.toFixed(2)}deg)`;
        winEl.style.borderRadius = `${radius}px`;
      }
    });

    const handleRelease = () => {
      if (!tracking) return;
      const totalDx = currentX - startX;
      const totalDy = currentY - startY;
      const elapsed = performance.now() - startTime;
      const winEl = getActiveWin();

      if (totalDy < -45) {
        const isLongHold = longHoldReady || elapsed >= 260;
        if (isLongHold && this.activeAppId && !this.isRecentsOpen) {
          this.enableFloatingWindow(this.activeAppId);
        } else {
          this.resetWindowTransform(winEl);
          this.returnHome();
        }
      } else {
        snapBackActiveWin(winEl);
        if (this.isRecentsOpen && Math.hypot(totalDx, totalDy) < 12) {
          this.closeRecents();
        }
      }

      resetBar();
    };

    this.gestureBarZone.addEventListener("pointerup", handleRelease);
    this.gestureBarZone.addEventListener("pointercancel", handleRelease);
  }

  initEdgeBackGesture() {
    let edgeStartX = 0;
    let trackingEdge = false;

    this.shell.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      const rect = this.shell.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      if (relX <= 20 || relX >= rect.width - 20) {
        trackingEdge = true;
        edgeStartX = e.clientX;
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!trackingEdge) return;
      trackingEdge = false;
      if (Math.abs(e.clientX - edgeStartX) > 65) {
        if (this.isRecentsOpen) {
          this.closeRecents();
        } else if (this.activeAppId) {
          this.broadcastToApps("BACK_GESTURE", {});
        }
      }
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.glassOS = new SystemKernel();
});
