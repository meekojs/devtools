import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

/** The extension that `bun run build` leaves ready: what Chrome loads, what the ZIP carries and what the tests open. */
export const extensionRoot = join(import.meta.dirname, '../artifacts/extension')

const contentTypes: Readonly<Record<string, string>> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }

export interface ExtensionServer extends AsyncDisposable {
	readonly url: string
}

/** Serves the built extension on a free local port, to open its pages without Chrome DevTools. */
export async function serveExtension(): Promise<ExtensionServer> {
	const server = createServer(async (request, response) => {
		// `normalize` on an absolute path never leaves the root.
		const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname))
		const type = contentTypes[extname(path)]
		const body = type && (await readFile(join(extensionRoot, path)).catch(() => undefined))
		if (body) response.writeHead(200, { 'Content-Type': type }).end(body)
		else response.writeHead(404).end()
	})
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('No se pudo abrir el servidor local.')
	return {
		url: `http://127.0.0.1:${address.port}`,
		async [Symbol.asyncDispose]() {
			server.closeAllConnections()
			await new Promise((resolve) => server.close(resolve))
		},
	}
}
