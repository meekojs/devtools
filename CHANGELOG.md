# Changelog

Los cambios de la extensión Meeko DevTools. La versión de la extensión (`public/manifest.json`) es independiente de la del paquete npm `@meekojs/meeko`.

## Sin publicar

- Los dos paneles son ahora una aplicación Meeko con `@meekojs/ui`, con las mismas funciones ([meeko#1037](https://github.com/meekojs/meeko/issues/1037)):
  - La lista, el detalle y los eventos se desplazan por separado y sus bordes se arrastran.
  - Los filtros de eventos por tipo son una sola elección: todos, señales o navegación y datos.
  - El valor de un evento ocupa una línea, y el estado de un formulario se resume en un dato.
  - El tema cambia a la vez que el de Chrome DevTools.
- La extensión se compila: se carga `artifacts/extension`, que deja `bun run build`, y no la raíz del repositorio. El ZIP pasa de 57 KB a unos 500 KB, más de la mitad por la letra Geist.
- Una lectura desde una condición se nombra `if`, no `if:when`, su alias obsoleto ([meeko#873](https://github.com/meekojs/meeko/issues/873)).

## 1.0.0 — 2026-12-24

Primera versión para Chrome Web Store.

- **Meeko Color** reconoce los tonos de `@meekojs/ui` 3.0, `ui-tone-*`, además de los `tone-*` de la 2.x ([meeko#812](https://github.com/meekojs/meeko/issues/812)).
- Comprobada con `@meekojs/meeko` 2.0: el protocolo no cambia y el panel funciona igual con aplicaciones de la 1.x y de la 2.0.
- Traslado: la extensión sale del monorepo [meekojs/meeko](https://github.com/meekojs/meeko) (`packages/devtools`) a este repositorio. No cambian el nombre, el id ni la versión de la extensión, ni los archivos que empaqueta.
- Los tipos del protocolo se importan de `@meekojs/meeko/devtools` (devDependency `@meekojs/meeko`). Se eliminan el generador `scripts/protocol-types.mjs`, `types/protocol.d.ts`, su prueba y el script `types`.
- `package-zip.ps1` se sustituye por `package-zip.mjs` (Node, sin `pwsh`): `pnpm run package:zip [-- --output <ruta>.zip] [--root-layout]`.
- La prueba `tests/installed.e2e.js` usa una aplicación mínima propia (`tests/fixture/`) en vez de `examples/vite` del núcleo.
- CI propio (`ci.yml`) y publicación en Chrome Web Store (`publish-devtools.yml`, etiqueta `devtools-v<versión>`) en este repositorio.
