import type { DevtoolsCommandResult, DevtoolsHook, DevtoolsInstance, DevtoolsSnapshot, DevtoolsValue } from '@meekojs/meeko/devtools'

// @ts-expect-error The protocol of the current panel is JavaScript with JSDoc, which the tsconfig of Meeko does not read.
import * as untyped from '../../../protocol.js'

type Command = 'select' | 'highlight' | 'setBreakpoint' | 'setSignal'

export interface InstanceGroup {
	readonly name: string
	readonly file: string
	readonly instances: DevtoolsInstance[]
}

interface Protocol {
	snapshotExpression(): string
	commandExpression<K extends Command>(command: K, args: Parameters<NonNullable<DevtoolsHook[K]>>): string
	normalizeCommandResult(value: unknown): DevtoolsCommandResult
	normalizeSnapshot(value: unknown): DevtoolsSnapshot | null
	protocolMismatch(value: unknown): string | null
	parseSignalValue(text: string): { ok: true; value: DevtoolsValue } | { ok: false; error: string }
	groupInstances(instances: readonly DevtoolsInstance[]): InstanceGroup[]
}

export const protocol = untyped as Protocol

/** A value of the inspected application as indented JSON. */
export function valueText(value: DevtoolsValue | undefined): string {
	return JSON.stringify(value, null, 2) ?? '—'
}
