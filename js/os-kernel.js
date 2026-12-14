const DEFAULT_SETTINGS = {
  brightness: 100,        // 25 - 100 (%)
  glassBlur: 24,          // 0 - 48 (px)
  barGlassOpacity: 64,    // 15 - 92 (%)
  barGlassBlur: 24,       // 0 - 48 (px)
  barGlassSaturate: 150,  // 100 - 220 (%)
  barGlassSpecular: 24,   // 0 - 100 (%)
  animations: true,       // true / false
  hour24: true,           // true / false
  lockOnStart: true,      // true / false
  focusMode: false,       // true / false
  virtualWifi: true,
  virtualBluetooth: false,
  securityType: "none",   // "none" | "pattern" | "pin"
  securitySecret: "",     // np. "0-1-2-5-8" dla wzoru lub "1234" dla PIN
  wallpaper: null         // null | "WallPapers/Tapeta1.png" .. "WallPapers/Tapeta6.png"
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
    setTimeout(() => this.clearState(), 700);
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
    this.cardSnapshots = new Map();
    this.processes = new Map();
    this.openOrder = [];
    this.activeAppId = null;
    this.isLocked = Boolean(this.settings.lockOnStart);
    this.isRecentsOpen = false;
    this.batteryState = {
      supported: false,
      level: null,
      charging: null,
      chargingTime: null,
      dischargingTime: null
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
    this.initRecentsSlideDownGesture();

    if (!this.isLocked && this.lockScreen) {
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

    this.enhanceRecentsUI();

    if (this.clearAllRecentsBtn) {
      this.clearAllRecentsBtn.addEventListener("click", () => this.terminateAllProcesses());
    }
    if (this.lockAuthCancel) {
      this.lockAuthCancel.addEventListener("click", () => this.hideLockAuth());
    }
  }

  enhanceRecentsUI() {
    if (!this.recentsScreen || this.recentsScreen.dataset.switcherV26 === "12") return;
    this.recentsScreen.dataset.switcherV26 = "12";

    this.recentsScreen.innerHTML = `<div class="switcher-backdrop-tint"></div>`;

    const iconStrip = document.createElement("div");
    iconStrip.className = "switcher-icon-strip";
    iconStrip.id = "switcherIconStrip";

    const stage = document.createElement("div");
    stage.className = "switcher-stage";

    if (!this.recentsList) {
      this.recentsList = document.createElement("div");
      this.recentsList.id = "recentsList";
      this.recentsList.className = "recents-list switcher-track";
    }
    if (!this.recentsEmpty) {
      this.recentsEmpty = document.createElement("div");
      this.recentsEmpty.id = "recentsEmpty";
      this.recentsEmpty.className = "recents-empty switcher-empty";
    }

    stage.appendChild(this.recentsList);
    stage.appendChild(this.recentsEmpty);

    this.recentsScreen.appendChild(iconStrip);
    this.recentsScreen.appendChild(stage);

    this.switcherIconStrip = iconStrip;
  }

  isSwitcherVisuallyOpen() {
    if (!this.recentsScreen) return false;
    return Boolean(this.isRecentsOpen || this.recentsScreen.classList.contains("open"));
  }

  initRecentsSlideDownGesture() {
    if (!this.recentsScreen) return;
    let startX = 0;
    let startY = 0;
    let deltaX = 0;
    let deltaY = 0;
    let dragging = false;
    let activePointerId = null;

    const resetInlineSlide = () => {
      this.recentsScreen.classList.remove("sliding-down");
      this.recentsScreen.style.transform = "";
      this.recentsScreen.style.opacity = "";
    };

    this.recentsScreen.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.isSwitcherVisuallyOpen() || dragging) return;
        if (e.target.closest(".switcher-close-btn")) return;
        activePointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        deltaX = 0;
        deltaY = 0;
        dragging = false;
      },
      true
    );

    window.addEventListener(
      "pointermove",
      (e) => {
        if (activePointerId === null || e.pointerId !== activePointerId) return;
        if (!this.isSwitcherVisuallyOpen()) return;

        deltaX = e.clientX - startX;
        deltaY = e.clientY - startY;

        if (!dragging && deltaY > 8 && Math.abs(deltaY) >= Math.abs(deltaX)) {
          dragging = true;
          this.recentsScreen.classList.add("sliding-down");
        }

        if (dragging) {
          const down = Math.max(0, deltaY);
          const opacity = Math.max(0.15, 1 - down / 200);
          this.recentsScreen.style.transform = `translate3d(0, ${down}px, 0)`;
          this.recentsScreen.style.opacity = String(opacity.toFixed(3));
        }
      },
      true
    );

    const finishSlide = (e) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      const wasDragging = dragging;
      const finalDeltaY = deltaY;

      dragging = false;
      activePointerId = null;
      startX = 0;
      startY = 0;
      deltaX = 0;
      deltaY = 0;

      if (!wasDragging) return;

      resetInlineSlide();
      if (finalDeltaY > 35) {
        this.closeRecents();
      }
    };

    window.addEventListener("pointerup", finishSlide, true);
    window.addEventListener("pointercancel", finishSlide, true);
  }

  buildLivePreviewElement(proc) {
    const viewport = document.createElement("div");
    viewport.className = "switcher-live-viewport";

    const clone = document.createElement("div");
    clone.className = "switcher-live-clone";
    clone.style.background = "#000000";

    const cardWidth = 304;
    const cardHeight = Math.min(window.innerHeight * 0.62, 510);
    const scale = Math.max(cardWidth / 390, cardHeight / 844);
    clone.style.transform = `scale(${scale.toFixed(4)})`;

    let clonedContent = false;
    try {
      const iframe = proc.element.querySelector("iframe");
      const doc = iframe?.contentDocument;
      if (doc && doc.body) {
        const cloneStyles = Array.from(doc.querySelectorAll("style"))
          .map((s) => `<style>${s.textContent}</style>`)
          .join("");
        const bodyClone = doc.body.cloneNode(true);
        bodyClone.querySelectorAll("script").forEach((s) => s.remove());
        clone.innerHTML = `${cloneStyles}<div style="position:relative;width:390px;height:844px;overflow:hidden;background:#000000;">${bodyClone.innerHTML}</div>`;
        clonedContent = true;
      }
    } catch {
      clonedContent = false;
    }

    if (!clonedContent) {
      clone.innerHTML = `
        <div style="width:390px;height:844px;padding:64px 24px 32px;background:#000000;display:flex;flex-direction:column;gap:16px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;color:${proc.config.accent || "#0a84ff"};">${proc.config.iconSvg || ""}</span>
            <span style="font-size:28px;font-weight:700;letter-spacing:-0.5px;">${proc.config.name}</span>
          </div>
          <div style="font-size:14px;color:rgba(245,247,250,0.55);">Sesja uruchomiona o ${proc.openedAt}</div>
        </div>
      `;
    }

    const sheen = document.createElement("div");
    sheen.className = "switcher-glass-sheen";

    viewport.appendChild(clone);
    viewport.appendChild(sheen);
    return viewport;
  }

  captureSingleAppSnapshot() {
    return null;
  }

  captureWindowSnapshots() {}

  bindAppMessages() {
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data) return;

      if (data.source === "SETTINGS_APP") {
        if (data.type === "UPDATE_SETTINGS") {
          this.saveSettings(data.payload);
        } else if (data.type === "RESET_SETTINGS") {
          this.resetSettings();
        } else if (data.type === "REQUEST_STATE") {
          this.broadcastToApps("INIT_STATE", this.getSystemSnapshot());
        }
      } else if (data.source === "NOTES_APP" && data.type === "REQUEST_HOME") {
        this.returnHome();
      } else if (data.source === "CC_BRIDGE") {
        if (data.type === "OPEN_APP" && data.appId) {
          this.launchApp(data.appId);
        } else if (data.type === "OPEN_RECENTS") {
          this.openRecents();
        } else if (data.type === "GO_HOME") {
          this.returnHome();
        } else if (data.type === "CLOSE_ALL_APPS") {
          this.terminateAllProcesses();
          this.returnHome();
        }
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
      // ignoruj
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
      "WallPapers/Tapeta3.png",
      "WallPapers/Tapeta4.png",
      "WallPapers/Tapeta5.png",
      "WallPapers/Tapeta6.png"
    ];
    const raw = this.settings.wallpaper;
    const target = typeof raw === "string" ? raw.replace(/^(\.\.\/)+/, "") : null;

    if (!target || !allowed.includes(target)) {
      this.wallpaperImage.classList.remove("visible");
      this.wallpaperImage.style.opacity = "0";
      this.wallpaperImage.removeAttribute("src");
      return;
    }

    const probe = new Image();
    probe.onload = () => {
      if (this.settings.wallpaper === raw) {
        this.wallpaperImage.src = target;
        this.wallpaperImage.classList.add("visible");
        this.wallpaperImage.style.opacity = "1";
      }
    };
    probe.onerror = () => {
      this.wallpaperImage.classList.remove("visible");
      this.wallpaperImage.style.opacity = "0";
      this.wallpaperImage.removeAttribute("src");
    };
    probe.src = target;
  }

  applySystemSettings() {
    this.applyWallpaper();

    const brightness = Math.max(25, Math.min(100, Number(this.settings.brightness) || 100));
    const overlayOpacity = (100 - brightness) / 108;
    if (this.brightnessLayer) {
      this.brightnessLayer.style.opacity = overlayOpacity.toFixed(3);
    }

    const barOpacity = Math.max(15, Math.min(92, Number(this.settings.barGlassOpacity) ?? 64)) / 100;
    const barBlur = Math.max(0, Math.min(48, Number(this.settings.barGlassBlur ?? this.settings.glassBlur) ?? 24));
    const barSaturate = Math.max(100, Math.min(220, Number(this.settings.barGlassSaturate) ?? 150));
    const barSpecular = Math.max(0, Math.min(100, Number(this.settings.barGlassSpecular) ?? 24)) / 100;

    document.documentElement.style.setProperty("--bar-opacity", String(barOpacity));
    document.documentElement.style.setProperty("--bar-blur", `${barBlur}px`);
    document.documentElement.style.setProperty("--bar-saturate", `${barSaturate}%`);
    document.documentElement.style.setProperty("--bar-specular", String(barSpecular));
    document.documentElement.style.setProperty("--glass-blur", `${barBlur}px`);

    document.documentElement.style.setProperty("--sys-bar-opacity", String(barOpacity));
    document.documentElement.style.setProperty("--sys-bar-blur", `${barBlur}px`);
    document.documentElement.style.setProperty("--sys-bar-saturate", `${barSaturate}%`);
    document.documentElement.style.setProperty("--sys-bar-specular", String(barSpecular));

    if (this.shell) {
      this.shell.classList.toggle("no-blur", barBlur === 0);
      this.shell.classList.toggle("no-animations", !this.settings.animations);
    }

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

  getOrderedProcesses() {
    const orderedIds = [
      ...this.openOrder.filter((id) => this.processes.has(id)),
      ...Array.from(this.processes.keys()).filter((id) => !this.openOrder.includes(id))
    ];
    return orderedIds.map((id) => this.processes.get(id)).filter(Boolean);
  }

  getSystemSnapshot() {
    return {
      settings: { ...this.settings },
      battery: { ...this.batteryState },
      network: this.getNetworkSnapshot(),
      runningApps: this.getOrderedProcesses().map((p) => ({
        id: p.config.id,
        name: p.config.name,
        openedAt: p.openedAt,
        floating: Boolean(p.isFloating)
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

    if (this.statusTime) this.statusTime.textContent = formattedTime;
    if (this.lockClock) this.lockClock.textContent = formattedTime;
    if (this.lockDate) this.lockDate.textContent = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  }

  async initBatteryMonitor() {
    if (typeof navigator.getBattery !== "function") {
      this.renderBattery();
      return;
    }

    try {
      const battery = await navigator.getBattery();
      this.batteryState.supported = true;

      const syncBattery = () => {
        this.batteryState.level = Math.round(battery.level * 100);
        this.batteryState.charging = Boolean(battery.charging);
        this.batteryState.chargingTime = Number.isFinite(battery.chargingTime) ? battery.chargingTime : null;
        this.batteryState.dischargingTime = Number.isFinite(battery.dischargingTime) ? battery.dischargingTime : null;
        this.renderBattery();
        this.broadcastToApps("BATTERY_UPDATED", { ...this.batteryState });
      };

      syncBattery();
      battery.addEventListener("levelchange", syncBattery);
      battery.addEventListener("chargingchange", syncBattery);
    } catch {
      this.renderBattery();
    }
  }

  renderBattery() {
    if (!this.batteryPct || !this.batteryFill) return;
    if (typeof this.batteryState.level === "number") {
      const pct = this.batteryState.level;
      this.batteryPct.textContent = `${pct}%`;
      this.batteryFill.style.width = `${Math.max(4, pct)}%`;
      this.batteryFill.classList.toggle("low", pct <= 20 && !this.batteryState.charging);
    } else {
      this.batteryPct.textContent = "—";
      this.batteryFill.style.width = "0%";
    }
  }

  initNetworkMonitor() {
    const emitNet = () => this.broadcastToApps("NETWORK_UPDATED", this.getNetworkSnapshot());
    window.addEventListener("online", emitNet);
    window.addEventListener("offline", emitNet);
  }

  renderHomeScreen() {
    if (!this.appGrid || typeof APPS_REGISTRY === "undefined") return;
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
    this.lockScreen.style.transition = "";
    this.lockScreen.style.transform = "";
    this.lockScreen.style.opacity = "";
    this.lockScreen.classList.add("hidden");
  }

  showLockAuth() {
    this.lockScreen.style.transition = "";
    this.lockScreen.style.transform = "translate3d(0, 0, 0)";
    this.lockScreen.style.opacity = "1";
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
            }, 700);
          }
        }
      });
      keypad.appendChild(btn);
    });

    container.appendChild(dotsWrap);
    container.appendChild(keypad);
  }

  initLockScreenGesture() {
    if (!this.lockScreen) return;
    let startX = 0;
    let startY = 0;
    let deltaX = 0;
    let deltaY = 0;
    let activePointerId = null;
    let swipingUp = false;

    const isAuthVisible = () =>
      Boolean(this.lockAuthStage && !this.lockAuthStage.classList.contains("hidden"));

    const beginSwipe = (e) => {
      if (!this.isLocked || isAuthVisible() || activePointerId !== null) return;
      if (e.target.closest("button, input, textarea, select, a")) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      deltaX = 0;
      deltaY = 0;
      swipingUp = false;
      this.lockScreen.style.transition = "none";
    };

    this.lockScreen.addEventListener("pointerdown", beginSwipe, true);
    if (this.gestureBarZone) {
      this.gestureBarZone.addEventListener("pointerdown", beginSwipe, true);
    }

    window.addEventListener(
      "pointermove",
      (e) => {
        if (activePointerId === null || e.pointerId !== activePointerId) return;
        if (!this.isLocked || isAuthVisible()) return;

        deltaX = e.clientX - startX;
        deltaY = e.clientY - startY;

        if (!swipingUp && deltaY < -4 && Math.abs(deltaY) >= Math.abs(deltaX) * 0.65) {
          swipingUp = true;
        }

        if (swipingUp) {
          const lift = Math.min(0, deltaY);
          const opacity = Math.max(0.2, 1 + lift / 220);
          this.lockScreen.style.transform = `translate3d(0, ${lift}px, 0)`;
          this.lockScreen.style.opacity = String(opacity.toFixed(3));
        }
      },
      true
    );

    const endSwipe = (e) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      const wasSwipingUp = swipingUp;
      const finalDy = deltaY;

      activePointerId = null;
      swipingUp = false;
      startX = 0;
      startY = 0;
      deltaX = 0;
      deltaY = 0;

      if (!this.isLocked || isAuthVisible()) return;

      this.lockScreen.style.transition = "";
      if (wasSwipingUp && finalDy < -38) {
        if (this.settings.securityType !== "none" && this.settings.securitySecret) {
          this.showLockAuth();
        } else {
          this.completeUnlock();
        }
      } else {
        this.lockScreen.style.transform = "translate3d(0, 0, 0)";
        this.lockScreen.style.opacity = "1";
      }
    };

    window.addEventListener("pointerup", endSwipe, true);
    window.addEventListener("pointercancel", endSwipe, true);
  }

  resetWindowTransform(winEl) {
    if (!winEl) return;
    winEl.classList.remove("dragging-gesture");
    winEl.style.transform = "";
    winEl.style.borderRadius = "";
  }

  enableFloatingWindow(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;

    const winEl = proc.element;
    proc.isFloating = true;
    this.resetWindowTransform(winEl);
    winEl.classList.remove("active");
    winEl.classList.add("floating-window");
    winEl.style.left = "36px";
    winEl.style.top = "72px";

    const titleEl = winEl.querySelector(".floating-title");
    if (titleEl) {
      titleEl.textContent = proc.config.name;
    }

    this.activeAppId = null;
    if (this.homeScreen) this.homeScreen.classList.remove("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  restoreFullscreenWindow(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;

    const winEl = proc.element;
    proc.isFloating = false;
    winEl.classList.remove("floating-window");
    winEl.style.left = "";
    winEl.style.top = "";
    this.resetWindowTransform(winEl);
    winEl.classList.add("active");

    this.activeAppId = appId;
    if (this.homeScreen) this.homeScreen.classList.add("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  attachFloatingHandle(proc) {
    const { config, element: winEl } = proc;
    const handle = document.createElement("div");
    handle.className = "floating-handle";
    handle.innerHTML = `
      <span class="floating-title">${config.name}</span>
      <span class="floating-pill"></span>
      <span class="floating-actions">
        <button type="button" class="floating-btn" title="Pełny ekran">⤢</button>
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

  recordOpenOrder(appId) {
    this.openOrder = [appId, ...this.openOrder.filter((id) => id !== appId)];
  }

  launchApp(appId) {
    if (this.isLocked || typeof APPS_REGISTRY === "undefined") return;
    const config = APPS_REGISTRY.find((item) => item.id === appId);
    if (!config) return;

    this.closeRecents();
    this.recordOpenOrder(appId);

    if (this.activeAppId && this.activeAppId !== appId && this.processes.has(this.activeAppId)) {
      const prevProc = this.processes.get(this.activeAppId);
      prevProc.element.classList.remove("active");
      prevProc.element.style.pointerEvents = "none";
      this.resetWindowTransform(prevProc.element);
    }

    if (!this.processes.has(appId)) {
      const winEl = document.createElement("div");
      winEl.className = "process-window";
      winEl.dataset.appId = appId;

      const iframe = document.createElement("iframe");
      iframe.src = config.entry;
      iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      iframe.addEventListener("load", () => {
        iframe.contentWindow?.postMessage(
          { source: "GLASS_OS", type: "INIT_STATE", payload: this.getSystemSnapshot() },
          "*"
        );
      });

      winEl.appendChild(iframe);
      this.processesLayer.appendChild(winEl);

      const proc = {
        config,
        element: winEl,
        openedAt: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }),
        isFloating: false
      };
      this.attachFloatingHandle(proc);
      this.processes.set(appId, proc);
    }

    const target = this.processes.get(appId);
    target.element.style.pointerEvents = "";
    if (target.isFloating) {
      this.restoreFullscreenWindow(appId);
      return;
    }

    this.resetWindowTransform(target.element);
    requestAnimationFrame(() => {
      target.element.classList.add("active");
    });

    this.activeAppId = appId;
    if (this.homeScreen) this.homeScreen.classList.add("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  returnHome() {
    this.closeRecents();
    this.processes.forEach((proc) => {
      proc.isFloating = false;
      proc.element.classList.remove("active", "floating-window");
      proc.element.style.left = "";
      proc.element.style.top = "";
      proc.element.style.pointerEvents = "none";
      this.resetWindowTransform(proc.element);
    });
    this.activeAppId = null;
    this.setBackgroundInteractionBlocked(false);
    if (this.homeScreen) {
      this.homeScreen.style.transition = "";
      this.homeScreen.style.transform = "";
      this.homeScreen.classList.remove("dimmed");
    }
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  terminateProcess(appId) {
    const proc = this.processes.get(appId);
    if (!proc) return;
    proc.element.classList.remove("active", "floating-window");
    proc.element.style.pointerEvents = "none";
    setTimeout(() => {
      proc.element.remove();
    }, 260);
    this.processes.delete(appId);
    this.openOrder = this.openOrder.filter((id) => id !== appId);

    if (this.activeAppId === appId) {
      this.activeAppId = null;
      if (this.homeScreen) this.homeScreen.classList.remove("dimmed");
    }

    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
    if (this.isRecentsOpen) {
      this.renderRecents();
    }
  }

  terminateAllProcesses() {
    Array.from(this.processes.keys()).forEach((id) => this.terminateProcess(id));
  }

  hideActiveAppForSwitcher() {
    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      this.recordOpenOrder(this.activeAppId);
      const activeProc = this.processes.get(this.activeAppId);
      activeProc.element.classList.remove("active");
      activeProc.element.style.pointerEvents = "none";
      this.resetWindowTransform(activeProc.element);
    }
    this.activeAppId = null;
  }

  setBackgroundInteractionBlocked(blocked) {
    if (this.processesLayer) {
      this.processesLayer.style.pointerEvents = blocked ? "none" : "";
    }
    if (this.homeScreen) {
      this.homeScreen.style.pointerEvents = blocked ? "none" : "";
    }
    this.processes.forEach((proc) => {
      if (proc.element) {
        proc.element.style.pointerEvents = blocked ? "none" : "";
      }
      const iframe = proc.element?.querySelector("iframe");
      if (iframe) {
        iframe.style.pointerEvents = blocked ? "none" : "";
      }
    });
  }

  openRecents() {
    if (this.isLocked) return;
    this.hideActiveAppForSwitcher();
    this.enhanceRecentsUI();
    this.isRecentsOpen = true;
    this.setBackgroundInteractionBlocked(true);
    if (this.homeScreen) this.homeScreen.classList.add("dimmed");
    this.renderRecents();
    this.recentsScreen.classList.remove("sliding-down");
    this.recentsScreen.style.transform = "";
    this.recentsScreen.style.opacity = "";

    requestAnimationFrame(() => {
      this.recentsScreen.classList.add("open");
      this.centerSwitcherOnActiveApp();
    });
  }

  closeRecents() {
    this.isRecentsOpen = false;
    this.recentsScreen.classList.remove("sliding-down", "open");
    this.recentsScreen.style.transform = "";
    this.recentsScreen.style.opacity = "";
    this.activeAppId = null;
    this.setBackgroundInteractionBlocked(false);
    if (this.homeScreen) {
      this.homeScreen.style.transition = "";
      this.homeScreen.style.transform = "";
      this.homeScreen.classList.remove("dimmed");
    }
  }

  centerSwitcherOnActiveApp() {
    if (!this.recentsList) return;
    const focusId = this.activeAppId || this.openOrder[0];
    const targetSlot = focusId
      ? this.recentsList.querySelector(`.switcher-slot[data-app-id="${focusId}"]`)
      : this.recentsList.querySelector(".switcher-slot");
    if (targetSlot) {
      targetSlot.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
    }
    this.updateSwitcherCardFocus();
  }

  updateSwitcherCardFocus() {
    if (!this.recentsList) return;
    const listRect = this.recentsList.getBoundingClientRect();
    const centerX = listRect.left + listRect.width / 2;
    let closestAppId = null;
    let closestDist = Infinity;

    this.recentsList.querySelectorAll(".switcher-slot").forEach((slot) => {
      const rect = slot.getBoundingClientRect();
      const slotCenter = rect.left + rect.width / 2;
      const dist = Math.abs(centerX - slotCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestAppId = slot.dataset.appId;
      }

      const norm = Math.min(1, dist / Math.max(120, listRect.width * 0.55));
      const scale = 1 - norm * 0.06;
      const alpha = 1 - norm * 0.24;

      slot.style.transform = `scale(${scale.toFixed(3)})`;
      slot.style.opacity = String(alpha.toFixed(3));
    });

    if (this.switcherIconStrip && closestAppId) {
      this.switcherIconStrip.querySelectorAll(".switcher-strip-item").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.appId === closestAppId);
      });
    }
  }

  renderRecents() {
    this.enhanceRecentsUI();
    if (!this.recentsList) return;
    this.recentsList.innerHTML = "";
    if (this.switcherIconStrip) {
      this.switcherIconStrip.innerHTML = "";
    }

    const ordered = this.getOrderedProcesses();

    if (ordered.length === 0) {
      if (this.recentsEmpty) {
        this.recentsEmpty.style.display = "flex";
        this.recentsEmpty.innerHTML = `<span>Brak otwartych aplikacji</span>`;
      }
      return;
    }

    if (this.recentsEmpty) {
      this.recentsEmpty.style.display = "none";
    }

    ordered.forEach((proc, idx) => {
      const { config } = proc;
      const isHighlighted = this.activeAppId ? config.id === this.activeAppId : idx === 0;

      if (this.switcherIconStrip) {
        const stripBtn = document.createElement("button");
        stripBtn.type = "button";
        stripBtn.className = `switcher-strip-item${isHighlighted ? " active" : ""}`;
        stripBtn.dataset.appId = config.id;
        stripBtn.innerHTML = `
          <span class="switcher-strip-badge" style="color:${config.accent || "#f5f7fa"}">${config.iconSvg || ""}</span>
          <span class="switcher-strip-label">${config.name}</span>
        `;
        stripBtn.addEventListener("click", () => {
          const targetSlot = this.recentsList.querySelector(`.switcher-slot[data-app-id="${config.id}"]`);
          if (targetSlot) {
            targetSlot.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
          }
        });
        this.switcherIconStrip.appendChild(stripBtn);
      }

      const slot = document.createElement("div");
      slot.className = "switcher-slot";
      slot.dataset.appId = config.id;

      const card = document.createElement("div");
      card.className = "switcher-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `Przywróć ${config.name}`);

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "switcher-close-btn";
      closeBtn.setAttribute("aria-label", `Zamknij ${config.name}`);
      closeBtn.textContent = "×";

      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        card.classList.add("closing");
        setTimeout(() => this.terminateProcess(config.id), 220);
      });

      const previewEl = this.buildLivePreviewElement(proc);
      card.appendChild(closeBtn);
      card.appendChild(previewEl);

      let startX = 0;
      let startY = 0;
      let startScrollLeft = 0;
      let deltaX = 0;
      let deltaY = 0;
      let mode = null;
      let moved = false;

      card.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".switcher-close-btn")) return;
        startX = e.clientX;
        startY = e.clientY;
        startScrollLeft = this.recentsList.scrollLeft;
        deltaX = 0;
        deltaY = 0;
        mode = null;
        moved = false;
      });

      card.addEventListener("pointermove", (e) => {
        if (e.target.closest(".switcher-close-btn")) return;
        if (startX === 0 && startY === 0) return;

        deltaX = e.clientX - startX;
        deltaY = e.clientY - startY;

        if (Math.hypot(deltaX, deltaY) > 7) {
          moved = true;
        }

        if (!mode && (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10)) {
          if (deltaY < -12 && Math.abs(deltaY) > Math.abs(deltaX) * 1.45) {
            mode = "vertical-up";
            try {
              card.setPointerCapture(e.pointerId);
            } catch {
              // ignoruj
            }
            card.classList.add("dragging");
          } else if (deltaY > 12 && Math.abs(deltaY) > Math.abs(deltaX) * 1.25) {
            mode = "vertical-down";
            this.recentsScreen.classList.add("sliding-down");
          } else if (Math.abs(deltaX) >= Math.abs(deltaY)) {
            mode = "horizontal";
            try {
              card.setPointerCapture(e.pointerId);
            } catch {
              // ignoruj
            }
            this.recentsList.classList.add("grabbing");
          }
        }

        if (mode === "horizontal") {
          e.preventDefault();
          this.recentsList.scrollLeft = startScrollLeft - deltaX;
        } else if (mode === "vertical-up") {
          e.preventDefault();
          const up = Math.min(0, deltaY);
          const scale = Math.max(0.86, 1 + up / 850);
          const opacity = Math.max(0.18, 1 + up / 210);
          card.style.transform = `translate3d(0, ${up}px, 0) scale(${scale.toFixed(3)})`;
          card.style.opacity = String(opacity.toFixed(3));
        } else if (mode === "vertical-down") {
          e.preventDefault();
          const down = Math.max(0, deltaY);
          const opacity = Math.max(0.15, 1 - down / 200);
          this.recentsScreen.style.transform = `translate3d(0, ${down}px, 0)`;
          this.recentsScreen.style.opacity = String(opacity.toFixed(3));
        }
      });

      const releaseCard = (e) => {
        if (mode === "horizontal") {
          this.recentsList.classList.remove("grabbing");
          try {
            card.releasePointerCapture(e.pointerId);
          } catch {
            // ignoruj
          }
        } else if (mode === "vertical-up") {
          card.classList.remove("dragging");
          try {
            card.releasePointerCapture(e.pointerId);
          } catch {
            // ignoruj
          }
          if (deltaY < -75) {
            card.classList.add("closing");
            setTimeout(() => this.terminateProcess(config.id), 220);
          } else {
            card.style.transform = "";
            card.style.opacity = "";
          }
        } else if (mode === "vertical-down") {
          this.recentsScreen.classList.remove("sliding-down");
          this.recentsScreen.style.transform = "";
          this.recentsScreen.style.opacity = "";
          if (deltaY > 35) {
            this.closeRecents();
          }
        } else if (!moved) {
          this.launchApp(config.id);
        }

        startX = 0;
        startY = 0;
        deltaX = 0;
        deltaY = 0;
        mode = null;
        moved = false;
      };

      card.addEventListener("pointerup", releaseCard);
      card.addEventListener("pointercancel", releaseCard);

      slot.appendChild(card);
      this.recentsList.appendChild(slot);
    });

    this.recentsList.onscroll = () => this.updateSwitcherCardFocus();
    requestAnimationFrame(() => this.updateSwitcherCardFocus());
  }

  initBottomBarGesture() {
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;
    let tracking = false;
    let switcherTriggered = false;
    let holdTimer = null;

    if (!this.gestureBarZone) return;

    const getActiveWin = () =>
      this.activeAppId && this.processes.has(this.activeAppId)
        ? this.processes.get(this.activeAppId).element
        : null;

    const resetBar = () => {
      tracking = false;
      switcherTriggered = false;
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
      }, 300);
    };

    this.gestureBarZone.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      e.preventDefault();
      try {
        this.gestureBarZone.setPointerCapture(e.pointerId);
      } catch {
        // ignoruj
      }

      tracking = true;
      switcherTriggered = false;
      startX = e.clientX;
      startY = e.clientY;
      currentX = e.clientX;
      currentY = e.clientY;
      clearTimeout(holdTimer);

      const winEl = getActiveWin();
      if (winEl && !this.isRecentsOpen) {
        winEl.classList.add("dragging-gesture");
      }

      holdTimer = setTimeout(() => {
        if (!tracking || switcherTriggered) return;
        const upward = Math.max(0, startY - currentY);
        if (upward > 18 && this.processes.size > 0 && !this.isRecentsOpen) {
          switcherTriggered = true;
          this.resetWindowTransform(winEl);
          if (this.homeScreen) {
            this.homeScreen.style.transition = "";
            this.homeScreen.style.transform = "";
          }
          this.openRecents();
        }
      }, 320);
    });

    this.gestureBarZone.addEventListener("pointermove", (e) => {
      if (!tracking || switcherTriggered) return;
      e.preventDefault();
      currentX = e.clientX;
      currentY = e.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;
      const upwardTravel = Math.max(0, -dy);
      const progress = Math.min(1, upwardTravel / 130);

      const winEl = getActiveWin();
      if (winEl && !this.isRecentsOpen) {
        const scale = Math.max(0.68, 1 - progress * 0.28);
        const radius = Math.round(progress * 38);
        const tiltDeg = Math.max(-8, Math.min(8, dx * 0.04));
        winEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale.toFixed(3)}) rotate(${tiltDeg.toFixed(2)}deg)`;
        winEl.style.borderRadius = `${radius}px`;
      } else if (!this.isRecentsOpen && this.processes.size > 0 && this.homeScreen) {
        const homeScale = Math.max(0.92, 1 - progress * 0.06);
        this.homeScreen.style.transition = "none";
        this.homeScreen.style.transform = `scale(${homeScale.toFixed(3)}) translateY(${Math.round(-progress * 10)}px)`;
      }
    });

    const handleRelease = () => {
      if (!tracking) return;
      const wasTriggered = switcherTriggered;
      const totalDx = currentX - startX;
      const totalDy = currentY - startY;
      const winEl = getActiveWin();

      resetBar();
      if (this.homeScreen) {
        this.homeScreen.style.transition = "";
        this.homeScreen.style.transform = "";
      }

      if (wasTriggered) return;

      if (totalDy < -28) {
        this.resetWindowTransform(winEl);
        if (this.activeAppId && this.processes.size > 1) {
          this.openRecents();
        } else if (this.activeAppId) {
          this.returnHome();
        } else if (this.processes.size > 0) {
          this.openRecents();
        }
      } else {
        snapBackActiveWin(winEl);
        if (this.isRecentsOpen && Math.hypot(totalDx, totalDy) < 12) {
          this.closeRecents();
        }
      }
    };

    this.gestureBarZone.addEventListener("pointerup", handleRelease);
    this.gestureBarZone.addEventListener("pointercancel", handleRelease);
  }

  initEdgeBackGesture() {
    let edgeStartX = 0;
    let trackingEdge = false;

    if (!this.shell) return;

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
      if (Math.abs(e.clientX - edgeStartX) > 58) {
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
