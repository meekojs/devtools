# Publicación de Meeko DevTools

Los workflows de tiendas están configurados pero inactivos: cada paso de publicación comprueba si existe su secreto y, si falta, se omite con un aviso en el resumen de la ejecución en lugar de fallar. Las pruebas previas se ejecutan siempre.

Los secretos se guardan en **Settings → Secrets and variables → Actions → Repository secrets** del repositorio `meekojs/devtools`, con los nombres exactos de las tablas siguientes. No se guardan en el repositorio, en `.env` versionados ni en la documentación.

## Chrome Web Store

`publish-devtools.yml` comprueba que `devtools-v<versión>` coincide con `public/manifest.json`. Ejecuta `bun run check`, `bun run lint` y la prueba de la extensión instalada en Chrome for Testing. Después empaqueta la extensión que pasó las pruebas en un ZIP con `manifest.json` en la raíz, como exige la tienda. Otro job, el único con acceso a los secretos, lo sube y lo envía a revisión mediante la [API v2 de Chrome Web Store](https://developer.chrome.com/docs/webstore/using-api). La versión 1.1 de la API está obsoleta; la v2 identifica cada elemento por publisher, por lo que hace falta `CHROME_PUBLISHER_ID`. La publicación sólo ocurre si existen los cinco secretos; con una configuración incompleta el job avisa qué nombres faltan y no publica.

| Secreto                | Uso                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `CHROME_EXTENSION_ID`  | ID del elemento Meeko DevTools en la tienda.                                                           |
| `CHROME_PUBLISHER_ID`  | ID del publisher, visible en **Publisher → Settings** del panel de desarrollador.                      |
| `CHROME_CLIENT_ID`     | ID del cliente OAuth de Google Cloud.                                                                  |
| `CHROME_CLIENT_SECRET` | Secreto de ese cliente OAuth.                                                                          |
| `CHROME_REFRESH_TOKEN` | Refresh token de la cuenta propietaria con el ámbito `https://www.googleapis.com/auth/chromewebstore`. |

Alta:

1. Registra la cuenta de desarrollador en el [panel de Chrome Web Store](https://chrome.google.com/webstore/devconsole) y paga la cuota única de registro.
2. La API sólo actualiza elementos existentes: la primera versión se sube a mano desde el panel con el ZIP de `bun run package:zip --root-layout`, completando la ficha con los textos, capturas y respuestas de [`store/CHROMEWEBSTORE.md`](store/CHROMEWEBSTORE.md) y la política de privacidad de la [documentación](https://meekojs.com/docs/devtools#privacidad). El ID que asigna la tienda es `CHROME_EXTENSION_ID`.
3. En [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto y habilita **Chrome Web Store API**.
4. Configura la pantalla de consentimiento OAuth como **External** y publícala en producción. Si queda en modo de prueba, Google caduca el refresh token a los siete días.
5. En **Credentials → Create credentials → OAuth client ID**, crea un cliente **Web application** con `https://developers.google.com/oauthplayground` como URI de redirección autorizada. Obtendrás `CHROME_CLIENT_ID` y `CHROME_CLIENT_SECRET`.
6. En [OAuth Playground](https://developers.google.com/oauthplayground), marca **Use your own OAuth credentials** con ese cliente, autoriza el ámbito `https://www.googleapis.com/auth/chromewebstore` con la cuenta propietaria de la extensión y pulsa **Exchange authorization code for tokens**. El valor `refresh_token` es `CHROME_REFRESH_TOKEN`.
7. Copia el ID de publisher desde **Publisher → Settings** como `CHROME_PUBLISHER_ID`.

La tienda revisa cada envío; el workflow termina cuando la subida se acepta y el envío queda en revisión, no cuando la versión es pública. Si se cambió la visibilidad en el panel, publica una vez a mano antes de volver a usar la API.

## Publicar una versión

1. Sube la versión en `public/manifest.json` y `package.json`, y anótala en `CHANGELOG.md`.
2. Tras comprobar que CI pasó en `main`, crea la etiqueta `devtools-v<versión>` sobre ese commit y súbela.
3. Revisa la ejecución: si faltan secretos, el job avisa de cuáles y no publica. La tienda revisa cada envío antes de hacerlo público.
