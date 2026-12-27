/**
 * Turns the output of the static adapter into an extension that Chrome loads, in `artifacts/extension`.
 * With `--raw` it only copies it, to see what Chrome complains about.
 */
import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const raw = process.argv.includes('--raw')
const target = join(root, 'artifacts', raw ? 'raw' : 'extension')

await rm(target, { recursive: true, force: true })
await cp(join(root, '.meeko/output/static'), target, { recursive: true })

if (!raw) {
	await rm(join(target, '404.html'))
	// Chrome blocks inline scripts in an extension. This one only announces modules that the entry imports anyway.
	const page = join(target, 'index.html')
	const html = await readFile(page, 'utf8')
	await writeFile(page, html.replaceAll(/<script data-meeko-preload="[^"]*">.*?<\/script>/gs, ''))
}
console.log(target)
