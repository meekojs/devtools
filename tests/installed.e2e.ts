import type { DevtoolsSnapshot } from '@meekojs/meeko/devtools'
import type { BrowserContext, Page } from 'playwright-core'
import type { ViteDevServer } from 'vite'

import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import type { DevtoolsTarget } from './support/devtools-target'

import { commandExpression, normalizeSnapshot } from '../app/utils/protocol'
import { extensionRoot } from '../scripts/serve-extension'
import { attachToTarget, until } from './support/devtools-target'

const fixtureRoot = join(import.meta.dirname, 'fixture')
/** Las capturas del panel dentro de Chrome DevTools, para revisar el aspecto. */
const screenshots = join(import.meta.dirname, '../.meeko/screenshots')
// Google Chrome ya no admite --load-extension: hace falta Chrome for Testing.
const chromePath = process.env.MEEKO_CHROME_FOR_TESTING ?? chromium.executablePath()

describe('la extensión instalada en Chrome', { skip: !existsSync(chromePath) }, () => {
	let server: ViteDevServer
	let profile: string
	let context: BrowserContext
	let page: Page
	/** La página `devtools.html`, la que registra los paneles. */
	let background: DevtoolsTarget
	let frontend: DevtoolsTarget
	const isBackground = (url: string) => url.startsWith('chrome-extension://') && url.endsWith('/devtools.html')
	/** Meeko quita `index.html` de la dirección al arrancar: la página puede tener cualquiera de las dos. */
	const isPage = (name: string) => (url: string) => url.startsWith('chrome-extension://') && (url.endsWith(`/${name}`) || url.endsWith(`/${name}/index.html`))

	before(async () => {
		server = await createServer({ configFile: join(fixtureRoot, 'vite.config.ts'), root: fixtureRoot, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
		await server.listen()
		profile = await mkdtemp(join(tmpdir(), 'meeko-extension-'))
		context = await chromium.launchPersistentContext(profile, {
			executablePath: chromePath,
			headless: false,
			viewport: null,
			args: [`--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`, '--auto-open-devtools-for-tabs', '--window-size=1500,950'],
		})
		page = context.pages()[0] ?? (await context.newPage())
		await page.goto(server.resolvedUrls!.local[0]!, { waitUntil: 'networkidle' })
		await page.waitForFunction(() => window.__MEEKO_DEVTOOLS__?.snapshot().instances.some((instance) => instance.name === 'Counter'))
		const browser = await context.browser()!.newBrowserCDPSession()
		background = await attachToTarget(browser, isBackground, 'la página devtools.html de la extensión')
		await until('el registro del panel', () => background.evaluate<boolean>("document.documentElement.dataset.meekoPanelRegistered === 'true'"))
		frontend = await attachToTarget(browser, (url) => url.startsWith('devtools://'), 'Chrome DevTools')
	})
	after(async () => {
		await context?.close()
		await server?.close()
		if (profile) await rm(profile, { recursive: true, force: true })
	})

	/** Evalúa en la página con la API real de Chrome, no con Playwright. */
	async function inspectedWindow<T>(expression: string): Promise<T> {
		const { value, exception } = await background.evaluate<{ value: T; exception?: object }>(`new Promise((resolve) => chrome.devtools.inspectedWindow.eval(${JSON.stringify(expression)}, (value, exception) => resolve({ value, exception })))`)
		assert.equal(exception, undefined, JSON.stringify(exception))
		return value
	}
	const readSnapshot = () => inspectedWindow<DevtoolsSnapshot>('window.__MEEKO_DEVTOOLS__.snapshot()')
	const counterOf = (snapshot: DevtoolsSnapshot) => snapshot.instances.find((instance) => instance.name === 'Counter')!

	/** Abre una pestaña de Chrome DevTools desde su propio código: Playwright no llega a ella. */
	async function showView(find: string): Promise<void> {
		await until(`la pestaña ${find}`, () =>
			frontend.evaluate<boolean>(`import('./ui/legacy/legacy.js').then(async (UI) => {
				const { tabbedPane } = UI.InspectorView.InspectorView.instance()
				const name = tabbedPane.tabIds().find((tab) => ${find})
				if (name) await UI.InspectorView.InspectorView.instance().showPanel(name)
				return Boolean(name)
			})`),
		)
	}
	async function capture(name: string): Promise<void> {
		await mkdir(screenshots, { recursive: true })
		await writeFile(join(screenshots, `${name}.png`), Buffer.from((await frontend.send('Page.captureScreenshot', { format: 'png' })).data ?? '', 'base64'))
	}

	test('la API de Chrome transporta las instancias, las órdenes y los eventos de una app real', async () => {
		const initial = await readSnapshot()
		const { id } = counterOf(initial)
		assert.equal(initial.protocolVersion, 1)
		assert.deepEqual(await inspectedWindow(commandExpression('select', [id])), { ok: true })
		assert.equal((await readSnapshot()).selectedId, id)
		const highlighted = () => inspectedWindow<boolean>("!!document.querySelector('[data-meeko-devtools-highlight]')")
		await inspectedWindow(commandExpression('highlight', [id]))
		assert.equal(await highlighted(), true)
		await inspectedWindow(commandExpression('highlight', [null]))
		assert.equal(await highlighted(), false)
		await inspectedWindow(commandExpression('setBreakpoint', [id, true]))
		assert.equal(counterOf(await readSnapshot()).breakpoint, true)
		await inspectedWindow(commandExpression('setBreakpoint', [id, false]))

		await page.locator('#app button').click()
		const updated = await readSnapshot()
		assert.equal(counterOf(updated).signals.count, 3)
		const event = updated.events.find((item) => item.kind === 'signal' && item.instanceId === id && item.componentName === 'Counter' && item.file?.endsWith('Counter.meeko') && item.detail === 'count' && item.value === 3)
		assert.ok(event)
		assert.ok(event.reads?.some((read) => read.file.endsWith('Counter.meeko') && read.expression === 'count.value' && read.kind === 'text' && read.line > 0 && read.column > 0))
		assert.ok(event.reads?.some((read) => read.kind === 'computed' && read.expression === '() => count.value * 2'))
		assert.ok(event.write?.kind === 'assignment' && event.write.expression === 'count.value++' && event.write.file.endsWith('Counter.meeko') && event.write.line > 0 && event.write.column > 0)
		assert.equal(normalizeSnapshot(updated)?.protocolVersion, 1)

		assert.deepEqual(await inspectedWindow(commandExpression('setSignal', [id, 'count', 10])), { ok: true })
		await page.locator('#app button', { hasText: '10 · doble: 20' }).waitFor()
		assert.equal((await inspectedWindow<{ ok: boolean }>(commandExpression('setSignal', [id, 'doubled', 1]))).ok, false)
		assert.deepEqual((await readSnapshot()).events.filter((item) => item.kind === 'signal' && item.instanceId === id).at(-1)?.write, { kind: 'devtools' })
	})

	test('el panel Meeko lista las instancias, edita una señal y sigue los cambios de la página', async () => {
		await showView("tab.startsWith('chrome-extension://')")
		const panel = await attachToTarget(await context.browser()!.newBrowserCDPSession(), isPage('panel'), 'la página del panel')
		await until('la instancia en la lista', () => panel.evaluate<boolean>(`Boolean(document.querySelector('#instances-title')) && document.body.innerText.includes('Counter')`))
		await panel.evaluate(`[...document.querySelectorAll('.instances button')].find((button) => button.textContent.includes('Counter')).click()`)
		const value = () => panel.evaluate<string | undefined>("document.querySelector('#edit-value')?.value")
		await until('el editor de la señal', async () => (await value()) !== undefined)
		await panel.evaluate(`(() => {
			const field = document.querySelector('#edit-value')
			field.value = '41'
			field.dispatchEvent(new Event('input', { bubbles: true }))
			field.form.requestSubmit()
		})()`)
		await page.locator('#app button', { hasText: '41 · doble: 82' }).waitFor()
		await page.locator('#app button').click()
		await until('el valor nuevo en el panel', async () => (await value()) === '42')
		await capture('panel')
		assert.deepEqual(panel.log, [], 'Chrome no bloquea nada ni hay errores')
	})

	test('el panel lateral Meeko Color mide el elemento elegido en Elements', async () => {
		await showView("tab === 'elements'")
		await until('la pestaña Meeko Color', () =>
			frontend.evaluate<boolean>(`import('./ui/legacy/legacy.js').then(async (UI) => {
				const view = [...UI.ViewManager.ViewManager.instance().views.values()].find((item) => item.title() === 'Meeko Color')
				if (view) await UI.ViewManager.ViewManager.instance().showView(view.viewId())
				return Boolean(view)
			})`),
		)
		const color = await attachToTarget(await context.browser()!.newBrowserCDPSession(), isPage('color'), 'la página del panel lateral')
		await until('la medición', () => color.evaluate<boolean>(`Boolean(document.querySelector('[data-section="text"] [data-element]')?.textContent)`))
		await capture('color')
		assert.deepEqual(color.log, [], 'Chrome no bloquea nada ni hay errores')
	})
})
