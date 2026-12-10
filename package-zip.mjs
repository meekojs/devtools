// Empaqueta la extensión en un ZIP sin dependencias (sólo node:zlib).
// Uso: node package-zip.mjs [--output <ruta>.zip] [--root-layout]
// Chrome Web Store exige manifest.json en la raíz del ZIP: eso es --root-layout. Sin él, los archivos quedan
// dentro de `meeko-devtools/` (con este README), la forma cómoda para descomprimir y cargar a mano.
import { createHash } from 'node:crypto'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'

const extensionRoot = dirname(fileURLToPath(import.meta.url))

/** Lista cerrada: el ZIP distribuible no incluye pruebas ni herramientas de desarrollo. */
export const EXTENSION_FILES = [
	'manifest.json',
	'devtools.html',
	'devtools.js',
	'panel.html',
	'panel.js',
	'panel.css',
	'color.html',
	'color.js',
	'color-panel.js',
	'color.css',
	'protocol.js',
	'icons/icon-16.png',
	'icons/icon-32.png',
	'icons/icon-48.png',
	'icons/icon-128.png',
]
const FOLDER = 'meeko-devtools/'
// 2026-01-01 en formato MS-DOS: fecha fija para que el ZIP sea reproducible.
const DOS_TIME = 0
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

/** Construye un ZIP (método deflate, sin ZIP64) con nombres UTF-8. */
export function createZip(entries) {
	const locals = []
	const central = []
	let offset = 0
	for (const { name, data } of entries) {
		const nameBytes = Buffer.from(name, 'utf8')
		const packed = deflateRawSync(data, { level: 9 })
		const checksum = crc32(data)
		const local = Buffer.alloc(30)
		local.writeUInt32LE(0x04034b50, 0)
		local.writeUInt16LE(20, 4)
		local.writeUInt16LE(0x0800, 6)
		local.writeUInt16LE(8, 8)
		local.writeUInt16LE(DOS_TIME, 10)
		local.writeUInt16LE(DOS_DATE, 12)
		local.writeUInt32LE(checksum, 14)
		local.writeUInt32LE(packed.length, 18)
		local.writeUInt32LE(data.length, 22)
		local.writeUInt16LE(nameBytes.length, 26)
		const header = Buffer.alloc(46)
		header.writeUInt32LE(0x02014b50, 0)
		header.writeUInt16LE(20, 4)
		local.copy(header, 6, 4, 30)
		header.writeUInt32LE(offset, 42)
		locals.push(local, nameBytes, packed)
		central.push(header, nameBytes)
		offset += local.length + nameBytes.length + packed.length
	}
	const centralBytes = Buffer.concat(central)
	const end = Buffer.alloc(22)
	end.writeUInt32LE(0x06054b50, 0)
	end.writeUInt16LE(entries.length, 8)
	end.writeUInt16LE(entries.length, 10)
	end.writeUInt32LE(centralBytes.length, 12)
	end.writeUInt32LE(offset, 16)
	return Buffer.concat([...locals, centralBytes, end])
}

/** Empaqueta la extensión y devuelve la ruta y el SHA-256 del ZIP. */
export async function packageExtension({ output, rootLayout = false } = {}) {
	const manifest = JSON.parse(await readFile(join(extensionRoot, 'manifest.json'), 'utf8'))
	const target = resolve(output ?? join(extensionRoot, 'artifacts', `meeko-devtools-${manifest.version}${rootLayout ? '-store' : ''}.zip`))
	const exists = await access(target).then(
		() => true,
		() => false,
	)
	if (exists) throw new Error(`El archivo ya existe: ${target}. Elige otra ruta o elimínalo explícitamente antes de volver a empaquetar.`)
	// El ZIP de la tienda sólo lleva lo que Chrome ejecuta; el de carga manual añade las instrucciones.
	const files = rootLayout ? EXTENSION_FILES : [...EXTENSION_FILES, 'README.md']
	const prefix = rootLayout ? '' : FOLDER
	const entries = []
	for (const file of files) {
		const data = await readFile(join(extensionRoot, file)).catch(() => {
			throw new Error(`Falta un archivo de la extensión: ${file}`)
		})
		entries.push({ name: `${prefix}${file}`, data })
	}
	const zip = createZip(entries)
	await mkdir(dirname(target), { recursive: true })
	await writeFile(target, zip)
	return { path: target, sha256: createHash('sha256').update(zip).digest('hex').toUpperCase() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2)
	const outputIndex = args.indexOf('--output')
	const result = await packageExtension({
		output: outputIndex === -1 ? undefined : args[outputIndex + 1],
		rootLayout: args.includes('--root-layout'),
	})
	console.log(`Archivo: ${result.path}`)
	console.log(`SHA256: ${result.sha256}`)
}
