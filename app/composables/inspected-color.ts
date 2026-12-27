import type { ReadonlySignal } from '@meekojs/meeko'

import { onCleanup, onMounted, signal } from '@meekojs/meeko'

import type { ContrastReport } from '../utils/color'

import { createCanvasResolver } from '../utils/canvas-color'
import { coalesce } from '../utils/coalesce'
import { analyzeColors } from '../utils/color'
import { colorExpression, normalizeColorData } from '../utils/color-page'
import { errorText, evaluateInPage } from '../utils/inspected-window'

export interface InspectedColor {
	/** La medición del elemento elegido en Elements; `null` si no hay ninguno o no se pudo medir. */
	readonly report: ReadonlySignal<ContrastReport | null>
	readonly failure: ReadonlySignal<string>
	measure(): Promise<void>
}

/** Mide el elemento elegido en Elements al abrir el panel y cada vez que cambia; no hay sondeo. Se llama durante el setup. */
export function useInspectedColor(): InspectedColor {
	const report = signal<ContrastReport | null>(null)
	const failure = signal('')
	let resolver: ReturnType<typeof createCanvasResolver> | undefined

	const measure = coalesce(async () => {
		try {
			const data = normalizeColorData(await evaluateInPage(colorExpression()))
			resolver ??= createCanvasResolver()
			report.value = data ? analyzeColors(data, resolver) : null
			failure.value = ''
		} catch (error) {
			report.value = null
			failure.value = errorText(error)
		}
	})

	onMounted(() => {
		const visibilityChanged = (): void => {
			if (!document.hidden) void measure()
		}
		if (typeof chrome !== 'undefined') chrome.devtools?.panels.elements.onSelectionChanged.addListener(() => void measure())
		document.addEventListener('visibilitychange', visibilityChanged)
		onCleanup(() => document.removeEventListener('visibilitychange', visibilityChanged))
		void measure()
	})

	return { report, failure, measure }
}
