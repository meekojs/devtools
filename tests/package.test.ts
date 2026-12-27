import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import test from 'node:test'
import { crc32, inflateRawSync } from 'node:zlib'

import { extensionFiles, packageExtension } from '../scripts/package-zip'
import { extensionRoot } from '../scripts/serve-extension'

interface Manifest {
	readonly manifest_version: number
	readonly name: string
	readonly version: string
	readonly description: string
	readonly devtools_page: string
	readonly icons: Readonly<Record<string, string>>
}

const root = join(import.meta.dirname, '..')
const packaged = await extensionFiles()
const readBuilt = (file: string) => readFile(join(extensionRoot, file), 'utf8')
const manifest = JSON.parse(await readBuilt('manifest.json')) as Manifest

/** Lee ancho y alto de la cabecera IHDR de un PNG. */
async function pngSize(path: string): Promise<{ width: number; height: number; bytes: number }> {
	const bytes = await readFile(path)
	assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', `${path} no es un PNG`)
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length }
}

test('el manifiesto cumple los requisitos de Chrome Web Store', () => {
	assert.equal(manifest.manifest_version, 3)
	assert.match(manifest.version, /^\d+(\.\d+){0,3}$/)
	assert.ok(manifest.name.length <= 75, 'el nombre supera los 75 caracteres de la ficha')
	assert.ok(manifest.description.length <= 132, 'la descripción supera los 132 caracteres')
	// La ficha declara que la extensión no pide permisos ni accede a sitios: si esto cambia, hay que
	// actualizar store/CHROMEWEBSTORE.md, la política de privacidad y el formulario de la tienda.
	for (const key of ['permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions', 'content_scripts', 'background', 'externally_connectable', 'web_accessible_resources']) {
		assert.equal(key in manifest, false, `el manifiesto declara ${key}`)
	}
})

test('cada icono declarado tiene su tamaño real y pesa poco', async () => {
	assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128'])
	for (const [size, file] of Object.entries(manifest.icons)) {
		const icon = await pngSize(join(extensionRoot, file))
		assert.deepEqual([icon.width, icon.height], [Number(size), Number(size)], file)
		assert.ok(icon.bytes < 64 * 1024, `${file} pesa ${icon.bytes} B`)
	}
})

test('la extensión compilada incluye todo lo que carga, y nada de desarrollo', async () => {
	const referenced = new Set([manifest.devtools_page, ...Object.values(manifest.icons)])
	for (const match of (await readBuilt('devtools.js')).matchAll(/'([\w/-]+\.(?:html|png))'/g)) referenced.add(match[1]!)
	for (const file of packaged) {
		const relative = (path: string) => (path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(file), path))
		if (file.endsWith('.html')) for (const match of (await readBuilt(file)).matchAll(/\s(?:src|href)="([^"#:]+)"/g)) referenced.add(relative(match[1]!))
		if (file.endsWith('.css')) for (const match of (await readBuilt(file)).matchAll(/url\(["']?(?!data:|#)([^"')]+)/g)) referenced.add(relative(match[1]!))
		if (file.endsWith('.js')) for (const match of (await readBuilt(file)).matchAll(/(?:from|import)\s*\(?["'`](\.[^"'`]+\.js)["'`]/g)) referenced.add(relative(match[1]!))
		assert.match(file, /^(?:manifest\.json|(?:[\w./-]+)\.(?:html|js|css|png|svg|woff2))$/, `${file} no debe ir en la extensión`)
	}
	assert.ok(referenced.size > 20, 'la prueba no encuentra las referencias')
	for (const file of referenced) assert.ok(packaged.includes(file), `${file} se usa en la extensión y no está compilado`)
})

test('las páginas no llevan código en línea ni remoto, que Chrome bloquea en una extensión', async () => {
	const pages = packaged.filter((file) => file.endsWith('.html'))
	assert.deepEqual(pages, ['color/index.html', 'devtools.html', 'panel/index.html'])
	for (const page of pages) {
		const html = await readBuilt(page)
		for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="(?!https?:|\/\/)|type="application\/json"/, page)
		assert.doesNotMatch(html, /\son[a-z]+="/, page)
	}
})

test('los recursos de la ficha tienen las medidas que pide la tienda', async () => {
	const listing = await readFile(join(root, 'store/CHROMEWEBSTORE.md'), 'utf8')
	assert.ok(listing.includes(`**${manifest.name}**`), 'el nombre de la ficha no coincide con el manifiesto')
	const promo = await pngSize(join(root, 'store/promo-440x280.png'))
	assert.deepEqual([promo.width, promo.height], [440, 280])
	const screenshots = [...listing.matchAll(/`(screenshot-[\w-]+\.png)`/g)].map((match) => match[1]!)
	assert.ok(screenshots.length >= 1 && screenshots.length <= 5)
	for (const file of screenshots) {
		const shot = await pngSize(join(root, 'store', file))
		assert.deepEqual([shot.width, shot.height], [1280, 800], file)
	}
})

test('el ZIP de la tienda es válido, reproducible y lleva manifest.json en la raíz', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'meeko-devtools-zip-'))
	try {
		const { path, sha256 } = await packageExtension({ output: join(directory, 'store.zip'), rootLayout: true })
		assert.match(sha256, /^[0-9A-F]{64}$/)
		assert.equal((await packageExtension({ output: join(directory, 'again.zip'), rootLayout: true })).sha256, sha256)
		const zip = await readFile(path)
		const count = zip.readUInt16LE(zip.length - 22 + 10)
		let cursor = zip.readUInt32LE(zip.length - 22 + 16)
		const entries = new Map<string, Buffer>()
		for (let index = 0; index < count; index++) {
			const nameLength = zip.readUInt16LE(cursor + 28)
			const local = zip.readUInt32LE(cursor + 42)
			const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength)
			const start = local + 30 + zip.readUInt16LE(local + 26)
			const data = inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(cursor + 20)))
			assert.equal(crc32(data), zip.readUInt32LE(cursor + 16), `CRC de ${name}`)
			entries.set(name, data)
			cursor += 46 + nameLength + zip.readUInt16LE(cursor + 30) + zip.readUInt16LE(cursor + 32)
		}
		assert.deepEqual([...entries.keys()], packaged)
		assert.equal((JSON.parse(entries.get('manifest.json')!.toString('utf8')) as Manifest).version, manifest.version)
		await assert.rejects(packageExtension({ output: path, rootLayout: true }), /ya existe/)
	} finally {
		await rm(directory, { recursive: true, force: true })
	}
})
