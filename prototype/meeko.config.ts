import { defineMeekoConfig } from '@meekojs/meeko/framework'

export default defineMeekoConfig({
	document: {
		lang: 'es',
		// Chrome blocks inline scripts in an extension, `theme: true` included: this file sets the theme before the first paint.
		head: { title: 'Meeko DevTools', script: [{ src: '/boot.js' }] },
	},
	modules: ['@meekojs/ui', './modules/used-components'],
	components: { dirs: [{ path: 'app/components' }] },
	server: { adapter: 'static' },
})
