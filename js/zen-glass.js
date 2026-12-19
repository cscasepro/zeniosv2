/*!
 * ZenGlass — wspólny „host” renderera Liquid Glass (WebGL) dla dokumentu.
 *
 * Wymaga (w tej kolejności): liquid-glass.js, theme-manager.js, zen-glass.js
 *
 * Kontrakt biblioteki, którego ten moduł pilnuje:
 *   - elementy szklane MUSZĄ być bezpośrednimi dziećmi `root`
 *   - elementy szklane oznaczamy atrybutem data-glass="card|bar|modal"
 *   - tło sceny (nieszklane dzieci root) musi być osobnym elementem, nie stylem root
 *
 * Jedna instancja na dokument. Instancja jest niszczona, gdy aplikacja jest
 * niewidoczna (zwalnia kontekst WebGL), i tworzona ponownie po powrocie.
 */
(function (global) {
  'use strict';

  var Lib = global.LiquidGlassLib;
  var T = global.ZenTheme;
  var html = global.document.documentElement;

  var ctx = { root: null, background: [], onMode: null };
  var inst = null;
  var initPromise = null;
  var active = true;       // czy aplikacja ma być renderowana
  var mounted = false;
  var mode = 'off';        // 'off' | 'pending' | 'webgl' | 'fallback'
  var unsubscribe = null;

  /* --- Poprawki w czasie działania (prototyp), bez modyfikowania pliku biblioteki --- */
  function patchLibrary() {
    if (!Lib || !Lib.LiquidGlass) { return; }
    var P = Lib.LiquidGlass.prototype;
    if (P.__zenPatched) { return; }
    P.__zenPatched = true;

    // refresh(): wymuś ponowne przechwycenie treści szyb + (opcjonalnie) tła i pełny render.
    // Biblioteka nie obserwuje zmian zmiennych CSS, więc po zmianie motywu trzeba to wywołać.
    if (typeof P.refresh !== 'function') {
      P.refresh = function (opts) {
        opts = opts || {};
        var self = this;
        if (opts.content !== false) { this.glassSet.forEach(function (el) { self._glassContentDirty.add(el); }); }
        (opts.background || []).forEach(function (el) {
          try { self.capture.captureElement(el, true); } catch (e) { /* ignore */ }
        });
        this._globalDirty = true;
      };
    }

    // Po odświeżeniu obrazu treści szyby trzeba przerysować szyby leżące nad nią
    // (biblioteka oznacza je tylko w momencie mutacji, czyli ZANIM nowy obraz powstanie).
    var orig = P._captureGlassContent;
    if (typeof orig === 'function') {
      P._captureGlassContent = async function (targets) {
        var res = await orig.call(this, targets);
        var list = targets ? Array.from(targets) : Array.from(this.glassSet);
        for (var i = 0; i < list.length; i++) {
          try { this._markGlassAndDependents(list[i]); } catch (e) { /* ignore */ }
        }
        return res;
      };
    }
  }

  function webglAvailable() {
    try {
      var c = global.document.createElement('canvas');
      var gl = c.getContext('webgl');
      if (!gl) { return false; }
      var ext = gl.getExtension('WEBGL_lose_context');
      if (ext) { ext.loseContext(); }
      return true;
    } catch (e) { return false; }
  }

  function setMode(m) {
    mode = m;
    html.classList.toggle('zen-gl', m === 'webgl');
    html.classList.toggle('zen-fallback', m === 'fallback');
    if (ctx.onMode) { try { ctx.onMode(m); } catch (e) { /* ignore */ } }
  }

  function glassElements() {
    return Array.prototype.filter.call(ctx.root.children, function (el) { return el.hasAttribute('data-glass'); });
  }

  // Konfiguracja każdego elementu trafia do data-config (biblioteka obserwuje ten atrybut).
  function writeConfigs() {
    glassElements().forEach(function (el) {
      var s = JSON.stringify(T.roleConfig(el.getAttribute('data-glass')));
      if (el.getAttribute('data-config') !== s) { el.setAttribute('data-config', s); }
    });
  }

  function teardown(i) {
    if (!i) { return; }
    var gl = null;
    try { gl = i.renderer && i.renderer.gl; } catch (e) { /* ignore */ }
    try { i.destroy(); } catch (e) { console.warn('ZenGlass: destroy error', e); }
    // natychmiast zwolnij kontekst WebGL (nie czekaj na GC)
    try { var ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) { ext.loseContext(); } } catch (e) { /* ignore */ }
  }

  function start() {
    if (!mounted || !active) { return Promise.resolve(null); }
    if (inst) { return Promise.resolve(inst); }
    if (initPromise) { return initPromise; }
    if (!Lib || !webglAvailable()) {
      if (!Lib) { console.error('ZenGlass: brak LiquidGlassLib — zbuduj js/liquid-glass.js (tools/build-liquid-glass.js).'); }
      setMode('fallback');
      return Promise.resolve(null);
    }
    patchLibrary();
    writeConfigs();
    setMode('pending');
    initPromise = Lib.LiquidGlass.init({
      root: ctx.root,
      glassElements: glassElements(),
      defaults: T.roleConfig('card')
    }).then(function (i) {
      initPromise = null;
      if (!active || !mounted) { teardown(i); setMode('off'); return null; }
      inst = i;
      // dwie klatki zapasu, żeby pierwszy render szkła pojawił się zanim zdejmiemy CSS-owy zapas
      global.requestAnimationFrame(function () { global.requestAnimationFrame(function () { if (inst === i) { setMode('webgl'); } }); });
      return i;
    }).catch(function (err) {
      console.error('ZenGlass: inicjalizacja renderera nie powiodła się:', err);
      initPromise = null;
      setMode('fallback');
      return null;
    });
    return initPromise;
  }

  function stop() {
    var i = inst;
    inst = null;
    teardown(i);
    if (mounted) { setMode('off'); }
  }

  function onThemeChange(state, meta) {
    writeConfigs();
    if (!inst) { return; }
    inst.defaults = Object.assign({}, Lib.DEFAULTS, T.roleConfig('card'));
    // Zmiana parametru shadera (suwak) wymaga tylko przerysowania szyb.
    // Zmiana MOTYWU zmienia kolory CSS, więc trzeba też ponownie przechwycić tło i treść szyb.
    var full = !meta || meta.change === 'theme' || meta.source === 'remote';
    if (full) { inst.refresh({ background: ctx.background }); }
    else { inst.refresh({ content: false }); }
  }

  /* ------------------------------ API ------------------------------ */
  function mount(opts) {
    if (mounted) { return start(); }
    ctx.root = opts.root;
    ctx.background = opts.background || [];
    ctx.onMode = opts.onMode || null;
    mounted = true;
    unsubscribe = T.subscribe(onThemeChange);
    return start();
  }

  function setActive(on) {
    on = !!on;
    if (on === active) { return; }
    active = on;
    if (!mounted) { return; }
    if (on) { start(); } else { stop(); }
  }

  function destroy() {
    mounted = false;
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    stop();
    setMode('off');
  }

  /** Wywołaj, gdy zmieniła się treść, której biblioteka nie widzi (np. zmiana obrazka JS-em). */
  function refresh() {
    if (inst) { inst.refresh({ background: ctx.background }); }
  }

  global.ZenGlass = {
    mount: mount, destroy: destroy, setActive: setActive, refresh: refresh,
    getMode: function () { return mode; },
    getFps: function () { return inst ? inst.fps : 0; },
    isActive: function () { return active; }
  };

  /* --- widoczność: karta ukryta albo komunikat od systemu operacyjnego --- */
  global.document.addEventListener('visibilitychange', function () { setActive(!global.document.hidden); });
  global.addEventListener('pagehide', destroy);
  global.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== 'GLASS_OS') { return; }
    if (d.type === 'APP_VISIBILITY') { setActive(d.visible !== false); }
    else if (d.type === 'APP_PAUSE') { setActive(false); }
    else if (d.type === 'APP_RESUME') { setActive(true); }
  });
})(window);
