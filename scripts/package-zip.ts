// Empaqueta en un ZIP, sin dependencias, la extensión que deja `bun run build`.
// Uso: bun scripts/package-zip.ts [--output <ruta>.zip] [--root-layout]
// Chrome Web Store exige manifest.json en la raíz del ZIP: eso es --root-layout. Sin él, los archivos quedan
// dentro de `meeko-devtools/` (con el README), la forma cómoda para descomprimir y cargar a mano.
import { createHash } from 'node:crypto'
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { crc32, deflateRawSync } from 'node:zlib'

import { extensionRoot } from './serve-extension'

const root = join(import.meta.dirname, '..')
const folder = 'meeko-devtools/'
// 2026-01-01 en formato MS-DOS: fecha fija para que el ZIP sea reproducible.
const dosTime = 0
const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1

interface ZipEntry {
	readonly name: string
	readonly data: Buffer
}

/** Los archivos de la extensión compilada, en orden alfabético y con `/`. */
export async function extensionFiles(): Promise<string[]> {
	const entries = await readdir(extensionRoot, { recursive: true, withFileTypes: true }).catch(() => {
		throw new Error('Falta la extensión compilada: ejecuta antes `bun run build`.')
	})
	return entries
		.filter((entry) => entry.isFile())
		.map((entry) =>
			join(entry.parentPath, entry.name)
				.slice(extensionRoot.length + 1)
				.replaceAll('\\', '/'),
		)
		.sort()
}

/** Construye un ZIP (método deflate, sin ZIP64) con nombres UTF-8. */
function createZip(entries: readonly ZipEntry[]): Buffer {
	const locals: Buffer[] = []
	const central: Buffer[] = []
	let offset = 0
	for (const { name, data } of entries) {
		const nameBytes = Buffer.from(name, 'utf8')
		const packed = deflateRawSync(data, { level: 9 })
		const local = Buffer.alloc(30)
		local.writeUInt32LE(0x04034b50, 0)
		local.writeUInt16LE(20, 4)
		local.writeUInt16LE(0x0800, 6)
		local.writeUInt16LE(8, 8)
		local.writeUInt16LE(dosTime, 10)
		local.writeUInt16LE(dosDate, 12)
		local.writeUInt32LE(crc32(data), 14)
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
export async function packageExtension({ output, rootLayout = false }: { output?: string | undefined; rootLayout?: boolean | undefined } = {}): Promise<{ path: string; sha256: string }> {
	const files = await extensionFiles()
	const manifest = JSON.parse(await readFile(join(extensionRoot, 'manifest.json'), 'utf8')) as { version: string }
	const target = resolve(output ?? join(root, 'artifacts', `meeko-devtools-${manifest.version}${rootLayout ? '-store' : ''}.zip`))
	const exists = await access(target).then(
		() => true,
		() => false,
	)
	if (exists) throw new Error(`El archivo ya existe: ${target}. Elige otra ruta o elimínalo explícitamente antes de volver a empaquetar.`)
	const prefix = rootLayout ? '' : folder
	const entries = await Promise.all(files.map(async (file) => ({ name: `${prefix}${file}`, data: await readFile(join(extensionRoot, file)) })))
	// El ZIP de la tienda sólo lleva lo que Chrome ejecuta; el de carga manual añade las instrucciones.
	if (!rootLayout) entries.push({ name: `${prefix}README.md`, data: await readFile(join(root, 'README.md')) })
	const zip = createZip(entries)
	await mkdir(dirname(target), { recursive: true })
	await writeFile(target, zip)
	return { path: target, sha256: createHash('sha256').update(zip).digest('hex').toUpperCase() }
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { output: { type: 'string' }, 'root-layout': { type: 'boolean' } } })
	const result = await packageExtension({ output: values.output, rootLayout: values['root-layout'] })
	console.log(`Archivo: ${result.path}`)
	console.log(`SHA256: ${result.sha256}`)
}
