/** Builds the app and turns its static output into the extension that Chrome loads, in `artifacts/extension`. */
import { execFileSync } from 'node:child_process'
import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { extensionRoot } from './serve-extension'

const root = join(import.meta.dirname, '..')
const pages = ['panel', 'color']

/** Chrome blocks inline scripts in an extension. These only announce modules that the entry imports anyway (meekojs/meeko#1014). */
const preloadScript = /<script data-meeko-preload="[^"]*">.*?<\/script>/gs
const inlineScript = /<script(?![^>]*\ssrc=)(?![^>]*type="application\/json")[^>]*>/

// Before the build: Meeko keeps every component that a file of the project names, and the last build names them all.
await rm(extensionRoot, { recursive: true, force: true })
execFileSync('bun', ['x', 'meeko', 'build', '.'], { cwd: root, stdio: 'inherit' })
await cp(join(root, '.meeko/output/static'), extensionRoot, { recursive: true })
// The panels do not navigate: neither the error page nor the data of a client navigation is ever read.
for (const file of ['404.html', ...pages.map((page) => `${page}/index.meeko.json`)]) await rm(join(extensionRoot, file), { force: true })
for (const page of pages) {
	const file = join(extensionRoot, page, 'index.html')
	const html = (await readFile(file, 'utf8')).replaceAll(preloadScript, '')
	if (inlineScript.test(html)) throw new Error(`${page}/index.html tiene un script en línea, que Chrome bloquea en una extensión.`)
	await writeFile(file, html)
}
console.log(`Extensión lista: ${extensionRoot}`)
