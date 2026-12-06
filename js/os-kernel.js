class GlassOSKernel {
  constructor() {
    // Przechowuje WYŁĄCZNIE aplikacje faktycznie otwarte przez użytkownika
    this.runningApps = new Map(); // id -> { app, element }
    this.activeAppId = null;
    this.isLocked = true;
    this.isRecentsOpen = false;

    this.initDOM();
    this.initClock();
    this.renderHomeGrid();
    this.initLockScreenGesture();
    this.initHomeBarGesture();
  }

  initDOM() {
    this.lockScreen = document.getElementById("lockScreen");
    this.homeScreen = document.getElementById("homeScreen");
    this.appsGrid = document.getElementById("appsGrid");
    this.appContainer = document.getElementById("appViewportContainer");
    this.recentsOverlay = document.getElementById("recentsOverlay");
    this.recentsTrack = document.getElementById("recentsTrack");
    this.recentsEmpty = document.getElementById("recentsEmpty");
    this.homeBarZone = document.getElementById("homeBarZone");
    this.homeBarPill = document.getElementById("homeBarPill");
    this.lockRamCount = document.getElementById("lockRamCount");

    document.getElementById("clearAllBtn").addEventListener("click", () => {
      this.closeAllApps();
    });
  }

  initClock() {
    const update = () => {
      const now = new Date();
      const time = now.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
      const date = now.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
      document.getElementById("statusTime").textContent = time;
      document.getElementById("lockClock").textContent = time;
      document.getElementById("lockDate").textContent = date.charAt(0).toUpperCase() + date.slice(1);
    };
    update();
    setInterval(update, 1000);
  }

  // Automatyczne budowanie pulpitu na podstawie apps-registry.js
  renderHomeGrid() {
    this.appsGrid.innerHTML = "";
    APPS_REGISTRY.forEach((app) => {
      const item = document.createElement("div");
      item.className = "app-icon-item";
      item.innerHTML = `
        <div class="app-icon-glass">${app.icon}</div>
        <span class="app-icon-label">${app.name}</span>
      `;
      item.addEventListener("click", () => this.openApp(app.id));
      this.appsGrid.appendChild(item);
    });
  }

  // Odblokowywanie ekranu przesunięciem w górę
  initLockScreenGesture() {
    let startY = 0;
    let currentY = 0;
    let dragging = false;

    const onStart = (y) => {
      if (!this.isLocked) return;
      dragging = true;
      startY = y;
      this.lockScreen.style.transition = "none";
    };

    const onMove = (y) => {
      if (!dragging || !this.isLocked) return;
      currentY = Math.min(0, y - startY);
      this.lockScreen.style.transform = `translateY(${currentY}px)`;
    };

    const onEnd = () => {
      if (!dragging || !this.isLocked) return;
      dragging = false;
      this.lockScreen.style.transition = "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease";
      if (currentY < -130) {
        this.isLocked = false;
        this.lockScreen.classList.add("unlocked");
      } else {
        this.lockScreen.style.transform = "translateY(0)";
      }
      currentY = 0;
    };

    this.lockScreen.addEventListener("pointerdown", (e) => onStart(e.clientY));
    window.addEventListener("pointermove", (e) => onMove(e.clientY));
    window.addEventListener("pointerup", onEnd);
  }

  // Uruchomienie aplikacji w odizolowanym procesie (iframe)
  openApp(appId) {
    const appConfig = APPS_REGISTRY.find((a) => a.id === appId);
    if (!appConfig) return;

    this.closeRecents();

    // Ukryj poprzednio aktywną aplikację (zostaje w RAM)
    if (this.activeAppId && this.runningApps.has(this.activeAppId)) {
      this.runningApps.get(this.activeAppId).element.classList.remove("active");
    }

    // Jeśli aplikacja nie jest jeszcze w RAM, utwórz nowy proces
    if (!this.runningApps.has(appId)) {
      const wrapper = document.createElement("div");
      wrapper.className = "app-instance";
      wrapper.dataset.appId = appId;

      const iframe = document.createElement("iframe");
      iframe.src = appConfig.entry;
      // Izolacja procesu: awaria skryptu w aplikacji nie zawiesza OS
      iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-same-origin");

      wrapper.appendChild(iframe);
      this.appContainer.appendChild(wrapper);

      this.runningApps.set(appId, {
        app: appConfig,
        element: wrapper,
        openedAt: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
      });
    }

    const instance = this.runningApps.get(appId);
    requestAnimationFrame(() => {
      instance.element.classList.add("active");
    });

    this.activeAppId = appId;
    this.homeScreen.classList.add("blurred");
    this.updateSystemStats();
  }

  // Minimalizacja do pulpitu (aplikacja zostaje w RAM)
  goHome() {
    this.closeRecents();
    if (this.activeAppId && this.runningApps.has(this.activeAppId)) {
      this.runningApps.get(this.activeAppId).element.classList.remove("active");
    }
    this.activeAppId = null;
    this.homeScreen.classList.remove("blurred");
  }

  // Całkowite zamknięcie procesu i zwolnienie RAM
  killApp(appId) {
    if (!this.runningApps.has(appId)) return;
    const instance = this.runningApps.get(appId);
    instance.element.remove(); // Usuwa iframe z DOM i zwalnia pamięć
    this.runningApps.delete(appId);

    if (this.activeAppId === appId) {
      this.activeAppId = null;
      this.homeScreen.classList.remove("blurred");
    }

    this.updateSystemStats();
    if (this.isRecentsOpen) {
      this.renderRecents();
    }
  }

  closeAllApps() {
    Array.from(this.runningApps.keys()).forEach((id) => this.killApp(id));
  }

  // Menu ostatnich aplikacji (tylko te, które użytkownik faktycznie otworzył)
  openRecents() {
    if (this.isLocked) return;
    this.isRecentsOpen = true;
    this.homeScreen.classList.add("blurred");
    this.renderRecents();
    this.recentsOverlay.classList.add("visible");
  }

  closeRecents() {
    this.isRecentsOpen = false;
    this.recentsOverlay.classList.remove("visible");
    if (!this.activeAppId) {
      this.homeScreen.classList.remove("blurred");
    }
  }

  renderRecents() {
    this.recentsTrack.innerHTML = "";
    const entries = Array.from(this.runningApps.values());

    if (entries.length === 0) {
      this.recentsEmpty.style.display = "flex";
      return;
    }

    this.recentsEmpty.style.display = "none";

    entries.forEach(({ app, openedAt }) => {
      const card = document.createElement("div");
      card.className = "recent-card";
      card.innerHTML = `
        <div class="recent-card-top">
          <div class="recent-card-title">
            <span>${app.icon}</span>
            <span>${app.name}</span>
          </div>
          <button class="recent-close-btn" title="Zamknij i zwolnij RAM">✕</button>
        </div>
        <div class="recent-card-preview">
          <div class="big-icon">${app.icon}</div>
          <strong>${app.name}</strong>
          <small>Aktywny w RAM od ${openedAt}</small>
          <small style="opacity:0.55">Przesuń kartę w górę lub kliknij ✕, aby zamknąć</small>
        </div>
      `;

      // Kliknięcie karty przywraca aplikację
      card.addEventListener("click", (e) => {
        if (e.target.closest(".recent-close-btn")) return;
        this.openApp(app.id);
      });

      // Przycisk zamknięcia zwalnia pamięć
      card.querySelector(".recent-close-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        card.style.transform = "translateY(-120px) scale(0.8)";
        card.style.opacity = "0";
        setTimeout(() => this.killApp(app.id), 200);
      });

      // Gest przesunięcia karty w górę w celu zamknięcia
      let cardStartY = 0;
      card.addEventListener("pointerdown", (e) => {
        cardStartY = e.clientY;
      });
      card.addEventListener("pointerup", (e) => {
        if (e.clientY - cardStartY < -70) {
          card.style.transform = "translateY(-140px) scale(0.8)";
          card.style.opacity = "0";
          setTimeout(() => this.killApp(app.id), 200);
        }
      });

      this.recentsTrack.appendChild(card);
    });
  }

  // Interaktywna kreska na dole:
  // - Szybki ruch w górę -> Pulpit
  // - Przytrzymanie + ruch w górę -> Ostatnie aplikacje (Multitasking)
  initHomeBarGesture() {
    let startY = 0;
    let startTime = 0;
    let holdTimer = null;
    let holdTriggered = false;
    let isTracking = false;

    this.homeBarZone.addEventListener("pointerdown", (e) => {
      if (this.isLocked) return;
      isTracking = true;
      startY = e.clientY;
      startTime = Date.now();
      holdTriggered = false;

      // Jeśli przytrzymasz pasek przez 280ms -> wejście w tryb multitaskingu
      holdTimer = setTimeout(() => {
        if (isTracking) {
          holdTriggered = true;
          this.homeBarPill.style.background = "#38bdf8";
        }
      }, 280);
    });

    window.addEventListener("pointermove", (e) => {
      if (!isTracking) return;
      const deltaY = Math.max(-90, Math.min(0, e.clientY - startY));
      this.homeBarPill.style.transform = `translateY(${deltaY * 0.35}px)`;

      // Jeśli przytrzymano i przeciągnięto w górę
      if (holdTriggered && deltaY < -35 && !this.isRecentsOpen) {
        this.openRecents();
        isTracking = false;
        this.resetHomeBarVisual();
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!isTracking) return;
      clearTimeout(holdTimer);
      const deltaY = e.clientY - startY;
      const elapsed = Date.now() - startTime;

      // Szybki ruch w górę -> powrót na pulpit (aplikacja zostaje w RAM)
      if (deltaY < -35) {
        if (holdTriggered || elapsed > 280) {
          this.openRecents();
        } else {
          this.goHome();
        }
      } else if (this.isRecentsOpen && Math.abs(deltaY) < 10) {
        this.closeRecents();
      }

      isTracking = false;
      this.resetHomeBarVisual();
    });
  }

  resetHomeBarVisual() {
    this.homeBarPill.style.transform = "translateY(0)";
    this.homeBarPill.style.background = "rgba(255, 255, 255, 0.85)";
  }

  updateSystemStats() {
    const count = this.runningApps.size;
    if (this.lockRamCount) this.lockRamCount.textContent = count;
    // Udostępnienie liczby procesów dla aplikacji Monitor Systemu
    window.GLASS_OS_STATS = {
      runningCount: count,
      apps: Array.from(this.runningApps.values()).map((x) => x.app.name)
    };
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.glassOS = new GlassOSKernel();
});
