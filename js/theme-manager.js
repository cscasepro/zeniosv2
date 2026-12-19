/*!
 * ZenTheme — centralny Theme Manager ZenOS.
 *
 * Jedno źródło prawdy dla motywu i parametrów shaderów Liquid Glass.
 * Ładuj ten plik w dokumencie głównym i w KAŻDEJ aplikacji (iframe):
 *   <script src="../js/theme-manager.js"></script>
 *
 * - przechowuje stan {theme, params, rev} w localStorage (klucz zenos_theme_v1)
 * - ustawia zmienne CSS i data-theme na <html> dokumentu
 * - synchronizuje stan: dokument główny <-> iframe (postMessage) oraz storage event
 * - powiadamia subskrybentów (np. ZenGlass), którzy aktualizują renderer
 */
(function (global) {
  'use strict';

  var STORE_KEY = 'zenos_theme_v1';
  var MSG_SRC = 'ZEN_THEME';

  /* ------------------------------------------------------------------ */
  /* Parametry — WYŁĄCZNIE te, które obsługuje biblioteka (DEFAULTS),    */
  /* plus `intensity` = mnożnik liczony po stronie JS (nie uniform).     */
  /* ------------------------------------------------------------------ */
  var PARAMS = [
    { key: 'intensity',       group: 'effect',   label: 'Intensywność efektu szkła', min: 0,    max: 2,    step: 0.01,  unit: '×',  derived: true },
    { key: 'refraction',      group: 'effect',   label: 'Siła załamania światła',    min: 0,    max: 2,    step: 0.01 },
    { key: 'chromAberration', group: 'effect',   label: 'Aberracja chromatyczna',    min: 0,    max: 0.4,  step: 0.005 },
    { key: 'specular',        group: 'effect',   label: 'Refleksy (specular)',       min: 0,    max: 1.5,  step: 0.01 },
    { key: 'fresnel',         group: 'effect',   label: 'Efekt Fresnela',            min: 0,    max: 2,    step: 0.01 },
    { key: 'edgeHighlight',   group: 'effect',   label: 'Podświetlenie krawędzi',    min: 0,    max: 1.5,  step: 0.01 },

    { key: 'blurAmount',      group: 'material', label: 'Rozmycie tła',              min: 0,    max: 10,   step: 0.1 },
    { key: 'opacity',         group: 'material', label: 'Przezroczystość',           min: 0.3,  max: 1,    step: 0.01 },
    { key: 'saturation',      group: 'material', label: 'Nasycenie',                 min: -0.8, max: 1,    step: 0.01 },
    { key: 'brightness',      group: 'material', label: 'Jasność',                   min: -0.6, max: 0.6,  step: 0.01 },
    { key: 'tintStrength',    group: 'material', label: 'Chłodny odcień szkła',      min: 0,    max: 1,    step: 0.01 },
    { key: 'distortion',      group: 'material', label: 'Zniekształcenia',           min: 0,    max: 2,    step: 0.01 },

    { key: 'zRadius',         group: 'geometry', label: 'Głębia szkła (bevel)',      min: 4,    max: 80,   step: 1,     unit: 'px' },
    { key: 'cornerRadius',    group: 'geometry', label: 'Promień zaokrąglenia',      min: 6,    max: 60,   step: 1,     unit: 'px' },

    { key: 'shadowOpacity',   group: 'shadow',   label: 'Intensywność cieni',        min: 0,    max: 1,    step: 0.01 },
    { key: 'shadowSpread',    group: 'shadow',   label: 'Rozproszenie cienia',       min: 2,    max: 40,   step: 1,     unit: 'px' },
    { key: 'shadowOffsetY',   group: 'shadow',   label: 'Przesunięcie cienia',       min: 0,    max: 20,   step: 1,     unit: 'px' }
  ];
  var PARAM_BY_KEY = {};
  PARAMS.forEach(function (m) { PARAM_BY_KEY[m.key] = m; });
  var BEVEL_KEY = 'bevelMode'; // 0 = biconvex, 1 = dome (kopuła)

  /* ------------------------------------------------------------------ */
  /* Motywy                                                              */
  /* Szkło próbkuje tło sceny, więc „motyw” = tło sceny + parametry      */
  /* shadera (brightness/saturation/tint/opacity...) + zmienne CSS.      */
  /* ------------------------------------------------------------------ */
  var THEMES = {
    glass: {
      label: 'Liquid Glass', desc: 'Załamanie, refleksy, głębia', accent: '#5ac8fa',
      swatch: 'linear-gradient(135deg,#2b6cff,#ff5fa2 55%,#34e0c1)',
      legacy: { bg: '#050608', cardRgb: '22, 24, 30', text: '#f3f5f8', muted: 'rgba(243,245,248,0.60)' },
      vars: {
        'zen-base': '#0a1020', 'zen-a': 'rgba(43,108,255,.62)', 'zen-b': 'rgba(255,95,162,.50)', 'zen-c': 'rgba(52,224,193,.46)',
        'zen-grid': 'rgba(255,255,255,.075)', 'zen-text': '#f5f7fa', 'zen-muted': 'rgba(245,247,250,.64)',
        'zen-divider': 'rgba(255,255,255,.13)', 'zen-fallback': 'rgba(32,38,56,.58)', 'zen-border': 'rgba(255,255,255,.18)',
        'zen-press': 'rgba(255,255,255,.09)', 'zen-ctl': 'rgba(255,255,255,.16)', 'zen-fill': 'rgba(255,255,255,.34)',
        'zen-scrim': 'rgba(0,0,0,.42)'
      },
      scheme: 'dark',
      params: { intensity: 1, refraction: 0.69, chromAberration: 0.06, specular: 0.4, fresnel: 1, edgeHighlight: 0.55,
        blurAmount: 2, opacity: 1, saturation: 0.25, brightness: -0.12, tintStrength: 0.15, distortion: 0,
        zRadius: 40, cornerRadius: 28, bevelMode: 0, shadowOpacity: 0.3, shadowSpread: 10, shadowOffsetY: 2 }
    },
    dark: {
      label: 'Dark', desc: 'Ciemne powierzchnie szkła', accent: '#0a84ff',
      swatch: 'linear-gradient(135deg,#1b1e27,#0a0b0f)',
      legacy: { bg: '#050608', cardRgb: '22, 24, 30', text: '#f3f5f8', muted: 'rgba(243,245,248,0.60)' },
      vars: {
        'zen-base': '#0a0b10', 'zen-a': 'rgba(60,90,160,.34)', 'zen-b': 'rgba(90,70,150,.26)', 'zen-c': 'rgba(40,110,120,.24)',
        'zen-grid': 'rgba(255,255,255,.05)', 'zen-text': '#f3f5f8', 'zen-muted': 'rgba(243,245,248,.60)',
        'zen-divider': 'rgba(255,255,255,.10)', 'zen-fallback': 'rgba(24,26,34,.78)', 'zen-border': 'rgba(255,255,255,.12)',
        'zen-press': 'rgba(255,255,255,.07)', 'zen-ctl': 'rgba(255,255,255,.13)', 'zen-fill': 'rgba(255,255,255,.30)',
        'zen-scrim': 'rgba(0,0,0,.5)'
      },
      scheme: 'dark',
      params: { intensity: 1, refraction: 0.6, chromAberration: 0.04, specular: 0.22, fresnel: 1, edgeHighlight: 0.38,
        blurAmount: 3, opacity: 1, saturation: 0, brightness: -0.3, tintStrength: 0.3, distortion: 0,
        zRadius: 40, cornerRadius: 28, bevelMode: 0, shadowOpacity: 0.38, shadowSpread: 10, shadowOffsetY: 2 }
    },
    amoled: {
      label: 'AMOLED', desc: 'Głęboka czerń, szkło zachowane', accent: '#30d158',
      swatch: 'linear-gradient(135deg,#0b0b0b,#000)',
      legacy: { bg: '#000000', cardRgb: '12, 12, 14', text: '#f3f5f8', muted: 'rgba(243,245,248,0.58)' },
      vars: {
        'zen-base': '#000000', 'zen-a': 'rgba(48,209,88,.16)', 'zen-b': 'rgba(10,132,255,.14)', 'zen-c': 'rgba(255,255,255,.05)',
        'zen-grid': 'rgba(255,255,255,.06)', 'zen-text': '#eef1f5', 'zen-muted': 'rgba(238,241,245,.56)',
        'zen-divider': 'rgba(255,255,255,.09)', 'zen-fallback': 'rgba(10,10,12,.86)', 'zen-border': 'rgba(255,255,255,.11)',
        'zen-press': 'rgba(255,255,255,.06)', 'zen-ctl': 'rgba(255,255,255,.12)', 'zen-fill': 'rgba(255,255,255,.28)',
        'zen-scrim': 'rgba(0,0,0,.6)'
      },
      scheme: 'dark',
      params: { intensity: 1, refraction: 0.6, chromAberration: 0.04, specular: 0.2, fresnel: 1, edgeHighlight: 0.5,
        blurAmount: 3, opacity: 1, saturation: 0, brightness: -0.5, tintStrength: 0.2, distortion: 0,
        zRadius: 40, cornerRadius: 28, bevelMode: 0, shadowOpacity: 0.5, shadowSpread: 10, shadowOffsetY: 2 }
    },
    light: {
      label: 'Light', desc: 'Jasne szkło, ciemna typografia', accent: '#007aff',
      swatch: 'linear-gradient(135deg,#ffffff,#cfd9ee)',
      legacy: { bg: '#eef1f6', cardRgb: '255, 255, 255', text: '#111318', muted: 'rgba(17,19,24,0.62)' },
      vars: {
        'zen-base': '#e8eef8', 'zen-a': 'rgba(120,170,255,.55)', 'zen-b': 'rgba(255,170,205,.45)', 'zen-c': 'rgba(130,230,210,.42)',
        'zen-grid': 'rgba(20,30,60,.07)', 'zen-text': '#101319', 'zen-muted': 'rgba(16,19,25,.62)',
        'zen-divider': 'rgba(16,19,25,.11)', 'zen-fallback': 'rgba(255,255,255,.62)', 'zen-border': 'rgba(255,255,255,.7)',
        'zen-press': 'rgba(16,19,25,.07)', 'zen-ctl': 'rgba(16,19,25,.12)', 'zen-fill': 'rgba(16,19,25,.30)',
        'zen-scrim': 'rgba(235,240,250,.50)'
      },
      scheme: 'light',
      params: { intensity: 1, refraction: 0.69, chromAberration: 0.05, specular: 0.55, fresnel: 1, edgeHighlight: 0.7,
        blurAmount: 2, opacity: 1, saturation: 0.1, brightness: 0.1, tintStrength: 0, distortion: 0,
        zRadius: 40, cornerRadius: 28, bevelMode: 0, shadowOpacity: 0.18, shadowSpread: 10, shadowOffsetY: 2 }
    }
  };
  var THEME_ORDER = ['glass', 'dark', 'amoled', 'light'];
  var DEFAULT_THEME = 'glass';

  /* ------------------------------------------------------------------ */
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function snap(v, step) { var n = Math.round(v / step) * step; return +n.toFixed(4); }

  function sanitizeParams(theme, raw) {
    var base = THEMES[theme].params;
    var out = {};
    for (var k in base) { out[k] = base[k]; }
    if (raw && typeof raw === 'object') {
      PARAMS.forEach(function (m) {
        var v = Number(raw[m.key]);
        if (isFinite(v) && raw[m.key] !== null && raw[m.key] !== '') { out[m.key] = clamp(v, m.min, m.max); }
      });
      if (raw[BEVEL_KEY] === 0 || raw[BEVEL_KEY] === 1) { out[BEVEL_KEY] = raw[BEVEL_KEY]; }
    }
    return out;
  }

  function makeState(theme, rawParams, rev) {
    if (!THEMES[theme]) { theme = DEFAULT_THEME; }
    return { theme: theme, params: sanitizeParams(theme, rawParams), rev: rev || Date.now() };
  }

  var state = (function load() {
    try {
      var s = JSON.parse(global.localStorage.getItem(STORE_KEY) || 'null');
      if (s && THEMES[s.theme]) { return makeState(s.theme, s.params, Number(s.rev) || 1); }
    } catch (e) { /* brak dostępu do storage — działamy z domyślnymi */ }
    return makeState(DEFAULT_THEME, null, 1);
  })();

  var listeners = [];

  function persist() {
    try { global.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ---------------- CSS ---------------- */
  function applyToDocument(doc) {
    doc = doc || global.document;
    var root = doc && doc.documentElement;
    if (!root) { return; }
    var t = THEMES[state.theme];
    root.setAttribute('data-theme', state.theme);
    if (doc.body) { doc.body.setAttribute('data-theme', state.theme); }
    for (var k in t.vars) { root.style.setProperty('--' + k, t.vars[k]); }
    root.style.setProperty('--accent', t.accent);
    root.style.setProperty('--zen-radius', state.params.cornerRadius + 'px');
    root.style.colorScheme = t.scheme;
  }

  /* ---------------- rozgłaszanie ---------------- */
  function broadcast(skipWin) {
    var msg = { source: MSG_SRC, type: 'STATE', state: state };
    try {
      if (global.parent && global.parent !== global && global.parent !== skipWin) { global.parent.postMessage(msg, '*'); }
    } catch (e) { /* ignore */ }
    try {
      var frames = global.document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        var w = frames[i].contentWindow;
        if (w && w !== skipWin) { w.postMessage(msg, '*'); }
      }
    } catch (e) { /* ignore */ }
  }

  function commit(next, meta) {
    meta = meta || {};
    next.rev = Math.max(Date.now(), (state.rev || 0) + 1);
    state = next;
    persist();
    applyToDocument(global.document);
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state, meta); } catch (e) { console.error('ZenTheme listener error', e); }
    }
    if (!meta.silent) { broadcast(null); }
  }

  /** Przyjmij stan z zewnątrz (inny dokument / OS) tylko jeśli jest nowszy. */
  function adopt(ext, meta) {
    meta = meta || {};
    if (!ext || !THEMES[ext.theme]) { return false; }
    var rev = Number(ext.rev) || 0;
    if (rev <= (state.rev || 0)) { return false; }
    state = { theme: ext.theme, params: sanitizeParams(ext.theme, ext.params), rev: rev };
    persist();
    applyToDocument(global.document);
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state, { source: 'remote', silent: true }); } catch (e) { console.error(e); }
    }
    broadcast(meta.from || null);
    return true;
  }

  /* ---------------- API ---------------- */
  function setTheme(id, meta) {
    if (!THEMES[id]) { return; }
    commit(makeState(id, null, state.rev), Object.assign({ change: 'theme' }, meta));
  }
  function setParam(key, value, meta) {
    var m = PARAM_BY_KEY[key];
    var next = { theme: state.theme, params: Object.assign({}, state.params), rev: state.rev };
    if (m) {
      next.params[key] = clamp(snap(Number(value), m.step), m.min, m.max);
    } else if (key === BEVEL_KEY) {
      next.params[key] = Number(value) ? 1 : 0;
    } else { return; }
    if (next.params[key] === state.params[key]) { return; }
    commit(next, Object.assign({ change: 'param', key: key }, meta));
  }
  function resetParams(meta) {
    commit(makeState(state.theme, null, state.rev), Object.assign({ change: 'reset' }, meta));
  }

  /**
   * Konfiguracja shadera dla danej roli powierzchni.
   * Zwracane klucze = dokładnie klucze DEFAULTS biblioteki.
   */
  function roleConfig(role) {
    var p = state.params, k = p.intensity;
    var cfg = {
      blurAmount: p.blurAmount,
      refraction: p.refraction * k,
      chromAberration: p.chromAberration * k,
      edgeHighlight: p.edgeHighlight * k,
      specular: p.specular * k,
      fresnel: p.fresnel * k,
      distortion: p.distortion,
      cornerRadius: p.cornerRadius,
      zRadius: p.zRadius,
      opacity: p.opacity,
      saturation: p.saturation,
      tintStrength: p.tintStrength,
      brightness: p.brightness,
      shadowOpacity: p.shadowOpacity,
      shadowSpread: p.shadowSpread,
      shadowOffsetY: p.shadowOffsetY,
      bevelMode: p.bevelMode,
      floating: false,
      button: false
    };
    if (role === 'bar') { cfg.cornerRadius = 999; cfg.zRadius = Math.min(p.zRadius, 24); }
    else if (role === 'modal') { cfg.cornerRadius = Math.min(60, p.cornerRadius + 6); }
    return cfg;
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () { var i = listeners.indexOf(fn); if (i >= 0) { listeners.splice(i, 1); } };
  }

  function formatValue(meta, v) {
    var d = meta.step >= 1 ? 0 : (meta.step >= 0.1 ? 1 : 2);
    return v.toFixed(d) + (meta.unit ? (meta.unit === '×' ? '×' : ' ' + meta.unit) : '');
  }

  /* ---------------- synchronizacja między dokumentami ---------------- */
  global.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== MSG_SRC) { return; }
    if (d.type === 'STATE') {
      adopt(d.state, { from: e.source });
    } else if (d.type === 'REQUEST' && e.source) {
      try { e.source.postMessage({ source: MSG_SRC, type: 'STATE', state: state }, '*'); } catch (err) { /* ignore */ }
    }
  });
  global.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY || !e.newValue) { return; }
    try { adopt(JSON.parse(e.newValue), {}); } catch (err) { /* ignore */ }
  });

  function init() {
    applyToDocument(global.document);
    // aplikacja w iframe: poproś dokument nadrzędny o aktualny stan
    try {
      if (global.parent && global.parent !== global) {
        global.parent.postMessage({ source: MSG_SRC, type: 'REQUEST' }, '*');
      }
    } catch (e) { /* ignore */ }
  }
  if (global.document.readyState === 'loading') {
    // :root istnieje od razu, <body> dołączymy po załadowaniu
    applyToDocument(global.document);
    global.document.addEventListener('DOMContentLoaded', init);
  } else { init(); }

  global.ZenTheme = {
    THEMES: THEMES, THEME_ORDER: THEME_ORDER, PARAMS: PARAMS, BEVEL_KEY: BEVEL_KEY,
    getState: function () { return state; },
    setTheme: setTheme, setParam: setParam, resetParams: resetParams,
    adopt: adopt, roleConfig: roleConfig, subscribe: subscribe,
    applyToDocument: applyToDocument, formatValue: formatValue
  };
})(window);
