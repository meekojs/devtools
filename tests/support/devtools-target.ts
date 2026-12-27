import type { CDPSession } from 'playwright-core'

/** The part of a CDP message that the tests read. */
interface CdpMessage {
	readonly id?: number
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

export interface DevtoolsTarget {
	/** What Chrome logs about the page: script errors and what the security policy blocks. */
	readonly log: readonly string[]
	send(method: string, params?: object): Promise<CdpResult>
	/** The caller says what the expression returns: it runs in another page. */
	evaluate<T = unknown>(expression: string): Promise<T>
}

const patience = 10_000
const errorText = (details: CdpException): string => details.exception?.description ?? details.text

/** Repeats a reading until it has a value. A reading that fails is one without a value yet. */
export async function until<T>(what: string, read: () => Promise<T | undefined | false>): Promise<T> {
	const limit = Date.now() + patience
	let failure: unknown
	while (Date.now() < limit) {
		try {
			const value = await read()
			if (value) return value
		} catch (error) {
			failure = error
		}
		await new Promise((resolve) => setTimeout(resolve, 100))
	}
	throw new Error(`No llegó: ${what}`, { cause: failure })
}

/** Attaches to a page of Chrome DevTools or of an extension, which Playwright does not expose. */
export async function attachToTarget(browser: CDPSession, matches: (url: string) => boolean, what: string): Promise<DevtoolsTarget> {
	let seen: readonly string[] = []
	const target = await until(what, async () => {
		const { targetInfos } = await browser.send('Target.getTargets')
		seen = targetInfos.map((info) => info.url)
		return targetInfos.find((info) => matches(info.url))
	}).catch((error: unknown) => {
		throw new Error(`No está ${what} entre las páginas abiertas: ${seen.join(', ')}`, { cause: error })
	})
	const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: false })
	const pending = new Map<number, (message: CdpMessage) => void>()
	const log: string[] = []
	let last = 0
	browser.on('Target.receivedMessageFromTarget', (packet) => {
		if (packet.sessionId !== sessionId) return
		const message = JSON.parse(packet.message) as CdpMessage
		if (message.id) pending.get(message.id)?.(message)
		else if (message.params?.entry) log.push(message.params.entry.text)
		else if (message.params?.exceptionDetails) log.push(errorText(message.params.exceptionDetails))
	})
	async function send(method: string, params: object = {}): Promise<CdpResult> {
		const id = ++last
		const answer = new Promise<CdpResult>((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(`${method} no respondió`)), patience)
			pending.set(id, (message) => {
				clearTimeout(timer)
				pending.delete(id)
				if (message.error) reject(new Error(message.error.message))
				else resolve(message.result ?? {})
			})
		})
		await browser.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) })
		return answer
	}
	await send('Log.enable')
	await send('Runtime.enable')
	return {
		log,
		send,
		async evaluate<T>(expression: string) {
			const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
			if (exceptionDetails) throw new Error(errorText(exceptionDetails))
			return result?.value as T
		},
	}
}
