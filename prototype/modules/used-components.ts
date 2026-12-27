import { defineMeekoModule } from '@meekojs/meeko/framework'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const registryFile = '/.meeko/generated/components.ts'

/**
 * Leaves in the registry of `resolveComponent` only the components that the templates name: the rest
 * would put a chunk of every component of `@meekojs/ui` in the package of the extension. It is not
 * emptied, because without entries `@meekojs/ui` keeps the styles of all its components.
 */
export default defineMeekoModule({
	meta: { name: 'used-components' },
	setup(_options, meeko) {
		const templates = globSync('app/**/*.meeko', { cwd: meeko.rootDir }).map((file) => readFileSync(join(meeko.rootDir, file), 'utf8'))
		const used = new Set(templates.flatMap((source) => Array.from(source.matchAll(/<([A-Z]\w*)/g), ([, name]) => name)))
		meeko.addVitePlugin({
			name: 'devtools:used-components',
			apply: 'build',
			enforce: 'pre',
			transform(code: string, id: string) {
				if (!id.replaceAll('\\', '/').endsWith(registryFile)) return
				return { code: code.replaceAll(/^ {2}"(\w+)": \(\) => import\(.*\),$/gm, (entry, name: string) => (used.has(name) ? entry : '')), map: null }
			},
		})
	},
})
