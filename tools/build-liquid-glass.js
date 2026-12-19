#!/usr/bin/env node
/*
 * Zamienia oryginalny bundle ESM biblioteki Liquid Glass (ten z `export { DEFAULTS, LiquidGlass, ... }`)
 * na zwykły skrypt przeglądarkowy: js/liquid-glass.js  ->  window.LiquidGlassLib
 *
 * Użycie:
 *   node tools/build-liquid-glass.js ścieżka/do/oryginalnego/index.js
 *
 * Plik źródłowy NIE jest modyfikowany. Kod biblioteki zostaje bez zmian —
 * jest tylko owinięty w IIFE (żeby jej nazwy globalne, np. `px`, `cache`, `uuid`,
 * nie kolidowały z kodem aplikacji) i wystawiony jako window.LiquidGlassLib.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src) { console.error('Podaj ścieżkę do oryginalnego pliku biblioteki.'); process.exit(1); }

let code = fs.readFileSync(src, 'utf8');

const exportRe = /export\s*\{([^}]*)\}\s*;?/;
const m = code.match(exportRe);
if (!m) { console.error('Nie znaleziono bloku `export { ... }` — to nie jest oczekiwany bundle.'); process.exit(2); }

const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
for (const need of ['DEFAULTS', 'LiquidGlass']) {
  if (!names.includes(need)) { console.error('Brak eksportu: ' + need); process.exit(3); }
}
if ((code.match(/export\s*\{/g) || []).length !== 1) { console.error('Oczekiwano dokładnie jednego bloku export.'); process.exit(4); }

code = code.replace(exportRe, '');
code = code.replace(/\/\/# sourceMappingURL=.*$/m, '');

const out =
  '/* LiquidGlass — wersja przeglądarkowa zbudowana z oryginalnego bundla (tools/build-liquid-glass.js). */\n' +
  '(function () {\n' +
  code + '\n' +
  'window.LiquidGlassLib = { ' + names.join(', ') + ' };\n' +
  '})();\n';

const dest = path.join(__dirname, '..', 'js', 'liquid-glass.js');
fs.writeFileSync(dest, out);
console.log('OK -> ' + dest + ' (' + out.length + ' znaków), eksporty: ' + names.join(', '));
