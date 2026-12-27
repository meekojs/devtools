# Repository Guidelines

Meeko DevTools: extensión de Chrome (Manifest V3) con un panel de DevTools para inspeccionar y editar componentes Meeko en desarrollo. JavaScript plano con tipos JSDoc comprobados por `tsc`; no hay compilación ni empaquetador. El núcleo vive en [meekojs/meeko](https://github.com/meekojs/meeko) y publica el protocolo en `@meekojs/meeko/devtools`.

## Estructura

- `manifest.json`, `devtools.*`, `panel.*`, `color.*`, `color-panel.js`, `protocol.js`, `icons/`: la extensión. `types.d.ts`: declaraciones de `chrome.devtools`.
- `package-zip.mjs`: empaqueta el ZIP (lista cerrada `EXTENSION_FILES`); `scripts/store-assets.mjs`: iconos y capturas de la ficha (con `assets/meeko-logo.png`); `store/`: textos y gráficos de Chrome Web Store, fuera del ZIP.
- `tests/*.test.js`: unitarias y de layout (`node:test`); `tests/installed.e2e.js`: extensión real en Chrome for Testing contra la app mínima de `tests/fixture/`.
- `.github/workflows/`: `ci.yml` (check y lint) y `publish-devtools.yml` (etiqueta `devtools-v<versión>`, debe coincidir con `manifest.json`).

## Comandos

Requiere Bun 1.5.0 y Node.js 24+: Bun instala, construye, comprueba los tipos y ejecuta las pruebas unitarias; ESLint, Prettier y la prueba con Chrome usan Node.js.

- `bun install`: instala dependencias.
- `bun run check`: pruebas unitarias y `tsc` con `checkJs`. `bun run lint` y `bun run format:check`: ESLint y Prettier (plugins publicados de Meeko).
- `bun run test:installed`: e2e con Chrome visible (necesita sesión gráfica, o `xvfb-run -a` en Linux; `bunx playwright-core install chromium` o `MEEKO_CHROME_FOR_TESTING`). No va en `check`.
- `bun run package:zip [--root-layout]`: ZIP en `artifacts/`. `bun run store:assets`: regenera gráficos de la ficha (`MEEKO_CHROME` indica Chrome).

## Cargar la extensión sin empaquetar

En `chrome://extensions` activa el modo de desarrollador, elige **Cargar descomprimida** y selecciona la raíz de este repositorio. Tras editar un archivo, **Recargar** y reabre DevTools. Para probarla, abre una app Meeko con Vite en desarrollo.

## Estilo

Identificadores en inglés; comentarios y texto de la interfaz en español, como el resto del repositorio. Prettier: tabuladores, comillas simples, sin punto y coma. La extensión no declara permisos: si eso cambia, actualiza `store/CHROMEWEBSTORE.md` y la política de privacidad. Los tipos del protocolo se importan de `@meekojs/meeko/devtools`; no los copies a mano.

## Pruebas

Añade regresiones de comportamiento y ejecuta sólo las pruebas afectadas: `node --test tests/<archivo>.test.js`. `layout.test.js` y `installed.e2e.js` se omiten o necesitan Chrome. Un cambio de protocolo se prueba subiendo `@meekojs/meeko` y ejecutando `check` y `test:installed`.

## Commits

Conventional Commits en español e imperativo (`fix(panel): corrige el foco de la lista`). Un commit por tarea, sólo con sus archivos. Cada tarea termina con su PR fusionada en `main`: sube la rama, abre la PR sin pedir permiso y fusiónala tú con un merge cuando no tenga conflictos y todos los checks estén en verde sobre su último commit. Deja abierta la que sea de otra persona o Diego haya pedido revisar. No crees etiquetas de publicación sin autorización de Diego. No subas secretos (los de Chrome Web Store viven en los secretos del repositorio).
