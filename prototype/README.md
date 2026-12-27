# Prototipo del panel con Meeko y `@meekojs/ui`

Responde a [meekojs/meeko#1004](https://github.com/meekojs/meeko/issues/1004): si el panel de DevTools puede ser una app de Meeko Framework con `adapter: 'static'`. No se publica ni entra en el ZIP de la extensión. Tiene la lista de instancias, el detalle, la edición de señales y los eventos; le faltan los formularios y el panel de color.

```sh
bun install                # en la raíz del repositorio y en esta carpeta
bun run build              # la extensión queda en artifacts/extension
bun run try                # la abre en Chrome for Testing sobre tests/fixture y la usa
bun run measure            # peso frente al panel actual
```

Lo que hace falta para que Chrome la acepte y no pese de más:

- `public/boot.js`: fija el tema, porque Chrome bloquea el script en línea de `theme: true`, y cambia `/index.html` por `/`, que sin eso se recarga sin parar.
- `modules/used-components.ts`: deja en el registro de `resolveComponent` sólo los componentes que usan las plantillas.
- `scripts/extension.ts`: quita del HTML el script en línea que precarga los módulos.
