import type { ReadonlySignal } from '@meekojs/meeko'
import type { DevtoolsHook, DevtoolsInstance, DevtoolsSnapshot } from '@meekojs/meeko/devtools'

import { computed, onCleanup, onMounted, signal } from '@meekojs/meeko'

import { protocol } from './protocol'

const pollInterval = 700

export type Connection = { readonly state: 'searching' | 'connected' | 'missing' } | { readonly state: 'incompatible' | 'failed'; readonly reason: string }

export interface InspectedApp {
	readonly snapshot: ReadonlySignal<DevtoolsSnapshot | null>
	readonly selected: ReadonlySignal<DevtoolsInstance | undefined>
	readonly connection: ReadonlySignal<Connection>
	run<K extends 'select' | 'highlight' | 'setBreakpoint' | 'setSignal'>(command: K, ...args: Parameters<NonNullable<DevtoolsHook[K]>>): Promise<string | undefined>
}

function evaluate(expression: string): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const inspected = typeof chrome === 'undefined' ? undefined : chrome.devtools?.inspectedWindow
		if (!inspected) {
			reject(new Error('Abre este panel desde Chrome DevTools'))
			return
		}
		inspected.eval(expression, (result, exception) => {
			if (exception) reject(new Error(exception.value ?? exception.description ?? 'La página no respondió'))
			else resolve(result)
		})
	})
}

/** Reads the inspected application while the panel is visible. Call it once, during setup. */
export function useInspectedApp(): InspectedApp {
	const snapshot = signal<DevtoolsSnapshot | null>(null)
	const connection = signal<Connection>({ state: 'searching' })
	let reading = false
	let signature = ''

	function publish(next: DevtoolsSnapshot | null, status: Connection): void {
		connection.value = status
		const nextSignature = JSON.stringify(next)
		if (nextSignature === signature) return
		signature = nextSignature
		snapshot.value = next
	}

	async function refresh(): Promise<void> {
		if (reading || document.hidden) return
		reading = true
		try {
			const raw = await evaluate(protocol.snapshotExpression())
			const mismatch = protocol.protocolMismatch(raw)
			const next = mismatch ? null : protocol.normalizeSnapshot(raw)
			publish(next, mismatch ? { state: 'incompatible', reason: mismatch } : { state: next ? 'connected' : 'missing' })
		} catch (error) {
			publish(null, { state: 'failed', reason: error instanceof Error ? error.message : String(error) })
		} finally {
			reading = false
		}
	}

	onMounted(() => {
		void refresh()
		const timer = setInterval(() => void refresh(), pollInterval)
		onCleanup(() => clearInterval(timer))
	})

	return {
		snapshot,
		selected: computed(() => snapshot.value?.instances.find((instance) => instance.id === snapshot.value?.selectedId)),
		connection,
		/** Resolves to the reason when the application rejects the command. */
		async run(command, ...args) {
			try {
				const result = protocol.normalizeCommandResult(await evaluate(protocol.commandExpression(command, args)))
				await refresh()
				return result.ok ? undefined : result.error
			} catch (error) {
				return error instanceof Error ? error.message : String(error)
			}
		},
	}
}
