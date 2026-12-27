import { defineMeekoConfig } from '@meekojs/meeko/framework'

export default defineMeekoConfig({
	document: {
		lang: 'es',
		// Chrome blocks inline scripts in an extension, `theme: true` included: this file sets the theme before the first paint.
		head: { script: [{ src: '/boot.js' }] },
	},
	modules: ['@meekojs/ui'],
	server: { adapter: 'static' },
})
