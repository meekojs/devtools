/**
 * Loads an extension folder in Chrome for Testing, opens its panel inside DevTools over the fixture app
 * and uses it. Usage: `xvfb-run -a node scripts/try-extension.ts <folder> [screenshot.png]`.
 */
import type { CDPSession } from 'playwright-core'

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const extension = resolve(process.argv[2] ?? 'artifacts/extension')
const screenshot = process.argv[3]
const fixture = join(import.meta.dirname, '../../tests/fixture')
const patience = 10_000

async function until<T>(what: string, read: () => Promise<T | undefined | false>): Promise<T> {
	const limit = Date.now() + patience
	let failure: unknown
	while (Date.now() < limit) {
		try {
			const value = await read()
			if (value) return value
		} catch (error) {
			failure = error
		}
		await new Promise((done) => setTimeout(done, 100))
	}
	throw new Error(`Sin respuesta: ${what}`, { cause: failure })
}

/** What the script reads from the CDP messages that it receives. */
interface CdpMessage {
	readonly id?: number
	readonly method?: string
	readonly error?: { readonly message: string }
	readonly result?: CdpResult
	readonly params?: { readonly entry?: { readonly text: string }; readonly exceptionDetails?: CdpException }
}
interface CdpException {
	readonly text: string
	readonly exception?: { readonly description?: string }
}
interface CdpResult {
	readonly data?: string
	readonly result?: { readonly value?: unknown }
	readonly exceptionDetails?: CdpException
}

const describe = (details: CdpException): string => details.exception?.description ?? details.text

/** Sends CDP commands to a target that Playwright does not expose as a page, and keeps its console. */
async function attach(browser: CDPSession, targetId: string) {
	const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: false })
	const pending = new Map<number, (message: CdpMessage) => void>()
	const log: string[] = []
	let last = 0
	browser.on('Target.receivedMessageFromTarget', (packet) => {
		if (packet.sessionId !== sessionId) return
		const message = JSON.parse(packet.message) as CdpMessage
		if (message.id) pending.get(message.id)?.(message)
		else if (message.params?.entry) log.push(message.params.entry.text)
		else if (message.params?.exceptionDetails) log.push(describe(message.params.exceptionDetails))
	})
	async function send(method: string, params: object = {}): Promise<CdpResult> {
		const id = ++last
		const answer = new Promise<CdpResult>((done, fail) => {
			const timer = setTimeout(() => fail(new Error(`${method} no respondió`)), patience)
			pending.set(id, (message) => {
				clearTimeout(timer)
				if (message.error) fail(new Error(message.error.message))
				else done(message.result ?? {})
			})
		})
		await browser.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) })
		return answer
	}
	return {
		log,
		send,
		/** The caller says what the expression returns: it runs in another page. */
		async evaluate<T = unknown>(expression: string): Promise<T> {
			const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
			if (exceptionDetails) throw new Error(describe(exceptionDetails))
			return result?.value as T
		},
	}
}

const server = await createServer({ configFile: join(fixture, 'vite.config.ts'), root: fixture, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
const profile = await mkdtemp(join(tmpdir(), 'meeko-extension-'))
await server.listen()
const context = await chromium.launchPersistentContext(profile, {
	headless: false,
	viewport: null,
	args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--auto-open-devtools-for-tabs', '--window-size=1500,950'],
})
try {
	const page = context.pages()[0] ?? (await context.newPage())
	await page.goto(server.resolvedUrls!.local[0]!, { waitUntil: 'networkidle' })
	const browser = await context.browser()!.newBrowserCDPSession()
	const target = (what: string, match: (url: string) => boolean) => until(what, async () => (await browser.send('Target.getTargets')).targetInfos.find((info) => match(info.url)))

	const background = await target('la página devtools.html de la extensión', (url) => url.startsWith('chrome-extension://') && url.endsWith('/devtools.html'))
	console.log('OK   Chrome carga la extensión')
	const id = new URL(background.url).host
	const registration = await attach(browser, background.targetId)
	await until('el registro del panel', () => registration.evaluate<boolean>("document.documentElement.dataset.meekoPanelRegistered === 'true'"))
	console.log('OK   registra el panel')

	const frontend = await attach(browser, (await target('DevTools', (url) => url.startsWith('devtools://'))).targetId)
	await until('la pestaña del panel', () =>
		frontend.evaluate<boolean>(`import('./ui/legacy/legacy.js').then(async (UI) => {
			const view = UI.InspectorView.InspectorView.instance()
			const name = view.tabbedPane.tabIds().find((tab) => tab.startsWith('chrome-extension://${id}'))
			if (name) await view.showPanel(name)
			return Boolean(name)
		})`),
	)
	const opened = performance.now()
	const panel = await attach(browser, (await target('la página del panel', (url) => url.startsWith(`chrome-extension://${id}/`) && !url.endsWith('/devtools.html'))).targetId)
	await panel.send('Log.enable')
	await panel.send('Runtime.enable')
	const text = () => panel.evaluate<string>('document.body.innerText')
	try {
		await until('las instancias en el panel', async () => (await text()).includes('Counter'))
	} catch (error) {
		console.log('FALLO', { url: await panel.evaluate('location.href'), text: (await text()).slice(0, 400), log: panel.log })
		throw error
	}
	console.log(`OK   lista las instancias (${Math.round(performance.now() - opened)} ms desde que se abre)`)

	await panel.evaluate('document.querySelector(\'[aria-label^="Counter, instancia"]\').click()')
	await until('el detalle', async () => (await text()).includes('"count"'))
	console.log('OK   muestra las señales de la instancia')

	await panel.evaluate(`(() => {
		const field = document.querySelector('#edit-value')
		field.value = '41'
		field.dispatchEvent(new Event('input', { bubbles: true }))
	})()`)
	await panel.evaluate("document.querySelector('form.editor').requestSubmit()")
	await page.locator('#app button', { hasText: '41' }).waitFor({ timeout: patience })
	console.log('OK   edita una señal de la página')
	await page.locator('#app button').click()
	await until('el valor nuevo en el panel', async () => (await panel.evaluate("document.querySelector('#edit-value').value")) === '42')
	console.log('OK   sigue los cambios de la página')
	assert.equal(await panel.evaluate("getComputedStyle(document.querySelector('.ui-button')).fontFamily.includes('Geist')"), true)

	console.log('Tema:', await panel.evaluate('document.documentElement.dataset.theme'), '· consola:', panel.log.length ? panel.log : 'limpia')
	if (screenshot) await writeFile(screenshot, Buffer.from((await frontend.send('Page.captureScreenshot', { format: 'png' })).data ?? '', 'base64'))
} finally {
	await context.close()
	await server.close()
	await rm(profile, { recursive: true, force: true })
}
