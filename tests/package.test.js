import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { crc32, inflateRawSync } from 'node:zlib'

import { EXTENSION_FILES, packageExtension } from '../package-zip.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
/** Archivos que `package-zip.mjs` mete en el ZIP de la tienda (su lista cerrada, sin el README). */
const packaged = EXTENSION_FILES

/** Lee ancho y alto de la cabecera IHDR de un PNG. */
async function pngSize(file) {
	const bytes = await readFile(join(root, file))
	assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', `${file} no es un PNG`)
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
		assert.equal(manifest[key], undefined, `el manifiesto declara ${key}`)
	}
})

test('cada icono declarado tiene su tamaño real y pesa poco', async () => {
	assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128'])
	for (const [size, file] of Object.entries(manifest.icons)) {
		const icon = await pngSize(file)
		assert.deepEqual([icon.width, icon.height], [Number(size), Number(size)], file)
		assert.ok(icon.bytes < 64 * 1024, `${file} pesa ${icon.bytes} B`)
	}
})

test('el ZIP incluye todo lo que la extensión carga y nada de desarrollo', async () => {
	assert.ok(packaged.includes('manifest.json'))
	const referenced = new Set([manifest.devtools_page, ...Object.values(manifest.icons)])
	for (const page of ['devtools.html', 'panel.html']) {
		for (const match of (await readFile(join(root, page), 'utf8')).matchAll(/(?:src|href)="([^"#:]+)"/g)) referenced.add(match[1])
	}
	for (const script of ['devtools.js', 'panel.js']) {
		const source = await readFile(join(root, script), 'utf8')
		for (const match of source.matchAll(/from '\.\/([^']+)'/g)) referenced.add(match[1])
		for (const match of source.matchAll(/'([\w/-]+\.(?:html|png|css|js))'/g)) referenced.add(match[1])
	}
	for (const file of referenced) assert.ok(packaged.includes(file), `${file} se usa en la extensión y no está en package-zip.mjs`)
	for (const file of packaged) {
		await readFile(join(root, file))
		assert.doesNotMatch(file, /^(?:tests|scripts|store|types|node_modules)\/|\.map$|\.md$|\.d\.ts$|tsconfig|package\.json/, `${file} no debe ir en el ZIP de la tienda`)
	}
})

test('los recursos de la ficha tienen las medidas que pide la tienda', async () => {
	const listing = await readFile(join(root, 'store/CHROMEWEBSTORE.md'), 'utf8')
	assert.ok(listing.includes(`**${manifest.name}**`), 'el nombre de la ficha no coincide con el manifiesto')
	const promo = await pngSize('store/promo-440x280.png')
	assert.deepEqual([promo.width, promo.height], [440, 280])
	const screenshots = [...listing.matchAll(/`(screenshot-[\w-]+\.png)`/g)].map((match) => match[1])
	assert.ok(screenshots.length >= 1 && screenshots.length <= 5)
	for (const file of screenshots) {
		const shot = await pngSize(`store/${file}`)
		assert.deepEqual([shot.width, shot.height], [1280, 800], file)
	}
})

test('el ZIP de la tienda es válido y lleva manifest.json en la raíz', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'meeko-devtools-zip-'))
	try {
		const { path, sha256 } = await packageExtension({ output: join(directory, 'store.zip'), rootLayout: true })
		assert.match(sha256, /^[0-9A-F]{64}$/)
		const zip = await readFile(path)
		const count = zip.readUInt16LE(zip.length - 22 + 10)
		let cursor = zip.readUInt32LE(zip.length - 22 + 16)
		const entries = new Map()
		for (let index = 0; index < count; index++) {
			const nameLength = zip.readUInt16LE(cursor + 28)
			const skip = nameLength + zip.readUInt16LE(cursor + 30) + zip.readUInt16LE(cursor + 32)
			const local = zip.readUInt32LE(cursor + 42)
			const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength)
			const data = inflateRawSync(zip.subarray(local + 30 + zip.readUInt16LE(local + 26), local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt32LE(cursor + 20)))
			assert.equal(crc32(data), zip.readUInt32LE(cursor + 16), `CRC de ${name}`)
			entries.set(name, data)
			cursor += 46 + skip
		}
		assert.deepEqual([...entries.keys()], packaged)
		assert.equal(JSON.parse(entries.get('manifest.json').toString('utf8')).version, manifest.version)
		await assert.rejects(packageExtension({ output: path, rootLayout: true }), /ya existe/)
	} finally {
		await rm(directory, { recursive: true, force: true })
	}
})
