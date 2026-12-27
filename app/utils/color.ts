// Contraste del elemento elegido en Elements, según WCAG 2. Lógica pura: resuelve los colores a sRGB con la función que
// recibe (un canvas en el panel, un doble en las pruebas), compone los fondos transparentes y mide.

import type { ColorData } from './color-page'

export type Rgb = readonly [number, number, number]
export type Rgba = readonly [number, number, number, number]
/** Convierte un color CSS ya calculado a sRGB con alfa (canales 0-255, alfa 0-1), o `null` si no lo entiende. */
export type ColorResolver = (css: string) => Rgba | null

export interface Swatch {
	readonly css: string
	readonly rgb: Rgb
	readonly hex: string
}
export interface ContrastCheck {
	readonly id: 'aa-text' | 'aa-large' | 'aaa-text'
	readonly label: string
	readonly min: number
	readonly pass: boolean
	/** Si es la exigencia que corresponde al tamaño del texto medido. */
	readonly applies: boolean
}
export interface TokenContrast {
	readonly name: string
	readonly label: string
	readonly raw: string
	readonly swatch: Swatch | null
	readonly against: string
	readonly ratio: number | null
	readonly ratioText: string
	readonly min: number
	/** `null` si no se pudo medir. */
	readonly pass: boolean | null
}
export interface ContrastReport {
	readonly element: string
	readonly hasUi: boolean
	readonly dark: boolean
	readonly text: { readonly foreground: Swatch; readonly background: Swatch; readonly ratio: number; readonly ratioText: string; readonly large: boolean; readonly fontSize: number; readonly uncertain: boolean; readonly checks: readonly ContrastCheck[] }
	readonly surface: { readonly kind: 'class' | 'root'; readonly className: string; readonly description: string; readonly distance: number; readonly token: Swatch | null; readonly raw: string } | null
	readonly tone: { readonly className: string; readonly description: string; readonly own: boolean; readonly items: readonly TokenContrast[] } | null
	readonly context: readonly TokenContrast[]
	readonly focus: TokenContrast | null
	readonly outline: TokenContrast | null
}

/** Razón mínima de WCAG 2 de un texto normal, de un texto grande o un componente, y de un texto normal en AAA. */
const minimum = { text: 4.5, large: 3, enhanced: 7 } as const

/** Razón mínima de cada token del contexto sobre la superficie. */
const contextRules = [
	{ name: '--ui-foreground', label: 'Texto', min: minimum.text },
	{ name: '--ui-foreground-muted', label: 'Texto secundario', min: minimum.text },
	{ name: '--ui-border-strong', label: 'Borde de controles', min: minimum.large },
	{ name: '--ui-accent-9', label: 'Acento (relleno)', min: minimum.large },
	{ name: '--ui-accent-11', label: 'Acento (texto)', min: minimum.text },
]

/** Las clases que hacen de un elemento la superficie del contexto (como en `collectColorData`, que no puede leerla). */
const surfaceClassName = /^ui-(?:surface(?:-(?:solid|soft|subtle|neutral|raised))?|(?:paint|context)-(?:solid|soft|subtle))$/
const toneClassName = /^(?:ui-)?tone-[a-z]+$/
/** El fondo del navegador sin ningún color encima. */
const canvasColor: { readonly light: Rgb; readonly dark: Rgb } = { light: [255, 255, 255], dark: [18, 18, 18] }

/** Luminancia relativa de WCAG 2. */
export function luminance(color: Rgb): number {
	const linear = (channel: number): number => {
		const value = channel / 255
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
	}
	return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2])
}

/** Razón de contraste de WCAG 2 entre dos colores opacos, de 1 a 21. */
export function contrastRatio(first: Rgb, second: Rgb): number {
	const a = luminance(first)
	const b = luminance(second)
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Formatea una razón con un decimal, redondeando hacia abajo (4,49 no es 4,5): `7,2:1`. */
export function formatRatio(ratio: number): string {
	return `${(Math.floor(ratio * 10) / 10).toFixed(1).replace('.', ',')}:1`
}

/** La razón mínima que se exige: `4,5:1`, `3:1`. */
export function formatMinimum(ratio: number): string {
	return `${String(ratio).replace('.', ',')}:1`
}

/** Un color RGBA sobre un fondo opaco. */
export function composite([red, green, blue, alpha]: Rgba, bottom: Rgb): Rgb {
	const mix = (top: number, below: number): number => Math.round(top * alpha + below * (1 - alpha))
	return [mix(red, bottom[0]), mix(green, bottom[1]), mix(blue, bottom[2])]
}

/** `#rrggbb` de un color opaco. */
export function hex(color: Rgb): string {
	return `#${color.map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0')).join('')}`
}

/**
 * Sustituye cada `light-dark(claro, oscuro)` por la rama del esquema en uso: un token personalizado conserva la
 * función sin resolver en su valor calculado.
 */
export function pickLightDark(css: string, dark: boolean): string {
	const marker = 'light-dark('
	for (let guard = 0; guard < 16; guard++) {
		const start = css.indexOf(marker)
		if (start < 0) return css
		let depth = 1
		let split = -1
		let end = -1
		for (let index = start + marker.length; index < css.length; index++) {
			const char = css[index]
			if (char === '(') depth++
			else if (char === ')') {
				depth--
				if (depth === 0) {
					end = index
					break
				}
			} else if (char === ',' && depth === 1 && split < 0) split = index
		}
		if (split < 0 || end < 0) return css
		const branch = dark ? css.slice(split + 1, end) : css.slice(start + marker.length, split)
		css = `${css.slice(0, start)}${branch.trim()}${css.slice(end + 1)}`
	}
	return css
}

/** El texto es grande para WCAG si mide al menos 24 px, o 18,66 px en negrita. */
export function isLargeText(fontSize: number, fontWeight: number): boolean {
	return fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700)
}

/** Mide el contraste de un elemento a partir de los datos de la página. */
export function analyzeColors(data: ColorData, resolveColor: ColorResolver): ContrastReport {
	const resolve = (css: string): Rgba | null => {
		const value = pickLightDark(css.trim(), data.dark)
		return value ? resolveColor(value) : null
	}
	const canvas = data.dark ? canvasColor.dark : canvasColor.light
	/** Fondo efectivo de los primeros `count` nodos de la cadena y si hay una imagen sin resolver encima del último fondo opaco. */
	const backgroundOf = (count: number): { readonly backdrop: Rgb; readonly uncertain: boolean } => {
		let backdrop = canvas
		let uncertain = false
		for (const node of data.chain.slice(0, count)) {
			const layer = resolve(node.background)
			if (layer && layer[3] > 0) {
				backdrop = composite(layer, backdrop)
				if (layer[3] >= 1) uncertain = false
			}
			if (node.image) uncertain = true
		}
		return { backdrop, uncertain }
	}
	const swatch = (rgb: Rgb, css: string): Swatch => ({ css, rgb, hex: hex(rgb) })

	const { backdrop: background, uncertain } = backgroundOf(data.chain.length)
	const foreground = composite(resolve(data.color) ?? [0, 0, 0, 1], background)
	const ratio = contrastRatio(foreground, background)
	const large = isLargeText(data.fontSize, data.fontWeight)
	const checks: ContrastCheck[] = [
		{ id: 'aa-text', label: 'AA texto normal', min: minimum.text, pass: ratio >= minimum.text, applies: !large },
		{ id: 'aa-large', label: 'AA texto grande y componentes', min: minimum.large, pass: ratio >= minimum.large, applies: large },
		{ id: 'aaa-text', label: 'AAA texto normal', min: minimum.enhanced, pass: ratio >= minimum.enhanced, applies: false },
	]

	// El contexto se mide contra la superficie: su token si se resuelve, el fondo efectivo de su elemento si no.
	const surfaceNode = data.chain[data.surfaceIndex]
	const surfaceRaw = data.surfaceToken || (data.tokens['--ui-surface'] ?? '')
	const surfaceLayer = surfaceRaw ? resolve(surfaceRaw) : null
	const around = surfaceNode ? backgroundOf(data.surfaceIndex).backdrop : canvas
	const reference = surfaceLayer ? composite(surfaceLayer, around) : surfaceNode ? backgroundOf(data.surfaceIndex + 1).backdrop : background
	const surfaceSwatch = surfaceLayer ? swatch(reference, surfaceRaw) : null

	const measure = (name: string, label: string, min: number, backdrop = reference, against = 'la superficie'): TokenContrast => {
		const raw = data.tokens[name] ?? ''
		const layer = raw ? resolve(raw) : null
		if (!layer) return { name, label, raw, swatch: null, against, ratio: null, ratioText: raw ? 'No se pudo resolver' : 'Sin definir', min, pass: null }
		return measured(name, label, raw, layer, min, backdrop, against)
	}
	const measured = (name: string, label: string, raw: string, layer: Rgba, min: number, backdrop: Rgb, against: string): TokenContrast => {
		const rgb = composite(layer, backdrop)
		const value = contrastRatio(rgb, backdrop)
		return { name, label, raw, swatch: swatch(rgb, raw), against, ratio: value, ratioText: formatRatio(value), min, pass: value >= min }
	}

	let surface: ContrastReport['surface'] = null
	if (surfaceNode) {
		surface = {
			kind: 'class',
			className: surfaceNode.classes.find((name) => surfaceClassName.test(name)) ?? '',
			description: surfaceNode.description,
			distance: data.chain.length - 1 - data.surfaceIndex,
			token: surfaceSwatch,
			raw: surfaceRaw,
		}
	} else if (data.hasUi) surface = { kind: 'root', className: '', description: 'Página (contexto raíz)', distance: data.chain.length - 1, token: surfaceSwatch, raw: surfaceRaw }

	let tone: ContrastReport['tone'] = null
	const toneNode = data.chain[data.toneIndex]
	if (toneNode) {
		const fill = measure('--ui-tone-9', 'tone-9 (relleno)', minimum.large)
		tone = {
			className: toneNode.classes.find((name) => toneClassName.test(name)) ?? '',
			description: toneNode.description,
			own: data.toneIndex === data.chain.length - 1,
			items: [fill, measure('--ui-tone-contrast', 'tone-contrast (texto sobre tone-9)', minimum.text, fill.swatch?.rgb, 'tone-9'), measure('--ui-tone-11', 'tone-11 (texto)', minimum.text)],
		}
	}

	const { outline } = data
	const outlineLayer = outline.style !== 'none' && outline.style !== '' && outline.width > 0 ? resolve(outline.color) : null

	return {
		element: data.element,
		hasUi: data.hasUi,
		dark: data.dark,
		text: { foreground: swatch(foreground, data.color), background: swatch(background, data.chain.at(-1)?.background ?? ''), ratio, ratioText: formatRatio(ratio), large, fontSize: data.fontSize, uncertain, checks },
		surface,
		tone,
		context: data.hasUi ? contextRules.map((rule) => measure(rule.name, rule.label, rule.min)) : [],
		focus: data.hasUi ? measure('--ui-focus', 'Anillo de foco', minimum.large) : null,
		outline: outlineLayer ? measured('outline', 'Contorno actual', outline.color, outlineLayer, minimum.large, reference, 'la superficie') : null,
	}
}
