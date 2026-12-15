const WEATHER_ICON_PRESETS = {
  clear_day: {
    accent: "#ffd60a",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5"></circle>
        <line x1="12" y1="2" x2="12" y2="4.5"></line>
        <line x1="12" y1="19.5" x2="12" y2="22"></line>
        <line x1="4.93" y1="4.93" x2="6.7" y2="6.7"></line>
        <line x1="17.3" y1="17.3" x2="19.07" y2="19.07"></line>
        <line x1="2" y1="12" x2="4.5" y2="12"></line>
        <line x1="19.5" y1="12" x2="22" y2="12"></line>
        <line x1="4.93" y1="19.07" x2="6.7" y2="17.3"></line>
        <line x1="17.3" y1="6.7" x2="19.07" y2="4.93"></line>
      </svg>
    `
  },
  clear_night: {
    accent: "#5e5ce6",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
      </svg>
    `
  },
  partly_cloudy: {
    accent: "#64d2ff",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3v2M5.6 5.6l1.4 1.4M3 12h2M17.5 19H9a4.5 4.5 0 1 1 .9-8.9A5.5 5.5 0 0 1 20.4 12a3.5 3.5 0 0 1-2.9 7z"></path>
      </svg>
    `
  },
  cloudy: {
    accent: "#8e8e93",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17.5 19H9a5 5 0 1 1 .9-9.9A6 6 0 0 1 21.4 11a4 4 0 0 1-3.9 8z"></path>
      </svg>
    `
  },
  rain: {
    accent: "#0a84ff",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17.5 15H9a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 20.4 8a3.5 3.5 0 0 1-2.9 7z"></path>
        <line x1="9" y1="18" x2="8" y2="21"></line>
        <line x1="13" y1="18" x2="12" y2="21"></line>
        <line x1="17" y1="18" x2="16" y2="21"></line>
      </svg>
    `
  },
  snow: {
    accent: "#70d7ff",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17.5 15H9a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 20.4 8a3.5 3.5 0 0 1-2.9 7z"></path>
        <circle cx="9" cy="19" r="1"></circle>
        <circle cx="13" cy="20.5" r="1"></circle>
        <circle cx="17" cy="19" r="1"></circle>
      </svg>
    `
  },
  storm: {
    accent: "#bf5af2",
    svg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17.5 15H9a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 20.4 8a3.5 3.5 0 0 1-2.9 7z"></path>
        <polyline points="13 15 10.5 19 13.5 19 11.5 22.5"></polyline>
      </svg>
    `
  }
};

function getInitialWeatherPreset() {
  try {
    const key = localStorage.getItem("glassos_weather_icon_v1") || "partly_cloudy";
    return WEATHER_ICON_PRESETS[key] || WEATHER_ICON_PRESETS.partly_cloudy;
  } catch {
    return WEATHER_ICON_PRESETS.partly_cloudy;
  }
}

const initialWeather = getInitialWeatherPreset();

const APPS_REGISTRY = [
  {
    id: "settings",
    name: "Ustawienia",
    entry: "apps/settings.html",
    accent: "#0a84ff",
    iconSvg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    `
  },
  {
    id: "notes",
    name: "Notatnik",
    entry: "apps/notes.html",
    accent: "#ffd60a",
    iconSvg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="8" y1="13" x2="16" y2="13"></line>
        <line x1="8" y1="17" x2="13" y2="17"></line>
      </svg>
    `
  },
  {
    id: "clock",
    name: "Zegar",
    entry: "apps/clock.html",
    accent: "#ff9f0a",
    iconSvg: `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9"></circle>
        <polyline points="12 7 12 12 15.5 14"></polyline>
      </svg>
    `
  },
  {
    id: "weather",
    name: "Pogoda",
    entry: "apps/weather.html",
    accent: initialWeather.accent,
    iconSvg: initialWeather.svg
  }
];

window.updateWeatherAppIcon = function updateWeatherAppIcon(conditionKey) {
  const preset = WEATHER_ICON_PRESETS[conditionKey] || WEATHER_ICON_PRESETS.partly_cloudy;
  try {
    localStorage.setItem("glassos_weather_icon_v1", conditionKey);
  } catch {
    // ignoruj
  }

  const weatherApp = APPS_REGISTRY.find((app) => app.id === "weather");
  if (!weatherApp) return;

  weatherApp.accent = preset.accent;
  weatherApp.iconSvg = preset.svg;

  if (window.glassOS && typeof window.glassOS.renderHomeScreen === "function") {
    window.glassOS.renderHomeScreen();
  }
};
