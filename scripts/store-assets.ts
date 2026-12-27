// Genera los iconos de la extensión y los recursos gráficos de la ficha de Chrome Web Store.
// Uso: bun run store:assets (con MEEKO_CHROME si Chrome no está en la ruta por defecto).
// Las capturas salen del panel compilado con una app de ejemplo; repítelo cuando cambie la interfaz.
import type { DevtoolsEvent, DevtoolsInstance } from '@meekojs/meeko/devtools'
import type { Page } from 'playwright-core'

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

import { bridgeScript } from '../tests/support/bridge'
import { chromePath } from './chrome'
import { serveExtension } from './serve-extension'

const root = join(import.meta.dirname, '..')
const logo = `data:image/png;base64,${await readFile(join(root, 'assets/meeko-logo.png'), 'base64')}`
const iconSizes = [16, 32, 48, 128]

/** Una tienda pequeña con señales, navegación y datos. */
const file = (name: string): string => `/app/components/${name}.meeko`
const instances: DevtoolsInstance[] = [
	{ id: 'meeko-1', componentId: 'layout', name: 'ShopLayout', file: '/app/layouts/shop.meeko', props: {}, signals: { menuOpen: false }, parentId: null, childIds: ['meeko-2', 'meeko-3', 'meeko-6'], status: 'hydrated', breakpoint: false },
	{ id: 'meeko-2', componentId: 'search', name: 'SearchBox', file: file('SearchBox'), props: { placeholder: 'Buscar productos' }, signals: { query: 'teclado' }, parentId: 'meeko-1', childIds: [], status: 'hydrated', breakpoint: false },
	{ id: 'meeko-3', componentId: 'list', name: 'ProductList', file: file('ProductList'), props: { category: 'perifericos' }, signals: { page: 1 }, parentId: 'meeko-1', childIds: ['meeko-4', 'meeko-5'], status: 'hydrated', breakpoint: false },
	{ id: 'meeko-4', componentId: 'card', name: 'ProductCard', file: file('ProductCard'), props: { id: 'kb-75', name: 'Teclado mecánico 75 %', price: 89.9 }, signals: { quantity: 1 }, parentId: 'meeko-3', childIds: [], status: 'hydrated', breakpoint: false },
	{ id: 'meeko-5', componentId: 'card', name: 'ProductCard', file: file('ProductCard'), props: { id: 'ms-02', name: 'Ratón inalámbrico', price: 39.5 }, signals: { quantity: 2 }, parentId: 'meeko-3', childIds: [], status: 'hydrated', breakpoint: false },
	{
		id: 'meeko-6',
		componentId: 'cart',
		name: 'Cart',
		file: file('Cart'),
		props: { currency: 'EUR' },
		signals: {
			items: [
				{ id: 'kb-75', quantity: 1 },
				{ id: 'ms-02', quantity: 2 },
			],
			coupon: null,
		},
		parentId: 'meeko-1',
		childIds: [],
		status: 'hydrated',
		breakpoint: true,
	},
]
const now = Date.now()
const events: DevtoolsEvent[] = [
	{ id: 1, at: now - 5200, kind: 'navigation', instanceId: 'operation-1', detail: 'commit · /products/[category] · 18.4 ms', activity: { operationId: 1, route: '/products/[category]', phase: 'commit', durationMs: 18.4 } },
	{ id: 2, at: now - 5100, kind: 'data', instanceId: 'operation-2', detail: 'ready · server · 42.7 ms', activity: { operationId: 2, route: '/products/[category]', phase: 'ready', source: 'server', durationMs: 42.7 } },
	{ id: 3, at: now - 3900, kind: 'signal', instanceId: 'meeko-2', detail: 'query', componentName: 'SearchBox', file: file('SearchBox'), value: 'teclado', reads: [{ file: file('SearchBox'), line: 9, column: 18, expression: 'query.value', kind: 'attribute' }], write: { kind: 'assignment', file: file('SearchBox'), line: 4, column: 22, expression: 'query.value = event.target.value' } },
	{ id: 4, at: now - 2400, kind: 'data', instanceId: 'operation-3', detail: 'ready · cache · 0.0 ms', activity: { operationId: 3, route: null, phase: 'ready', source: 'cache', durationMs: 0 } },
	{ id: 5, at: now - 1500, kind: 'signal', instanceId: 'meeko-5', detail: 'quantity', componentName: 'ProductCard', file: file('ProductCard'), value: 2, reads: [{ file: file('ProductCard'), line: 14, column: 11, expression: 'quantity.value', kind: 'text' }], write: { kind: 'assignment', file: file('ProductCard'), line: 6, column: 30, expression: 'quantity.value++' } },
	{
		id: 6,
		at: now - 600,
		kind: 'signal',
		instanceId: 'meeko-6',
		detail: 'items',
		componentName: 'Cart',
		file: file('Cart'),
		value: [
			{ id: 'kb-75', quantity: 1 },
			{ id: 'ms-02', quantity: 2 },
		],
		reads: [
			{ file: file('Cart'), line: 12, column: 21, expression: 'items.value', kind: 'each' },
			{ file: file('Cart'), line: 5, column: 24, expression: '() => items.value.reduce(sum, 0)', kind: 'computed' },
			{ file: file('Cart'), line: 20, column: 9, expression: 'items.value.length', kind: 'text' },
		],
		write: { kind: 'assignment', file: file('Cart'), line: 8, column: 3, expression: 'items.value = [...items.value, line]' },
	},
]

interface Shot {
	readonly name: string
	readonly themeName: 'default' | 'dark'
	readonly selectedId: string
	prepare?(page: Page): Promise<void>
}
const shots: readonly Shot[] = [
	{ name: 'screenshot-1-componentes.png', themeName: 'default', selectedId: 'meeko-6' },
	{
		name: 'screenshot-2-linea-de-tiempo.png',
		themeName: 'dark',
		selectedId: 'meeko-5',
		prepare: (page) => page.getByText('3 lecturas dependen de la señal').click(),
	},
	{
		name: 'screenshot-3-navegacion-y-datos.png',
		themeName: 'default',
		selectedId: 'meeko-3',
		prepare: (page) => page.getByRole('radio', { name: 'Navegación y datos' }).check(),
	},
]

if (!chromePath) throw new Error('No hay Chrome: indica su ruta en MEEKO_CHROME.')
await using server = await serveExtension()
const browser = await chromium.launch({ executablePath: chromePath, headless: true })
try {
	// Iconos: el logotipo sobre fondo transparente, reducido por el navegador a cada tamaño.
	for (const size of iconSizes) {
		const page = await browser.newPage({ viewport: { width: size, height: size } })
		await page.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${size}px;height:${size}px;image-rendering:auto}</style><img src="${logo}">`)
		await page.screenshot({ path: join(root, `public/icons/icon-${size}.png`), omitBackground: true })
		await page.close()
	}

	// Capturas de 1280×800 del panel real, en tema claro y oscuro.
	for (const shot of shots) {
		const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
		await page.addInitScript(bridgeScript({ instances, events, selectedId: shot.selectedId, themeName: shot.themeName }))
		await page.goto(`${server.url}/panel/index.html`)
		await page.getByRole('article').waitFor()
		await shot.prepare?.(page)
		await page.screenshot({ path: join(root, 'store', shot.name), animations: 'disabled' })
		await page.close()
	}

	// Imagen promocional pequeña (440×280): logotipo y nombre con los colores del panel.
	const promo = await browser.newPage({ viewport: { width: 440, height: 280 } })
	await promo.setContent(`<style>
		html,body{margin:0;height:100%}
		body{display:flex;align-items:center;justify-content:center;gap:24px;background:#f5f1ea;color:#1d2433;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
		img{width:128px;height:128px}
		strong{display:block;font-size:40px;line-height:1.1;letter-spacing:-0.02em}
		span{display:block;margin-top:6px;font-size:22px;color:#2556c4;font-weight:600}
	</style><img src="${logo}"><div><strong>Meeko</strong><span>DevTools</span></div>`)
	await promo.screenshot({ path: join(root, 'store/promo-440x280.png') })
	await promo.close()
} finally {
	await browser.close()
}
console.log('Iconos en public/icons/ y recursos de la ficha en store/.')
