import type { ReadonlySignal } from '@meekojs/meeko'
import type { DevtoolsInstance, DevtoolsSnapshot } from '@meekojs/meeko/devtools'

import { computed, onCleanup, onMounted, signal } from '@meekojs/meeko'

import type { CommandArguments, DevtoolsCommand } from '../utils/protocol'

import { coalesce } from '../utils/coalesce'
import { errorText, evaluateInPage } from '../utils/inspected-window'
import { commandExpression, normalizeCommandResult, normalizeSnapshot, protocolMismatch, snapshotExpression } from '../utils/protocol'

const pollInterval = 700

export type Connection = { readonly state: 'searching' | 'connected' | 'missing' } | { readonly state: 'incompatible' | 'failed'; readonly reason: string }

export interface InspectedApp {
	readonly connection: ReadonlySignal<Connection>
	readonly snapshot: ReadonlySignal<DevtoolsSnapshot | null>
	readonly selected: ReadonlySignal<DevtoolsInstance | undefined>
	/** La instancia resaltada en la página. */
	readonly highlightedId: ReadonlySignal<string | null>
	/** Por qué falló la última acción sobre una instancia; vacío si fue bien. */
	readonly failure: ReadonlySignal<string>
	select(id: string): Promise<void>
	toggleHighlight(): Promise<void>
	toggleBreakpoint(): Promise<void>
	/** Pide una orden al runtime y lee el resultado. Devuelve el motivo si la rechaza. */
	run<K extends DevtoolsCommand>(command: K, ...args: CommandArguments<K>): Promise<string | undefined>
}

/** Lee la aplicación inspeccionada mientras el panel está visible. Se llama una vez, durante el setup. */
export function useInspectedApp(): InspectedApp {
	const connection = signal<Connection>({ state: 'searching' })
	const snapshot = signal<DevtoolsSnapshot | null>(null)
	const selected = computed(() => snapshot.value?.instances.find((instance) => instance.id === snapshot.value?.selectedId))
	const highlightedId = signal<string | null>(null)
	const failure = signal('')
	let signature = ''

	function publish(next: DevtoolsSnapshot | null, status: Connection): void {
		connection.value = status
		// Most reads bring nothing new: without a change, nothing is painted.
		const nextSignature = JSON.stringify(next)
		if (nextSignature === signature) return
		signature = nextSignature
		snapshot.value = next
		if (!next?.instances.some((instance) => instance.id === highlightedId.value)) highlightedId.value = null
	}

	const refresh = coalesce(async () => {
		try {
			const raw = await evaluateInPage(snapshotExpression())
			const mismatch = protocolMismatch(raw)
			const next = mismatch ? null : normalizeSnapshot(raw)
			publish(next, mismatch ? { state: 'incompatible', reason: mismatch } : { state: next ? 'connected' : 'missing' })
		} catch (error) {
			publish(null, { state: 'failed', reason: errorText(error) })
		}
	})

	async function run<K extends DevtoolsCommand>(command: K, ...args: CommandArguments<K>): Promise<string | undefined> {
		try {
			const result = normalizeCommandResult(await evaluateInPage(commandExpression(command, args)))
			if (!result.ok) return result.error
			await refresh()
			return undefined
		} catch (error) {
			return errorText(error)
		}
	}

	async function highlight(id: string | null): Promise<boolean> {
		failure.value = (await run('highlight', id)) ?? ''
		if (failure.value) return false
		highlightedId.value = id
		return true
	}

	onMounted(() => {
		let timer: ReturnType<typeof setInterval> | undefined
		function follow(visible: boolean): void {
			clearInterval(timer)
			timer = visible ? setInterval(() => void refresh(), pollInterval) : undefined
			if (visible) void refresh()
		}
		// Chrome hides a panel without telling its page: devtools.js does.
		function received(event: MessageEvent<{ readonly source?: string; readonly visible?: boolean } | null>): void {
			if (event.origin === location.origin && event.data?.source === 'meeko-devtools') follow(event.data.visible === true)
		}
		const visibilityChanged = (): void => follow(!document.hidden)
		function closed(): void {
			follow(false)
			if (highlightedId.value) void evaluateInPage(commandExpression('highlight', [null]))
		}
		window.addEventListener('message', received)
		window.addEventListener('pagehide', closed)
		document.addEventListener('visibilitychange', visibilityChanged)
		follow(true)
		onCleanup(() => {
			clearInterval(timer)
			window.removeEventListener('message', received)
			window.removeEventListener('pagehide', closed)
			document.removeEventListener('visibilitychange', visibilityChanged)
		})
	})

	return {
		connection,
		snapshot,
		selected,
		highlightedId,
		failure,
		run,
		async select(id) {
			if (highlightedId.value && highlightedId.value !== id && !(await highlight(null))) return
			failure.value = (await run('select', id)) ?? ''
		},
		async toggleHighlight() {
			const id = selected.value?.id
			if (id) await highlight(highlightedId.value === id ? null : id)
		},
		async toggleBreakpoint() {
			const instance = selected.value
			if (instance) failure.value = (await run('setBreakpoint', instance.id, !instance.breakpoint)) ?? ''
		},
	}
}
