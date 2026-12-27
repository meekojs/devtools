import type { Browser, Page } from 'playwright-core'

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { chromium } from 'playwright-core'

import type { ColorResolver } from '../app/utils/color'
import type { ColorData } from '../app/utils/color-page'
import type { ExtensionServer } from '../scripts/serve-extension'

import { analyzeColors, composite, contrastRatio, formatMinimum, formatRatio, hex, isLargeText, pickLightDark } from '../app/utils/color'
import { collectColorData, COLOR_TOKENS, colorExpression, normalizeColorData } from '../app/utils/color-page'
import { chromePath } from '../scripts/chrome'
import { serveExtension } from '../scripts/serve-extension'

/** Resolutor de prueba: sólo `#rrggbb`, `rgb()`/`rgba()` y `transparent`. */
const resolve: ColorResolver = (css) => {
	if (css === 'transparent') return [0, 0, 0, 0]
	const short = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(css)
	if (short) return [Number.parseInt(short[1]!, 16), Number.parseInt(short[2]!, 16), Number.parseInt(short[3]!, 16), 1]
	const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(css)
	if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])]
	return null
}

/** Datos de la página tal como los devolvería `collectColorData`, con lo que cada prueba cambia. */
function data(overrides: Partial<ColorData> = {}): ColorData {
	return {
		dark: false,
		element: 'button.tone-primary',
		hasUi: true,
		fontSize: 14,
		fontWeight: 400,
		color: 'rgb(255, 255, 255)',
		outline: { style: 'none', width: 0, color: 'rgb(0, 0, 0)' },
		chain: [
			{ description: 'html', classes: [], background: 'rgba(0, 0, 0, 0)', image: false },
			{ description: 'body', classes: [], background: 'rgb(255, 255, 255)', image: false },
			{ description: 'div.ui-surface-solid.tone-danger', classes: ['ui-surface-solid', 'tone-danger'], background: 'rgb(198, 40, 40)', image: false },
			{ description: 'button', classes: [], background: 'rgba(0, 0, 0, 0)', image: false },
		],
		surfaceIndex: 2,
		toneIndex: 2,
		tokens: {
			'--ui-surface': '#c62828',
			'--ui-foreground': '#ffffff',
			'--ui-foreground-muted': '#ffd0d0',
			'--ui-border-strong': '#ff9a9a',
			'--ui-accent-9': '#ffffff',
			'--ui-accent-11': '#ffffff',
			'--ui-focus': '#ffffff',
			'--ui-tone-9': '#c62828',
			'--ui-tone-11': '#8e1b1b',
			'--ui-tone-contrast': '#ffffff',
		},
		surfaceToken: '#c62828',
		...overrides,
	}
}

test('la razón WCAG coincide con los valores de referencia y se redondea hacia abajo', () => {
	assert.equal(contrastRatio([0, 0, 0], [255, 255, 255]), 21)
	assert.equal(contrastRatio([255, 255, 255], [255, 255, 255]), 1)
	assert.ok(Math.abs(contrastRatio([119, 119, 119], [255, 255, 255]) - 4.48) < 0.01)
	assert.equal(formatRatio(4.49), '4,4:1')
	assert.equal(formatRatio(21), '21,0:1')
	assert.equal(formatMinimum(4.5), '4,5:1')
	assert.equal(formatMinimum(3), '3:1')
	assert.equal(hex([255, 0, 16]), '#ff0010')
	assert.deepEqual(composite([0, 0, 0, 0.5], [255, 255, 255]), [128, 128, 128])
})

test('el texto grande es de 24 px, o de 18,66 px en negrita', () => {
	assert.equal(isLargeText(24, 400), true)
	assert.equal(isLargeText(18.66, 700), true)
	assert.equal(isLargeText(18.66, 400), false)
	assert.equal(isLargeText(14, 700), false)
})

test('pickLightDark elige la rama del esquema, también anidada', () => {
	assert.equal(pickLightDark('light-dark(#fff, #000)', false), '#fff')
	assert.equal(pickLightDark('light-dark(#fff, #000)', true), '#000')
	assert.equal(pickLightDark('color-mix(in oklab, light-dark(rgb(1 2 3), #111) 50%, white)', true), 'color-mix(in oklab, #111 50%, white)')
	assert.equal(pickLightDark('light-dark(light-dark(#a, #b), #c)', false), '#a')
	assert.equal(pickLightDark('#123456', true), '#123456')
	assert.equal(pickLightDark('light-dark(#fff', false), 'light-dark(#fff')
})

test('mide texto, fondo efectivo y veredictos sobre una superficie sólida con botón transparente', () => {
	const report = analyzeColors(data(), resolve)
	assert.equal(report.text.background.hex, '#c62828')
	assert.equal(report.text.foreground.hex, '#ffffff')
	const expected = contrastRatio([255, 255, 255], [198, 40, 40])
	assert.equal(report.text.ratio, expected)
	assert.equal(report.text.large, false)
	const byId = Object.fromEntries(report.text.checks.map((check) => [check.id, check]))
	assert.equal(byId['aa-text']?.pass, expected >= 4.5)
	assert.equal(byId['aa-text']?.applies, true)
	assert.equal(byId['aa-large']?.pass, true)
	assert.equal(byId['aa-large']?.applies, false)
	assert.equal(byId['aaa-text']?.pass, expected >= 7)
	assert.equal(report.text.uncertain, false)
})

test('compone fondos translúcidos sobre el ascendiente y el color de texto translúcido sobre el fondo', () => {
	const report = analyzeColors(
		data({
			color: 'rgba(0, 0, 0, 0.5)',
			chain: [
				{ description: 'html', classes: [], background: 'rgb(255, 255, 255)', image: false },
				{ description: 'p', classes: [], background: 'rgba(0, 0, 0, 0.5)', image: false },
			],
			hasUi: false,
			surfaceIndex: -1,
			toneIndex: -1,
		}),
		resolve,
	)
	assert.equal(report.text.background.hex, '#808080')
	// Negro al 50 % sobre gris 128 es gris 64.
	assert.equal(report.text.foreground.hex, '#404040')
})

test('un texto grande se mide contra 3:1 y una imagen de fondo marca la medición como aproximada', () => {
	const report = analyzeColors(data({ fontSize: 24, color: '#9a9a9a', chain: [{ description: 'div', classes: [], background: 'rgb(255, 255, 255)', image: true }], surfaceIndex: -1, toneIndex: -1 }), resolve)
	assert.equal(report.text.large, true)
	assert.equal(report.text.uncertain, true)
	const applicable = report.text.checks.filter((check) => check.applies).map((check) => check.id)
	assert.deepEqual(applicable, ['aa-large'])
})

test('identifica la superficie, su distancia y el tono, y mide los tokens del contexto contra ella', () => {
	const report = analyzeColors(data(), resolve)
	assert.equal(report.surface?.kind, 'class')
	assert.equal(report.surface?.className, 'ui-surface-solid')
	assert.equal(report.surface?.distance, 1)
	assert.equal(report.surface?.token?.hex, '#c62828')
	assert.equal(report.tone?.className, 'tone-danger')
	assert.equal(report.tone?.own, false)
	assert.deepEqual(
		report.tone?.items.map((item) => item.name),
		['--ui-tone-9', '--ui-tone-contrast', '--ui-tone-11'],
	)
	const context = Object.fromEntries(report.context.map((item) => [item.name, item]))
	assert.deepEqual(Object.keys(context), ['--ui-foreground', '--ui-foreground-muted', '--ui-border-strong', '--ui-accent-9', '--ui-accent-11'])
	assert.equal(context['--ui-foreground']?.min, 4.5)
	assert.equal(context['--ui-foreground']?.pass, contrastRatio([255, 255, 255], [198, 40, 40]) >= 4.5)
	assert.equal(context['--ui-border-strong']?.min, 3)
	assert.equal(report.focus?.name, '--ui-focus')
	assert.equal(report.focus?.min, 3)
	// tone-11 sobre la superficie del mismo tono no cumple 4,5: el panel lo señala.
	const eleven = report.tone?.items.find((item) => item.name === '--ui-tone-11')
	assert.equal(eleven?.pass, false)
})

test('sin superficie propia usa la raíz; sin @meekojs/ui sólo mide el texto', () => {
	const root = analyzeColors(data({ surfaceIndex: -1, toneIndex: -1, surfaceToken: '', tokens: { ...data().tokens, '--ui-surface': '#ffffff' } }), resolve)
	assert.equal(root.surface?.kind, 'root')
	assert.equal(root.tone, null)
	const plain = analyzeColors(data({ hasUi: false, surfaceIndex: -1, toneIndex: -1, surfaceToken: '', tokens: {} }), resolve)
	assert.equal(plain.surface, null)
	assert.equal(plain.tone, null)
	assert.deepEqual(plain.context, [])
	assert.equal(plain.focus, null)
	assert.ok(plain.text.ratio > 1)
})

test('un token que no se resuelve se informa sin medir; light-dark() usa el esquema de la página', () => {
	const tokens = { ...data().tokens, '--ui-foreground': 'nonsense(1)', '--ui-focus': 'light-dark(#ffffff, #000000)' }
	const light = analyzeColors(data({ tokens }), resolve)
	const foreground = light.context.find((item) => item.name === '--ui-foreground')
	assert.equal(foreground?.pass, null)
	assert.equal(foreground?.ratio, null)
	assert.equal(light.focus?.swatch?.hex, '#ffffff')
	const dark = analyzeColors(data({ tokens, dark: true }), resolve)
	assert.equal(dark.focus?.swatch?.hex, '#000000')
})

test('el contorno actual del elemento se mide contra la superficie', () => {
	const report = analyzeColors(data({ outline: { style: 'solid', width: 2, color: 'rgb(255, 255, 255)' } }), resolve)
	assert.equal(report.outline?.swatch?.hex, '#ffffff')
	assert.equal(typeof report.outline?.pass, 'boolean')
})

test('normalizeColorData rechaza lo que no es una captura y acota lo no fiable', () => {
	assert.equal(normalizeColorData(null), null)
	assert.equal(normalizeColorData({ chain: [] }), null)
	assert.equal(normalizeColorData({ chain: [null] }), null)
	const normalized = normalizeColorData({ ...data(), color: 'x'.repeat(5000), surfaceIndex: 99, toneIndex: 'x', tokens: { '--ui-focus': 7, __proto__: { polluted: true } } })
	assert.ok(normalized)
	assert.equal(normalized.color.length, 500)
	assert.equal(normalized.surfaceIndex, -1)
	assert.equal(normalized.toneIndex, -1)
	assert.equal(normalized.tokens['--ui-focus'], '')
	assert.equal('polluted' in normalized.tokens, false)
	assert.equal(normalizeColorData({ ...data(), chain: Array.from({ length: 200 }, () => ({ classes: [] })) })?.chain.length, 64)
})

/** Un nodo de DOM mínimo: lo que lee `collectColorData`. */
function fakeNode(name: string, classes: string[], parent: Element | null, styles: object = {}): Element {
	return {
		nodeType: 1,
		localName: name,
		id: '',
		classList: classes,
		parentElement: parent,
		styles: { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', color: 'rgb(0, 0, 0)', fontSize: '16px', fontWeight: '400', colorScheme: 'normal', outlineStyle: 'none', outlineWidth: '0px', outlineColor: 'rgb(0, 0, 0)', props: {}, ...styles },
	} as unknown as Element
}

/** Mide un nodo falso con sus estilos, como haría la página. */
function collect(node: unknown): ColorData | null {
	const previous = globalThis.getComputedStyle
	globalThis.getComputedStyle = ((element: { styles: { props: Record<string, string> } }) => ({ ...element.styles, getPropertyValue: (name: string) => element.styles.props[name] ?? '' })) as unknown as typeof getComputedStyle
	try {
		return collectColorData(node as Node | null, COLOR_TOKENS, 64)
	} finally {
		globalThis.getComputedStyle = previous
	}
}

test('collectColorData recorre los ascendientes y lee los estilos calculados sin tocar el DOM', () => {
	const html = fakeNode('html', [], null, { backgroundColor: 'rgb(255, 255, 255)', props: { '--ui-surface': '#fff' } })
	const card = fakeNode('div', ['ui-surface-raised', 'tone-info', 'p-4'], html, { backgroundColor: 'rgb(10, 20, 30)', props: { '--ui-surface': '#0a141e' } })
	const button = fakeNode('button', ['btn'], card, { color: 'rgb(1, 2, 3)', fontSize: '24px', fontWeight: '700', props: { '--ui-surface': '#0a141e', '--ui-foreground': ' #fff ' } })
	const collected = collect(button)
	assert.ok(collected)
	assert.deepEqual(
		collected.chain.map((entry) => entry.description),
		['html', 'div.ui-surface-raised.tone-info.p-4', 'button.btn'],
	)
	assert.equal(collected.surfaceIndex, 1)
	assert.equal(collected.toneIndex, 1)
	assert.equal(collected.hasUi, true)
	assert.equal(collected.fontSize, 24)
	assert.equal(collected.fontWeight, 700)
	assert.equal(collected.tokens['--ui-foreground'], '#fff')
	assert.equal(collected.surfaceToken, '#0a141e')
	assert.equal(collect(null), null)
	// Un nodo de texto se resuelve a su elemento.
	assert.equal(collect({ nodeType: 3, parentElement: button })?.element, 'button.btn')
	// La cadena de datos pasa por JSON, como en inspectedWindow.eval.
	assert.ok(normalizeColorData(JSON.parse(JSON.stringify(collected))))
})

test('el tono es el de la clase más cercana: ui-tone-* con @meekojs/ui 3 y tone-* hasta la 2', () => {
	for (const className of ['ui-tone-danger', 'tone-danger']) {
		const html = fakeNode('html', ['ui-tone-primary'], null, { backgroundColor: 'rgb(255, 255, 255)' })
		const alert = fakeNode('div', ['ui-alert', className], html)
		const collected = collect(fakeNode('p', ['bg-tone-9'], alert))
		assert.equal(collected?.toneIndex, 1, className)
		assert.equal(analyzeColors(normalizeColorData(collected)!, resolve).tone?.className, className)
	}
})

test('dentro de una card de color, la superficie es su contexto (ui-context-*) o su raíz pintada (ui-paint-*), no la página', () => {
	const html = fakeNode('html', [], null, { backgroundColor: 'rgb(255, 255, 255)', props: { '--ui-surface': '#ffffff' } })
	// La raíz pinta su fondo y no declara el contexto: su --ui-surface es el de fuera.
	const card = fakeNode('section', ['tone-danger', 'ui-paint-solid'], html, { backgroundColor: 'rgb(198, 40, 40)', props: { '--ui-surface': '#ffffff' } })
	const body = fakeNode('div', ['ui-context-solid', 'p-4'], card, { props: { '--ui-surface': '#c62828' } })
	const button = fakeNode('button', ['btn'], body, { color: 'rgb(255, 255, 255)', props: { '--ui-surface': '#c62828', '--ui-foreground': '#ffffff' } })
	const inside = collect(button)
	assert.equal(inside?.surfaceIndex, 2)
	assert.equal(inside?.surfaceToken, '#c62828')
	const report = analyzeColors(normalizeColorData(inside)!, resolve)
	assert.equal(report.surface?.kind, 'class')
	assert.equal(report.surface?.className, 'ui-context-solid')
	assert.equal(report.surface?.token?.hex, '#c62828')
	// La raíz misma: su superficie es el fondo que pinta.
	const root = collect(card)
	assert.equal(root?.surfaceIndex, 1)
	assert.equal(root?.surfaceToken, 'rgb(198, 40, 40)')
	const painted = analyzeColors(normalizeColorData(root)!, resolve)
	assert.equal(painted.surface?.className, 'ui-paint-solid')
	assert.equal(painted.surface?.token?.hex, '#c62828')
})

test('la expresión de la página es una función autocontenida que usa $0', () => {
	const expression = colorExpression()
	assert.match(expression, /\$0/)
	assert.match(expression, /^\((?:function|\()/)
	assert.doesNotThrow(() => new Function(`return ${expression}`))
	assert.doesNotMatch(expression, /\b(import|require)\b\s*\(/)
	// Sin $0 (nada seleccionado) la función recibe null.
	assert.equal(new Function(`return ${expression}`)(), null)
})

const fixture = `<!doctype html><html><head><style>
:root { color-scheme: light; --ui-surface: #ffffff; --ui-foreground: #1a1a1a; --ui-foreground-muted: #595959; --ui-border-strong: #767676; --ui-accent-9: #2556c4; --ui-accent-11: #1e4aa8; --ui-focus: #2556c4; }
body { margin: 0; background: var(--ui-surface); color: var(--ui-foreground); }
.tone-danger { --ui-tone-9: #c62828; --ui-tone-11: #8e1b1b; --ui-tone-contrast: #ffffff; }
.ui-surface-solid { --ui-surface: color-mix(in oklab, var(--ui-tone-9) 100%, black); --ui-foreground: var(--ui-tone-contrast); --ui-foreground-muted: color-mix(in oklab, var(--ui-tone-contrast) 80%, var(--ui-tone-9)); --ui-border-strong: color-mix(in oklab, var(--ui-tone-contrast) 60%, var(--ui-tone-9)); --ui-accent-9: var(--ui-tone-contrast); --ui-accent-11: var(--ui-tone-contrast); --ui-focus: var(--ui-tone-contrast); background-color: var(--ui-surface); color: var(--ui-foreground); padding: 8px; }
button { background: transparent; border: 0; color: inherit; font: inherit; }
</style></head><body>
<div id="page"><p id="plain">Texto de la página</p></div>
<div id="card" class="ui-surface-solid tone-danger"><button id="inside">Eliminar</button></div>
</body></html>`

describe('el panel lateral Meeko Color compilado', { skip: !chromePath }, () => {
	let server: ExtensionServer
	let browser: Browser

	before(async () => {
		server = await serveExtension()
		browser = await chromium.launch({ executablePath: chromePath!, headless: true })
	})
	after(async () => {
		await browser.close()
		await server[Symbol.asyncDispose]()
	})

	/** El panel junto a la página que inspecciona. `select` elige un elemento, como en Elements. */
	async function openColorPanel(content: string, selected: string) {
		const inspected = await browser.newPage()
		let evaluations = 0
		const choose = (target: Page, id: string) => target.evaluate((next) => Object.assign(window, { $0: document.getElementById(next) }) && undefined, id)
		await inspected.setContent(content)
		await choose(inspected, selected)
		const panel = await browser.newPage({ viewport: { width: 360, height: 740 } })
		panel.setDefaultTimeout(5000)
		await panel.exposeFunction('inspectedEval', async (expression: string) => {
			evaluations++
			return inspected.evaluate(expression)
		})
		await panel.addInitScript(() => {
			const { inspectedEval } = window as unknown as { inspectedEval(expression: string): Promise<unknown> }
			const listeners: (() => void)[] = []
			Object.assign(window, { selectionChanged: () => listeners.forEach((listener) => listener()) })
			Object.defineProperty(window, 'chrome', {
				value: {
					devtools: {
						panels: { themeName: 'default', elements: { onSelectionChanged: { addListener: (listener: () => void) => listeners.push(listener) } } },
						inspectedWindow: {
							eval: (expression: string, callback: (result: unknown, exception?: unknown) => void) =>
								inspectedEval(expression).then(
									(result) => callback(result),
									(error: Error) => callback(undefined, { value: error.message }),
								),
						},
					},
				},
			})
		})
		await panel.goto(`${server.url}/color/index.html`)
		return {
			inspected,
			panel,
			evaluations: () => evaluations,
			async select(id: string) {
				await choose(inspected, id)
				await panel.evaluate(() => (window as unknown as { selectionChanged(): void }).selectionChanged())
			},
		}
	}
	const section = (panel: Page, name: string) => panel.locator(`[data-section="${name}"]`)

	test('mide el elemento real de la página, su superficie, su tono y su contexto', async () => {
		const { panel, evaluations } = await openColorPanel(fixture, 'inside')
		await section(panel, 'text').waitFor()
		assert.equal(await section(panel, 'text').locator('[data-element]').innerText(), 'button#inside')
		assert.equal(await panel.locator('.ratio strong').innerText(), formatRatio(contrastRatio([255, 255, 255], [198, 40, 40])))
		assert.match(await section(panel, 'surface').innerText(), /ui-surface-solid · div#card.*A 1 nivel por encima\./s)
		assert.match(await section(panel, 'tone').locator('[data-element]').innerText(), /^tone-danger/)
		assert.deepEqual(
			await section(panel, 'context')
				.locator('[data-token]')
				.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-token'))),
			['--ui-foreground', '--ui-foreground-muted', '--ui-border-strong', '--ui-accent-9', '--ui-accent-11', '--ui-focus'],
		)
		assert.equal(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
		assert.equal(evaluations(), 1, 'una medición al abrir el panel')
	})

	test('vuelve a medir al cambiar la selección o con Actualizar, sin sondeo', async () => {
		const { panel, select, evaluations } = await openColorPanel(fixture, 'inside')
		await section(panel, 'tone').waitFor()
		await select('plain')
		await panel.locator('[data-element]', { hasText: 'p#plain' }).waitFor()
		assert.match(await section(panel, 'surface').innerText(), /Página \(contexto raíz\)/)
		assert.equal(await section(panel, 'tone').count(), 0)
		assert.equal(evaluations(), 2)
		await panel.waitForTimeout(1500)
		assert.equal(evaluations(), 2)
		await panel.getByRole('button', { name: 'Actualizar' }).click()
		await panel.waitForTimeout(100)
		assert.equal(evaluations(), 3)
	})

	test('una página sin @meekojs/ui sólo mide el texto, y sin selección pide un elemento', async () => {
		const { panel, select } = await openColorPanel('<body style="background:#fff;color:#777"><p id="bare">Hola</p></body>', 'bare')
		await section(panel, 'no-ui').waitFor()
		assert.equal(await panel.locator('.ratio strong').innerText(), formatRatio(contrastRatio([119, 119, 119], [255, 255, 255])))
		assert.match(await panel.locator('[data-check="aa-text"]').innerText(), /No cumple/)
		await select('ninguno')
		await panel.getByText('Selecciona un elemento en Elements').waitFor()
	})
})
