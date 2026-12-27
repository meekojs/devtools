import type { DevtoolsEvent, DevtoolsForm, DevtoolsInstance } from '@meekojs/meeko/devtools'
import type { Browser, Page } from 'playwright-core'

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { chromium } from 'playwright-core'

import type { ExtensionServer } from '../scripts/serve-extension'
import type { SampleApp } from './support/bridge'

import { chromePath } from '../scripts/chrome'
import { serveExtension } from '../scripts/serve-extension'
import { bridgeScript } from './support/bridge'

const contactForm: DevtoolsForm = {
	id: 'form-1',
	label: 'contactoConUnNombreMuyLargoParaProbarElAncho',
	values: { name: 'Ana', email: 'sin-arroba', items: [{ label: 'uno' }] },
	messages: { email: ['Falta la arroba.', 'Falta el punto.'] },
	error: null,
	touched: ['email'],
	dirty: ['email', 'name'],
	submitCount: 1,
	validating: false,
	submitting: false,
	pending: false,
	submitted: false,
	lastOutcome: { status: 'invalid', message: 'Revisa los datos.' },
	validateOn: 'blur',
	fieldValidateOn: { email: 'change' },
	action: '/contact',
	arrays: { items: ['r0'] },
}
const counter: DevtoolsInstance = {
	id: 'meeko-1',
	componentId: 'counter',
	name: 'Counter',
	file: '/src/Counter.meeko',
	props: { caption: 'Un valor largo para validar que las propiedades no ensanchan el panel' },
	signals: { count: 1, NombreDeSeñalExtremadamenteLargoSinEspaciosParaProbarElAncho: 'x'.repeat(120) },
	parentId: null,
	childIds: ['meeko-2'],
	status: 'hydrated',
	breakpoint: false,
	forms: [contactForm],
}
const nested: DevtoolsInstance = { ...counter, id: 'meeko-2', props: {}, signals: { count: 2 }, parentId: 'meeko-1', childIds: [], forms: [] }
/** What the panel may take to show a change, in milliseconds: it reads the page every 700. */
const patience = 5000
const at = Date.UTC(2026, 0, 1)
const signalEvent: DevtoolsEvent = {
	id: 1,
	at,
	kind: 'signal',
	instanceId: 'meeko-1',
	detail: 'NombreDeSeñalExtremadamenteLargoSinEspaciosParaProbarElAncho',
	componentName: 'Counter',
	file: '/src/Counter.meeko',
	value: 2,
	reads: [
		{ file: '/src/Counter.meeko', line: 4, column: 10, expression: 'count.value', kind: 'text' },
		{ file: '/src/Counter.meeko', line: 5, column: 26, expression: '() => count.value * 2', kind: 'computed' },
	],
	write: { kind: 'assignment', file: '/src/Counter.meeko', line: 16, column: 41, expression: 'count.value++' },
}
const navigationEvent: DevtoolsEvent = { id: 2, at, kind: 'navigation', instanceId: 'operation-1', detail: 'commit · /users/[id] · 14.5 ms', activity: { operationId: 1, route: '/users/[id]', phase: 'commit', durationMs: 14.5 } }
const dataEvent: DevtoolsEvent = { id: 3, at, kind: 'data', instanceId: 'operation-2', detail: 'ready · cache · 0.0 ms', activity: { operationId: 2, route: null, phase: 'ready', source: 'cache', durationMs: 0 } }
const app: SampleApp = { instances: [counter, nested], events: [signalEvent, navigationEvent, dataEvent], selectedId: 'meeko-1' }

describe('el panel Componentes compilado', { skip: !chromePath }, () => {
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

	/** Opens the panel over an application; a script error or a request to another site fails the test when the page closes. */
	async function openPanel(sample: SampleApp, { width = 900, height = 740 } = {}): Promise<Page> {
		const page = await browser.newPage({ viewport: { width, height } })
		page.setDefaultTimeout(patience)
		const errors: string[] = []
		page.on('pageerror', (error) => errors.push(error.message))
		// The listing of the store says that the extension sends nothing.
		page.on('request', (request) => {
			if (!request.url().startsWith(server.url) && !request.url().startsWith('data:')) errors.push(`Pide ${request.url()}`)
		})
		await page.addInitScript(bridgeScript(sample))
		await page.goto(`${server.url}/panel/index.html`, { waitUntil: 'domcontentloaded' })
		// `await using` closes the page through `close`.
		const close = page.close.bind(page)
		page.close = async () => {
			await close()
			assert.deepEqual(errors, [])
		}
		return page
	}
	const instanceButton = (page: Page, id: string) => page.getByRole('button', { name: `Counter, instancia ${id}`, exact: true })
	const events = (page: Page) => page.locator('[data-kind]')
	const editor = (page: Page) => page.getByRole('form', { name: 'Editar señal' })
	const field = (page: Page) => page.getByLabel('Nuevo valor (JSON)')

	for (const width of [360, 400, 420, 800]) {
		test(`cabe en ${width}px sin desbordar, con la lista, el detalle y los eventos a la vista`, async () => {
			await using page = await openPanel(app, { width })
			await page.getByRole('heading', { name: 'Counter meeko-1' }).waitFor()
			await page.getByText('2 lecturas dependen de la señal').click()
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
			for (const [name, content] of [
				['lista', page.locator('#instances-title')],
				['detalle', page.getByRole('article')],
				['eventos', page.locator('#events-title')],
			] as const) {
				const box = await content.evaluate((element) => {
					const pane = element.closest('.ui-resizable__panel')!
					const bounds = pane.getBoundingClientRect()
					return { width: bounds.width, height: bounds.height, bottom: bounds.bottom, clipped: pane.scrollWidth > pane.clientWidth }
				})
				assert.ok(box.width > 120 && box.height > 80 && box.bottom <= 740 && !box.clipped, `${name}: ${JSON.stringify(box)}`)
			}
		})
	}

	test('sin Meeko o con otro protocolo explica por qué no hay nada que ver', async () => {
		await using missing = await openPanel({ protocolVersion: 0 })
		await missing.getByRole('status').filter({ hasText: 'Meeko no detectado' }).waitFor()
		await missing.getByText('Abre una aplicación Meeko con Vite').waitFor()
		await using newer = await openPanel({ protocolVersion: 2 })
		await newer.getByRole('status').filter({ hasText: 'Protocolo no compatible' }).waitFor()
		await newer.getByText('Versión de protocolo no compatible').waitFor()
		await newer.getByText(/protocolo DevTools 2 y esta extensión admite el 1/).waitFor()
	})

	test('filtra las instancias y las recorre con las flechas', async () => {
		await using page = await openPanel(app)
		await instanceButton(page, 'meeko-1').focus()
		await page.keyboard.press('ArrowDown')
		assert.equal(await instanceButton(page, 'meeko-2').evaluate((button) => button === document.activeElement), true)
		await page.keyboard.press('Enter')
		await page.getByRole('heading', { name: 'Counter meeko-2' }).waitFor()
		assert.equal(await instanceButton(page, 'meeko-2').evaluate((button) => button === document.activeElement), true, 'repintar no quita el foco')
		await page.getByLabel('Filtrar componentes').fill('nada')
		await page.getByText('No hay componentes que coincidan.').waitFor()
		assert.equal(await instanceButton(page, 'meeko-1').count(), 0)
	})

	test('resalta una instancia, y elegir otra quita el resaltado', async () => {
		await using page = await openPanel(app)
		const highlight = page.getByRole('button', { name: 'Resaltar en la página' })
		await highlight.click()
		await page.locator('button[aria-pressed="true"]', { hasText: 'Resaltar' }).waitFor()
		await instanceButton(page, 'meeko-2').click()
		await page.getByRole('heading', { name: 'Counter meeko-2' }).waitFor()
		assert.equal(await highlight.getAttribute('aria-pressed'), 'false')
		assert.deepEqual(await page.evaluate(() => window.bridgeLog.highlighted), ['meeko-1', null])
	})

	test('marca el breakpoint en el detalle y en la lista', async () => {
		await using page = await openPanel(app)
		await page.getByRole('button', { name: 'Breakpoint' }).click()
		await page.getByRole('list').getByText('breakpoint activo').waitFor({ state: 'attached' })
		assert.equal(await page.getByRole('button', { name: 'Breakpoint' }).getAttribute('aria-pressed'), 'true')
	})

	test('explica un JSON no válido a la vista y aplica uno válido', async () => {
		await using page = await openPanel(app, { width: 360 })
		assert.equal(await field(page).inputValue(), '1')
		await field(page).fill('{ nope')
		await page.getByRole('button', { name: 'Aplicar valor' }).click()
		const alert = editor(page).getByRole('alert')
		await alert.filter({ hasText: 'JSON no válido' }).waitFor()
		assert.equal(
			await alert.evaluate((message) => {
				const box = message.getBoundingClientRect()
				const pane = message.closest('.ui-resizable__panel')!.getBoundingClientRect()
				return box.top >= pane.top && box.bottom <= pane.bottom
			}),
			true,
			'el error queda fuera de la vista',
		)
		await field(page).fill('{"total": 5}')
		await page.getByRole('button', { name: 'Aplicar valor' }).click()
		await editor(page).getByText('Señal count actualizada.').waitFor()
		await page.locator('pre', { hasText: '"total": 5' }).waitFor()
		assert.match(await events(page).first().innerText(), /Escrita desde DevTools/)
	})

	test('no pisa lo que se escribe en el editor hasta cambiar de señal o de instancia', async () => {
		await using page = await openPanel(app)
		await field(page).fill('7')
		const reads = await page.evaluate(() => window.bridgeLog.snapshots)
		await page.waitForFunction((before) => window.bridgeLog.snapshots > before + 1, reads)
		assert.equal(await field(page).inputValue(), '7')
		await instanceButton(page, 'meeko-2').click()
		await page.getByRole('heading', { name: 'Counter meeko-2' }).waitFor()
		assert.equal(await field(page).inputValue(), '2')
	})

	test('enseña los formularios de useForm, los valida y los restablece', async () => {
		await using page = await openPanel(app)
		const card = page.getByRole('region', { name: 'Formularios' })
		const text = await card.innerText()
		for (const expected of [/contactoConUnNombre/, /Envíos\s+1/, /Estado\s+en reposo/, /Último resultado\s+Datos no válidos: Revisa los datos\./, /Validación\s+al salir del campo/, /Por campo\s+email: al cambiar/, /Acción\s+\/contact/, /Filas de items\s+r0/, /email\s+Falta la arroba\. · Falta el punto\./]) assert.match(text, expected)
		assert.match(await card.locator('[data-path="email"]').innerText(), /email: "sin-arroba"\s*mensaje\s*tocado\s*cambiado/)
		assert.match(await card.locator('[data-path="items.0.label"]').innerText(), /label: "uno"/)

		await card.getByRole('button', { name: 'Validar el formulario' }).click()
		await card.getByRole('status').filter({ hasText: 'Validación iniciada.' }).waitFor()
		await card.getByText('Escribe un nombre.').waitFor()
		assert.equal(await card.locator('[data-path]', { hasText: 'mensaje' }).count(), 2)

		await card.getByRole('button', { name: 'Restablecer el formulario' }).click()
		await card.getByText('Sin mensajes.').waitFor()
		assert.match(await card.innerText(), /Último resultado\s+Sin envíos/)
	})

	test('cuenta de cada evento su origen, su valor y qué lee la señal', async () => {
		await using page = await openPanel(app)
		const signal = page.locator('[data-kind="signal"]')
		assert.match(await signal.innerText(), /Counter.*meeko-1 · \/src\/Counter\.meeko.*→ 2.*Escrita en \/src\/Counter\.meeko:16:41: count\.value\+\+/s)
		await signal.getByText('2 lecturas dependen de la señal').click()
		assert.match(await signal.getByRole('list').innerText(), /Counter\.meeko:4:10 texto: count\.value.*Counter\.meeko:5:26 computed: \(\) => count\.value \* 2/s)
	})

	test('filtra los eventos por tipo y por la instancia seleccionada', async () => {
		await using page = await openPanel(app)
		await events(page).first().waitFor()
		const kinds = () => events(page).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-kind')))
		assert.deepEqual(await kinds(), ['data', 'navigation', 'signal'], 'el más reciente, primero')
		await page.getByRole('radio', { name: 'Navegación y datos' }).check()
		assert.deepEqual(await kinds(), ['data', 'navigation'])
		assert.match(await page.locator('[data-kind="navigation"]').innerText(), /Navegación.*\/users\/\[id\].*14\.5 ms/s)
		assert.match(await page.locator('[data-kind="data"]').innerText(), /Datos.*cache/s)
		await page.getByRole('radio', { name: 'Señales' }).check()
		assert.deepEqual(await kinds(), ['signal'])
		await page.getByLabel('Sólo la instancia seleccionada').check()
		await instanceButton(page, 'meeko-2').click()
		await page.getByText('Sin eventos registrados.').waitFor()
	})

	test('lleva de un evento a su instancia', async () => {
		await using page = await openPanel({ ...app, selectedId: 'meeko-2' })
		await page.getByRole('button', { name: 'Seleccionar Counter, instancia meeko-1' }).click()
		await page.getByRole('heading', { name: 'Counter meeko-1' }).waitFor()
	})

	test('deja de leer la página cuando Chrome oculta el panel', async () => {
		await using page = await openPanel(app)
		await instanceButton(page, 'meeko-1').waitFor()
		const show = (visible: boolean) => page.evaluate((next) => window.postMessage({ source: 'meeko-devtools', visible: next }, location.origin), visible)
		const reads = () => page.evaluate(() => window.bridgeLog.snapshots)
		await show(false)
		await page.waitForTimeout(100)
		const hidden = await reads()
		await page.waitForTimeout(1000)
		assert.equal(await reads(), hidden)
		await show(true)
		await page.waitForFunction((before) => window.bridgeLog.snapshots > before, hidden)
	})

	test('usa el tema de Chrome DevTools antes que el del sistema', async () => {
		await using dark = await openPanel({ ...app, themeName: 'dark' })
		assert.equal(await dark.evaluate(() => document.documentElement.dataset.theme), 'dark')
		await using light = await openPanel({ ...app, themeName: 'default' })
		assert.equal(await light.evaluate(() => document.documentElement.dataset.theme), 'light')
	})
})
