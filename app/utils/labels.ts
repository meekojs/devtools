import type { DevtoolsForm, DevtoolsFormMode, DevtoolsFormOutcome, DevtoolsReadKind, DevtoolsReadSite, DevtoolsValue, DevtoolsWriteSite } from '@meekojs/meeko/devtools'

/** Lo que el panel enseña de un valor: la página puede devolver textos enormes. */
const maxValueText = 100_000
/** Por debajo, `at` son milisegundos desde que se abrió la página, no una fecha. */
const firstEpochTime = 1_000_000_000_000

/** Un campo de un formulario en la lista de valores: su sitio en el árbol, su valor y sus marcas. */
export interface FormValueRow {
	readonly path: string
	readonly name: string
	readonly depth: number
	readonly value: string
	readonly marks: readonly FormValueMark[]
}
export type FormValueMark = 'mensaje' | 'tocado' | 'cambiado'

/** El valor como JSON con sangría, acotado. */
export function valueText(value: unknown): string {
	return jsonText(value, 2)
}

/** El valor como JSON en una línea, acotado. */
export function valueLine(value: unknown): string {
	return jsonText(value)
}

function jsonText(value: unknown, indent?: number): string {
	if (value === undefined) return '—'
	try {
		const text = JSON.stringify(value, null, indent) ?? String(value)
		return text.length > maxValueText ? `${text.slice(0, maxValueText)}\n… (valor truncado)` : text
	} catch {
		return '(valor no serializable)'
	}
}

/** La hora local de un evento, o los segundos desde que se abrió la página si el runtime no da la fecha. */
export function eventTime(at: number): { readonly text: string; readonly iso?: string } {
	if (at <= firstEpochTime) return { text: `${(at / 1000).toFixed(2)} s` }
	const date = new Date(at)
	return { text: date.toLocaleTimeString(), iso: date.toISOString() }
}

/** Nombre legible de la construcción que lee una señal. */
export function readKindLabel(read: DevtoolsReadSite): string {
	const labels: Record<DevtoolsReadKind, string> = { text: 'texto', attribute: 'atributo', computed: 'computed', if: 'if', each: 'each:of', prop: 'prop' }
	return read.kind === 'prop' && read.name ? `prop ${read.name}` : labels[read.kind]
}

/** Texto del origen de una escritura conocida. */
export function writeLabel(write: DevtoolsWriteSite): string {
	return write.kind === 'devtools' ? 'Escrita desde DevTools' : `Escrita en ${write.file}:${write.line}:${write.column}`
}

/** Texto de cuándo valida un modo de `validateOn`. */
export function formModeLabel(mode: DevtoolsFormMode): string {
	const labels: Record<DevtoolsFormMode, string> = { submit: 'al enviar', blur: 'al salir del campo', change: 'al cambiar' }
	return labels[mode] ?? mode
}

/** Texto del resultado del último envío de un formulario. */
export function formOutcomeLabel(outcome: DevtoolsFormOutcome | null): string {
	if (!outcome) return 'Sin envíos'
	const labels: Record<DevtoolsFormOutcome['status'], string> = { ok: 'Correcto', invalid: 'Datos no válidos', error: 'Error', skipped: 'Omitido' }
	return `${labels[outcome.status] ?? outcome.status}${outcome.message ? `: ${outcome.message}` : ''}`
}

/** Lo que el formulario está haciendo, en una línea. */
export function formActivityLabel(form: DevtoolsForm): string {
	const active = [form.validating && 'validando', form.submitting && 'enviando', form.pending && 'pendiente', form.submitted && 'enviado'].filter((state) => state !== false)
	return active.length > 0 ? active.join(', ') : 'en reposo'
}

/** Los valores de un formulario en orden de lectura, con cada lista y objeto delante de lo que contiene. */
export function formValueRows(form: DevtoolsForm): FormValueRow[] {
	const touched = new Set(form.touched)
	const dirty = new Set(form.dirty)
	const rows: FormValueRow[] = []

	function add(name: string, value: DevtoolsValue, path: string, depth: number): void {
		const branch = value !== null && typeof value === 'object'
		const marks: FormValueMark[] = []
		if (Object.hasOwn(form.messages, path)) marks.push('mensaje')
		if (touched.has(path)) marks.push('tocado')
		if (dirty.has(path)) marks.push('cambiado')
		rows.push({ path, name, depth, value: !branch ? JSON.stringify(value) : Array.isArray(value) ? `[${value.length}]` : '{…}', marks })
		if (branch) for (const [key, child] of Object.entries(value)) add(key, child, `${path}.${key}`, depth + 1)
	}

	if (form.values !== null && typeof form.values === 'object' && !Array.isArray(form.values)) for (const [key, value] of Object.entries(form.values)) add(key, value, key, 0)
	return rows
}
