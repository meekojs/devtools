# Repository Guidelines

Meeko DevTools: extensión de Chrome (Manifest V3) con un panel de DevTools para inspeccionar y editar componentes Meeko en desarrollo. Los paneles son una app Meeko Framework (`adapter: 'static'`) con `@meekojs/ui`, en TypeScript. El núcleo vive en [meekojs/meeko](https://github.com/meekojs/meeko) y publica el protocolo en `@meekojs/meeko/devtools`.

## Estructura

- `app/pages/panel.meeko` y `app/pages/color.meeko`: la pestaña **Meeko** y el panel lateral **Meeko Color**. `app/components/`: sus piezas. `app/composables/`: lo que leen de la página inspeccionada. `app/utils/`: lógica pura (protocolo, contraste, textos). `app/chrome.d.ts`: declaraciones de `chrome.devtools`.
- `public/`: lo que la extensión carga sin compilar: `manifest.json`, `devtools.*` (registra los paneles), `boot.js` (tema) e `icons/`.
- `scripts/build-extension.ts`: compila en `artifacts/extension`; `scripts/package-zip.ts`: ZIP de esa carpeta; `scripts/store-assets.ts`: iconos y capturas de la ficha (con `assets/meeko-logo.png`); `store/`: textos y gráficos de Chrome Web Store, fuera del ZIP.
- `tests/*.test.ts`: lógica y paneles compilados en Chrome; `tests/installed.e2e.ts`: extensión real en Chrome for Testing contra la app mínima de `tests/fixture/`; `tests/support/`: la app de ejemplo y el acceso a Chrome DevTools.
- `.github/workflows/`: `ci.yml` (check y lint) y `publish-devtools.yml` (etiqueta `devtools-v<versión>`, debe coincidir con `public/manifest.json`).

## Comandos

Requiere Bun 1.5.0 y Node.js 24+: Bun instala, construye, comprueba los tipos y ejecuta las pruebas; Meeko, ESLint y Prettier usan Node.js.

- `bun install`: instala dependencias.
- `bun run build`: compila la extensión en `artifacts/extension` y comprueba los tipos de la app y de las pruebas.
- `bun run check`: compila, comprueba los tipos de `scripts/` y ejecuta las pruebas. `bun run lint` y `bun run format:check`: ESLint y Prettier (plugins publicados de Meeko).
- `bun run test:installed`: e2e con Chrome visible (necesita sesión gráfica, o `xvfb-run -a` en Linux; `bunx playwright-core install chromium` o `MEEKO_CHROME_FOR_TESTING`). No va en `check`.
- `bun run package:zip [--root-layout]`: compila y deja el ZIP en `artifacts/`. `bun run store:assets`: regenera gráficos de la ficha (`MEEKO_CHROME` indica Chrome).

## Cargar la extensión sin empaquetar

En `chrome://extensions` activa el modo de desarrollador, elige **Cargar descomprimida** y selecciona `artifacts/extension`, la carpeta que deja `bun run build`. Tras editar un archivo, compila, pulsa **Recargar** y reabre DevTools. Para probarla, abre una app Meeko con Vite en desarrollo.

## Límites de una extensión

- Chrome bloquea los scripts en línea: el tema va en `public/boot.js`, y `build-extension.ts` quita los que escribe Meeko ([meeko#1014](https://github.com/meekojs/meeko/issues/1014)).
- Los valores de la página inspeccionada no son fiables: pasan por `normalizeSnapshot` o `normalizeColorData` y se pintan siempre como texto.
- `collectColorData` se envía a la página con `toString()`: no puede usar nada de fuera de la función.

## Estilo

Identificadores en inglés; comentarios y texto de la interfaz en español, como el resto del repositorio. Prettier: tabuladores, comillas simples, sin punto y coma. La extensión no declara permisos: si eso cambia, actualiza `store/CHROMEWEBSTORE.md` y la política de privacidad. Los tipos del protocolo se importan de `@meekojs/meeko/devtools`; no los copies a mano.

## Pruebas

Añade regresiones de comportamiento y ejecuta sólo las pruebas afectadas: `bun run build && bun test tests/<archivo>.test.ts`. Las de los paneles abren lo compilado y se omiten sin Chrome (`MEEKO_CHROME`, el de Windows o el de `bunx playwright-core install chromium`). Un cambio de protocolo se prueba subiendo `@meekojs/meeko` y ejecutando `check` y `test:installed`.

## Commits

Conventional Commits en español e imperativo (`fix(panel): corrige el foco de la lista`). Un commit por tarea, sólo con sus archivos. Cada tarea termina con su PR fusionada en `main`: sube la rama, abre la PR sin pedir permiso y fusiónala tú con un merge cuando no tenga conflictos y todos los checks estén en verde sobre su último commit. Deja abierta la que sea de otra persona o Diego haya pedido revisar. No crees etiquetas de publicación sin autorización de Diego. No subas secretos (los de Chrome Web Store viven en los secretos del repositorio).
