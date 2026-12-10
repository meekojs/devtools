# Changelog

Los cambios de la extensión Meeko DevTools. La versión de la extensión (`manifest.json`) es independiente de la del paquete npm `@meekojs/meeko`.

## Sin publicar

- Traslado: la extensión sale del monorepo [meekojs/meeko](https://github.com/meekojs/meeko) (`packages/devtools`) a este repositorio. No cambian el nombre, el id ni la versión de la extensión, ni los archivos que empaqueta.
- Los tipos del protocolo se importan de `@meekojs/meeko/devtools` (devDependency `@meekojs/meeko` `^1.17.0`). Se eliminan el generador `scripts/protocol-types.mjs`, `types/protocol.d.ts`, su prueba y el script `types`.
- `package-zip.ps1` se sustituye por `package-zip.mjs` (Node, sin `pwsh`): `pnpm run package:zip [-- --output <ruta>.zip] [--root-layout]`.
- La prueba `tests/installed.e2e.js` usa una aplicación mínima propia (`tests/fixture/`) en vez de `examples/vite` del núcleo.
- CI propio (`ci.yml`) y publicación en Chrome Web Store (`publish-devtools.yml`, etiqueta `devtools-v<versión>`) en este repositorio.
