import type { DevtoolsActivity, DevtoolsCommandResult, DevtoolsEvent, DevtoolsEventKind, DevtoolsForm, DevtoolsFormMode, DevtoolsFormOutcome, DevtoolsHook, DevtoolsInstance, DevtoolsProtocolVersion, DevtoolsReadKind, DevtoolsReadSite, DevtoolsSnapshot, DevtoolsValue, DevtoolsWriteSite } from '@meekojs/meeko/devtools'

export type DevtoolsCommand = 'select' | 'highlight' | 'setBreakpoint' | 'setSignal' | 'validateForm' | 'resetForm'
export type CommandArguments<K extends DevtoolsCommand> = Parameters<NonNullable<DevtoolsHook[K]>>

/** Un componente con sus instancias. */
export interface InstanceGroup {
	readonly key: string
	readonly name: string
	readonly file: string
	readonly instances: DevtoolsInstance[]
}

type Raw = Readonly<Record<string, unknown>>

/** Única versión del protocolo que entiende esta extensión. */
export const SUPPORTED_PROTOCOL_VERSION: DevtoolsProtocolVersion = 1

const commands: ReadonlySet<string> = new Set<DevtoolsCommand>(['select', 'highlight', 'setBreakpoint', 'setSignal', 'validateForm', 'resetForm'])
const eventKinds = new Set<DevtoolsEventKind>(['mount', 'unmount', 'signal', 'breakpoint', 'select', 'hmr', 'navigation', 'data'])
const readKinds = new Set<DevtoolsReadKind>(['text', 'attribute', 'computed', 'if', 'each', 'prop'])
const formModes = new Set<DevtoolsFormMode>(['submit', 'blur', 'change'])
const outcomeStatuses = new Set<DevtoolsFormOutcome['status']>(['ok', 'invalid', 'error', 'skipped'])
const activityPhases = new Set<DevtoolsActivity['phase']>(['start', 'ready', 'commit', 'cancel', 'error'])
const activitySources = new Set<NonNullable<DevtoolsActivity['source']>>(['server', 'client', 'static', 'cache'])

/** Límites de lo que el panel acepta de la página: un runtime defectuoso no debe bloquearlo. */
const maxFormPaths = 200
const maxFormText = 500
const maxReads = 30
const maxRoute = 512
/** El mayor instante que admite `Date`, en milisegundos. */
const maxTime = 8.64e15

/** Produce una expresión fija que devuelve datos serializables de la página. */
export function snapshotExpression(): string {
	return "(() => { const bridge = window.__MEEKO_DEVTOOLS__; return bridge && typeof bridge.snapshot === 'function' ? bridge.snapshot() : null; })()"
}

/**
 * Genera una llamada segura a una operación conocida del puente.
 * Los argumentos se codifican como JSON y el resultado siempre es `{ ok, error? }`.
 */
export function commandExpression<K extends DevtoolsCommand>(command: K, args: CommandArguments<K>): string {
	if (!commands.has(command)) throw new TypeError('Unknown Meeko DevTools command')
	const encoded = args.map((argument) => JSON.stringify(argument)).join(', ')
	return `(() => { const bridge = window.__MEEKO_DEVTOOLS__; if (!bridge || typeof bridge.${command} !== 'function') return { ok: false, error: 'Meeko DevTools unavailable' }; if (bridge.protocolVersion !== ${SUPPORTED_PROTOCOL_VERSION}) return { ok: false, error: 'Unsupported Meeko DevTools protocol' }; try { const result = bridge.${command}(${encoded}); if (result && typeof result === 'object' && result.ok === false) return { ok: false, error: String(result.error) }; return { ok: true }; } catch (error) { return { ok: false, error: String(error && error.message || error) }; } })()`
}

/** Acepta sólo el resultado `{ ok, error? }` que produce `commandExpression`. */
export function normalizeCommandResult(value: unknown): DevtoolsCommandResult {
	if (!isRecord(value)) return { ok: false, error: 'Meeko DevTools no respondió' }
	if (value.ok === true) return { ok: true }
	if (value.error === 'Meeko DevTools unavailable') return { ok: false, error: 'Meeko DevTools no está disponible en esta página' }
	return { ok: false, error: typeof value.error === 'string' && value.error ? value.error : 'Operación rechazada' }
}

/** Explica por qué una captura usa un protocolo distinto del admitido; `null` si es compatible o no hay runtime. */
export function protocolMismatch(value: unknown): string | null {
	if (!isRecord(value)) return null
	const version = value.protocolVersion
	if (version === SUPPORTED_PROTOCOL_VERSION) return null
	if (version === undefined) {
		return `La página usa un runtime Meeko sin versión de protocolo (anterior a 1.0). Esta extensión admite el protocolo ${SUPPORTED_PROTOCOL_VERSION}: actualiza @meekojs/meeko o usa la extensión 0.x.`
	}
	const shown = typeof version === 'number' && Number.isFinite(version) ? String(version) : JSON.stringify(version)
	const advice = typeof version === 'number' && version > SUPPORTED_PROTOCOL_VERSION ? 'Actualiza la extensión Meeko DevTools.' : 'Usa una versión de @meekojs/meeko compatible con esta extensión.'
	return `La página usa el protocolo DevTools ${shown} y esta extensión admite el ${SUPPORTED_PROTOCOL_VERSION}. ${advice}`
}

/** Un objeto o una lista: lo que tiene propiedades que leer. */
function isRecord(value: unknown): value is Raw {
	return typeof value === 'object' && value !== null
}

function isDictionary(value: unknown): value is Raw {
	return isRecord(value) && !Array.isArray(value)
}

function isOneOf<T extends string>(allowed: ReadonlySet<T>, value: unknown): value is T {
	return (allowed as ReadonlySet<unknown>).has(value)
}

function isPosition(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/** Los datos ya pasaron por JSON en `inspectedWindow.eval`; `undefined` se representa como `null`. */
function jsonValue(value: unknown): DevtoolsValue {
	return value === undefined ? null : (value as DevtoolsValue)
}

function normalizeRead(read: unknown): DevtoolsReadSite | null {
	if (!isRecord(read)) return null
	const { file, expression, line, column, kind, name } = read
	if (typeof file !== 'string' || typeof expression !== 'string' || !isPosition(line) || !isPosition(column) || !isOneOf(readKinds, kind)) return null
	return { file, line, column, expression, kind, ...(typeof name === 'string' ? { name } : {}) }
}

function normalizeWrite(write: unknown): DevtoolsWriteSite | null {
	if (!isRecord(write)) return null
	const { kind, file, expression, line, column } = write
	if (kind === 'devtools') return { kind }
	if (kind !== 'assignment' || typeof file !== 'string' || typeof expression !== 'string' || !isPosition(line) || !isPosition(column)) return null
	return { kind, file, line, column, expression }
}

function normalizeActivity(activity: unknown): DevtoolsActivity | null {
	if (!isRecord(activity)) return null
	const { operationId, route, phase, durationMs, source } = activity
	if (!isPosition(operationId) || !isOneOf(activityPhases, phase)) return null
	// A resolved URL could carry personal data: only the pattern of the route is accepted.
	if (route !== null && (typeof route !== 'string' || !route.startsWith('/') || route.length > maxRoute || /[?#]/.test(route))) return null
	return {
		operationId,
		route,
		phase,
		...(typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0 ? { durationMs } : {}),
		...(isOneOf(activitySources, source) ? { source } : {}),
	}
}

function stringList(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((item) => typeof item === 'string').slice(0, maxFormPaths) : []
}

function count(value: unknown): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

/** Un mapa de rutas a listas de textos, sin heredar de `Object.prototype` (una ruta puede llamarse `__proto__`). */
function textListMap(value: unknown): Record<string, string[]> {
	const result = Object.create(null) as Record<string, string[]>
	if (!isDictionary(value)) return result
	for (const [path, list] of Object.entries(value).slice(0, maxFormPaths)) result[path] = stringList(list).map((text) => text.slice(0, maxFormText))
	return result
}

function modeMap(value: unknown): Record<string, DevtoolsFormMode> {
	const result = Object.create(null) as Record<string, DevtoolsFormMode>
	if (!isDictionary(value)) return result
	for (const [path, mode] of Object.entries(value).slice(0, maxFormPaths)) if (isOneOf(formModes, mode)) result[path] = mode
	return result
}

function normalizeOutcome(outcome: unknown): DevtoolsFormOutcome | null {
	if (!isRecord(outcome) || !isOneOf(outcomeStatuses, outcome.status)) return null
	const { status, message } = outcome
	return typeof message === 'string' && message ? { status, message: message.slice(0, maxFormText) } : { status }
}

/** Acepta un formulario de `DevtoolsInstance.forms`; descarta lo que no tiene ID. */
function normalizeForm(raw: unknown): DevtoolsForm | null {
	if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) return null
	return {
		id: raw.id,
		label: typeof raw.label === 'string' && raw.label ? raw.label : raw.id,
		values: jsonValue(raw.values),
		messages: textListMap(raw.messages),
		error: typeof raw.error === 'string' ? raw.error.slice(0, maxFormText) : null,
		touched: stringList(raw.touched),
		dirty: stringList(raw.dirty),
		submitCount: count(raw.submitCount),
		validating: raw.validating === true,
		submitting: raw.submitting === true,
		pending: raw.pending === true,
		submitted: raw.submitted === true,
		lastOutcome: normalizeOutcome(raw.lastOutcome),
		validateOn: isOneOf(formModes, raw.validateOn) ? raw.validateOn : 'submit',
		fieldValidateOn: modeMap(raw.fieldValidateOn),
		arrays: textListMap(raw.arrays),
		...(typeof raw.action === 'string' ? { action: raw.action.slice(0, maxFormText) } : {}),
	}
}

function normalizeInstance(item: unknown): DevtoolsInstance | null {
	if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') return null
	// A runtime before 1.15 does not send the forms.
	const forms = Array.isArray(item.forms) ? item.forms.map(normalizeForm).filter((form) => form !== null) : []
	return {
		id: item.id,
		componentId: typeof item.componentId === 'string' ? item.componentId : '',
		name: item.name,
		file: typeof item.file === 'string' ? item.file : '',
		props: jsonValue(item.props),
		signals: isDictionary(item.signals) ? (item.signals as Record<string, DevtoolsValue>) : {},
		parentId: typeof item.parentId === 'string' ? item.parentId : null,
		childIds: Array.isArray(item.childIds) ? item.childIds.filter((id) => typeof id === 'string') : [],
		status: 'hydrated',
		breakpoint: item.breakpoint === true,
		...(forms.length > 0 ? { forms } : {}),
	}
}

function normalizeEvent(item: unknown): DevtoolsEvent | null {
	if (!isRecord(item)) return null
	const { id, at, kind, instanceId, detail, componentName, file } = item
	if (typeof id !== 'number' || !Number.isFinite(id) || typeof at !== 'number' || !Number.isFinite(at) || Math.abs(at) > maxTime) return null
	if (!isOneOf(eventKinds, kind) || typeof instanceId !== 'string') return null
	const activity = normalizeActivity(item.activity)
	const write = normalizeWrite(item.write)
	return {
		id,
		at,
		kind,
		instanceId,
		...(typeof detail === 'string' ? { detail } : {}),
		...(typeof componentName === 'string' ? { componentName } : {}),
		...(typeof file === 'string' ? { file } : {}),
		...(activity ? { activity } : {}),
		...(Object.hasOwn(item, 'value') ? { value: jsonValue(item.value) } : {}),
		...(Array.isArray(item.reads)
			? {
					reads: item.reads
						.map(normalizeRead)
						.filter((read) => read !== null)
						.slice(0, maxReads),
				}
			: {}),
		...(write ? { write } : {}),
	}
}

/** Acepta sólo el contrato serializable esperado por el panel en la versión admitida. */
export function normalizeSnapshot(raw: unknown): DevtoolsSnapshot | null {
	if (!isRecord(raw) || raw.protocolVersion !== SUPPORTED_PROTOCOL_VERSION) return null
	if (!Array.isArray(raw.instances) || !Array.isArray(raw.events)) return null
	return {
		protocolVersion: SUPPORTED_PROTOCOL_VERSION,
		instances: raw.instances.map(normalizeInstance).filter((instance) => instance !== null),
		events: raw.events.map(normalizeEvent).filter((event) => event !== null),
		selectedId: typeof raw.selectedId === 'string' ? raw.selectedId : null,
	}
}

/** Convierte el texto del editor en un valor JSON o explica el error de sintaxis. */
export function parseSignalValue(text: string): { readonly ok: true; readonly value: DevtoolsValue } | { readonly ok: false; readonly error: string } {
	if (!text.trim()) return { ok: false, error: 'Escribe un valor JSON, por ejemplo 0, "texto", true, null, [] o {}.' }
	try {
		return { ok: true, value: JSON.parse(text) as DevtoolsValue }
	} catch (error) {
		return { ok: false, error: `JSON no válido: ${error instanceof Error ? error.message : String(error)}` }
	}
}

/** Agrupa las instancias por nombre y archivo del componente. */
export function groupInstances(instances: readonly DevtoolsInstance[]): InstanceGroup[] {
	const groups = new Map<string, InstanceGroup>()
	for (const instance of instances) {
		const key = instance.componentId || `${instance.name}\u0000${instance.file}`
		let group = groups.get(key)
		if (!group) {
			group = { key, name: instance.name, file: instance.file, instances: [] }
			groups.set(key, group)
		}
		group.instances.push(instance)
	}
	return [...groups.values()].sort((left, right) => left.name.localeCompare(right.name))
}
