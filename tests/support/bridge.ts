import type { DevtoolsEvent, DevtoolsForm, DevtoolsHook, DevtoolsInstance } from '@meekojs/meeko/devtools'

/** The application that a test or a store image shows in the panel. */
export interface SampleApp {
	/** `0` is a page without Meeko. */
	readonly protocolVersion?: number
	readonly instances?: readonly DevtoolsInstance[]
	readonly events?: readonly DevtoolsEvent[]
	readonly selectedId?: string | null
	/** The theme of Chrome DevTools. */
	readonly themeName?: string
}

/** What the page of the test keeps to check what the panel asked for. */
export interface BridgeLog {
	snapshots: number
	readonly highlighted: (string | null)[]
}

declare global {
	interface Window {
		bridgeLog: BridgeLog
	}
}

/** A script for `page.addInitScript` that puts the application, its runtime and the API of Chrome DevTools in the page of the panel. */
export function bridgeScript(app: SampleApp): string {
	return `(${installBridge.toString()})(${JSON.stringify(app)})`
}

/** Runs in the browser: it uses nothing from outside. */
function installBridge(app: SampleApp): void {
	const instances = structuredClone(app.instances ?? []) as DevtoolsInstance[]
	const events = structuredClone(app.events ?? []) as DevtoolsEvent[]
	let selectedId = app.selectedId ?? null
	const log: BridgeLog = { snapshots: 0, highlighted: [] }

	function change(id: string, next: (instance: DevtoolsInstance) => Partial<DevtoolsInstance>): void {
		const index = instances.findIndex((instance) => instance.id === id)
		const instance = instances[index]
		if (instance) instances[index] = { ...instance, ...next(instance) }
	}
	function changeForm(id: string, formId: string, next: (form: DevtoolsForm) => Partial<DevtoolsForm>): ReturnType<DevtoolsHook['setSignal']> {
		if (!instances.some((instance) => instance.id === id && instance.forms?.some((form) => form.id === formId))) return { ok: false, error: 'Unknown form' }
		change(id, (instance) => ({ forms: (instance.forms ?? []).map((form) => (form.id === formId ? { ...form, ...next(form) } : form)) }))
		return { ok: true }
	}

	const hook = {
		protocolVersion: app.protocolVersion ?? 1,
		snapshot() {
			log.snapshots++
			return structuredClone({ protocolVersion: app.protocolVersion ?? 1, instances, events, selectedId })
		},
		select(id: string) {
			selectedId = id
		},
		highlight(id: string | null) {
			log.highlighted.push(id)
		},
		setBreakpoint(id: string, enabled: boolean) {
			change(id, () => ({ breakpoint: enabled }))
		},
		setSignal(id: string, name: string, value: DevtoolsInstance['signals'][string]) {
			const instance = instances.find((item) => item.id === id)
			if (!instance || !(name in instance.signals)) return { ok: false, error: 'no writable signal' }
			change(id, ({ signals }) => ({ signals: { ...signals, [name]: value } }))
			events.push({ id: events.length + 1, at: Date.now(), kind: 'signal', instanceId: id, detail: name, componentName: instance.name, file: instance.file, value, write: { kind: 'devtools' } })
			return { ok: true }
		},
		validateForm: (id: string, formId: string) => changeForm(id, formId, (form) => ({ messages: { name: ['Escribe un nombre.'], ...form.messages }, touched: ['email', 'name'] })),
		resetForm: (id: string, formId: string) => changeForm(id, formId, () => ({ messages: {}, touched: [], dirty: [], lastOutcome: null, submitCount: 0 })),
	}
	const devtools = {
		panels: { themeName: app.themeName },
		inspectedWindow: {
			eval(expression: string, callback: (result: unknown, exception?: { value: string }) => void) {
				try {
					callback(window.eval(expression))
				} catch (error) {
					callback(undefined, { value: String(error) })
				}
			},
		},
	}
	Object.assign(window, { bridgeLog: log }, app.protocolVersion === 0 ? {} : { __MEEKO_DEVTOOLS__: hook })
	Object.defineProperty(window, 'chrome', { configurable: true, value: { devtools } })
}
