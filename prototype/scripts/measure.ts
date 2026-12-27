/** Size of the current panel and of the prototype: files, bytes and the ZIP that Chrome Web Store would get. */
import { glob, readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

// @ts-expect-error A JavaScript module without declarations.
import { createZip, EXTENSION_FILES } from '../../package-zip.mjs'

const repository = join(import.meta.dirname, '../..')
const artifacts = join(repository, 'prototype/artifacts')

async function measure(label: string, folder: string, files: readonly string[]): Promise<void> {
	const entries = await Promise.all(files.map(async (name) => ({ name, data: await readFile(join(folder, name)) })))
	const bytes: Record<string, number> = {}
	for (const { name, data } of entries) bytes[extname(name)] = (bytes[extname(name)] ?? 0) + data.length
	console.log(label, JSON.stringify({ files: entries.length, total: entries.reduce((sum, { data }) => sum + data.length, 0), zip: createZip(entries).length, ...bytes }))
}

const listed = async (folder: string): Promise<string[]> => (await Array.fromAsync(glob('**/*.*', { cwd: folder }))).sort()

await measure('actual   ', repository, EXTENSION_FILES)
await measure('prototipo', join(artifacts, 'extension'), await listed(join(artifacts, 'extension')))
