const DEFAULT_SETTINGS = {
  brightness: 100,        // 30 - 100 (%)
  glassBlur: 24,          // 0 - 40 (px)
  animations: true,       // true / false
  hour24: true,           // true / false
  lockOnStart: true,      // true / false
  focusMode: false,       // true / false
  virtualWifi: true,      // stan przełącznika w systemie (nie steruje sprzętem OS)
  virtualBluetooth: false // stan przełącznika w systemie (nie steruje sprzętem OS)
};

class SystemKernel {
  constructor() {
    this.settings = this.loadSettings();
    this.processes = new Map(); // tylko otwarte aplikacje: appId -> { config, element, openedAt }
    this.activeAppId = null;
    this.isLocked = Boolean(this.settings.lockOnStart);
    this.isRecentsOpen = false;
    this.batteryState = {
      supported: false,
      level: null,
      charging: false
    };

    this.bindDOM();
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
    this.brightnessLayer = document.getElementById("brightnessLayer");
    this.statusTime = document.getElementById("statusTime");
    this.batteryPct = document.getElementById("batteryPct");
    this.batteryFill = document.getElementById("batteryFill");

    this.lockScreen = document.getElementById("lockScreen");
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

  applySystemSettings() {
    const brightness = Math.max(30, Math.min(100, Number(this.settings.brightness) || 100));
    const overlayOpacity = (100 - brightness) / 115;
    this.brightnessLayer.style.opacity = overlayOpacity.toFixed(3);

    const blurPx = Math.max(0, Math.min(40, Number(this.settings.glassBlur) || 0));
    document.documentElement.style.setProperty("--glass-blur", `${blurPx}px`);
    this.shell.classList.toggle("no-blur", blurPx === 0);
    this.shell.classList.toggle("no-animations", !this.settings.animations);

    if (this.lockStatusPill) {
      this.lockStatusPill.textContent = this.settings.focusMode
        ? "Tryb skupienia aktywny · Przesuń w górę"
        : "Przesuń w górę, aby odblokować";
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
      runningApps: Array.from(this.processes.values()).map((p) => ({
        id: p.config.id,
        name: p.config.name,
        openedAt: p.openedAt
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

  // Zegar systemowy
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

  // Realny odczyt baterii przez Battery Status API (bez zmyślania wartości)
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
    this.batteryFill.classList.remove("low", "charging");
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
    this.batteryFill.classList.toggle("charging", this.batteryState.charging);
  }

  initNetworkMonitor() {
    const emitNet = () => this.broadcastToApps("NETWORK_UPDATED", this.getNetworkSnapshot());
    window.addEventListener("online", emitNet);
    window.addEventListener("offline", emitNet);
  }

  // Pulpit generowany z rejestru aplikacji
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

  // Blokowanie / odblokowywanie ekranu
  lockDevice() {
    this.closeRecents();
    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      this.processes.get(this.activeAppId).element.classList.remove("active");
    }
    this.activeAppId = null;
    this.isLocked = true;
    this.lockScreen.style.transition = "";
    this.lockScreen.style.transform = "";
    this.lockScreen.classList.remove("hidden");
  }

  initLockScreenGesture() {
    let startY = 0;
    let deltaY = 0;
    let active = false;

    this.lockScreen.addEventListener("pointerdown", (e) => {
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
      if (deltaY < -120) {
        this.isLocked = false;
        this.lockScreen.style.transform = "";
        this.lockScreen.classList.add("hidden");
      } else {
        this.lockScreen.style.transform = "translateY(0px)";
      }
      deltaY = 0;
    });
  }

  // Ogólny menedżer procesów: uruchamianie, przełączanie, ubijanie
  launchApp(appId) {
    if (this.isLocked) return;
    const config = APPS_REGISTRY.find((item) => item.id === appId);
    if (!config) return;

    this.closeRecents();

    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      this.processes.get(this.activeAppId).element.classList.remove("active");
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

      this.processes.set(appId, {
        config,
        element: winEl,
        openedAt: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
      });
    }

    const target = this.processes.get(appId);
    requestAnimationFrame(() => {
      target.element.classList.add("active");
    });

    this.activeAppId = appId;
    this.homeScreen.classList.add("dimmed");
    this.broadcastToApps("PROCESSES_CHANGED", this.getSystemSnapshot());
  }

  returnHome() {
    this.closeRecents();
    if (this.activeAppId && this.processes.has(this.activeAppId)) {
      this.processes.get(this.activeAppId).element.classList.remove("active");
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

  // Ekran ostatnich aplikacji (tylko otwarte)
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

    list.forEach(({ config, openedAt }) => {
      const card = document.createElement("div");
      card.className = "recent-card";
      card.innerHTML = `
        <div class="recent-card-head">
          <span class="recent-card-name">${config.name}</span>
          <button type="button" class="recent-kill-btn" aria-label="Zamknij ${config.name}">×</button>
        </div>
        <div class="recent-card-body">
          <div>Uruchomiono: ${openedAt}</div>
          <div>Przesuń w górę, aby zamknąć</div>
        </div>
        <div class="recent-card-foot">Kliknij, aby przełączyć</div>
      `;

      card.addEventListener("click", (e) => {
        if (e.target.closest(".recent-kill-btn")) return;
        this.launchApp(config.id);
      });

      card.querySelector(".recent-kill-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        this.terminateProcess(config.id);
      });

      // Przeciągnięcie karty w górę zamyka proces
      let cStartY = 0;
      let cDeltaY = 0;
      let cDragging = false;

      card.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".recent-kill-btn")) return;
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

  // Pasek na dole w stylu Redmi:
  // - szybkie przeciągnięcie w górę -> ekran główny
  // - przeciągnięcie z przytrzymaniem / pauzą -> ostatnie aplikacje
  initBottomBarGesture() {
    let startY = 0;
    let lastMoveTime = 0;
    let tracking = false;
    let recentsArmed = false;
    let pauseTimer = null;

    const armRecents = () => {
      if (!tracking) return;
      recentsArmed = true;
      this.gestureBarIndicator.classList.add("armed-recents");
    };

    this.gestureBarZone.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      tracking = true;
      recentsArmed = false;
      startY = e.clientY;
      lastMoveTime = Date.now();
      clearTimeout(pauseTimer);
      pauseTimer = setTimeout(armRecents, 260);
    });

    window.addEventListener("pointermove", (e) => {
      if (!tracking) return;
      const dy = Math.max(-80, Math.min(0, e.clientY - startY));
      this.gestureBarIndicator.style.transform = `translateY(${dy * 0.3}px)`;

      if (dy < -18) {
        lastMoveTime = Date.now();
        clearTimeout(pauseTimer);
        pauseTimer = setTimeout(armRecents, 220);
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!tracking) return;
      tracking = false;
      clearTimeout(pauseTimer);

      const totalDy = e.clientY - startY;
      const pausedAtEnd = Date.now() - lastMoveTime >= 160;

      if (totalDy < -36) {
        if (recentsArmed || pausedAtEnd) {
          this.openRecents();
        } else {
          this.returnHome();
        }
      } else if (this.isRecentsOpen && Math.abs(totalDy) < 12) {
        this.closeRecents();
      }

      recentsArmed = false;
      this.gestureBarIndicator.style.transform = "";
      this.gestureBarIndicator.classList.remove("armed-recents");
    });
  }

  // Gest cofania od lewej/prawej krawędzi (jak w Redmi)
  initEdgeBackGesture() {
    let edgeStartX = 0;
    let trackingEdge = false;

    this.shell.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      const rect = this.shell.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      if (relX <= 22 || relX >= rect.width - 22) {
        trackingEdge = true;
        edgeStartX = e.clientX;
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!trackingEdge) return;
      trackingEdge = false;
      const dist = Math.abs(e.clientX - edgeStartX);
      if (dist > 65) {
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
