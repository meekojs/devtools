// Lo que la extensión lee de la página para medir el color del elemento elegido en Elements: sólo estilos calculados
// y propiedades personalizadas del elemento y de sus ascendientes. No modifica el DOM ni observa nada.

export interface ColorChainNode {
	readonly description: string
	readonly classes: readonly string[]
	readonly background: string
	readonly image: boolean
}

/** Lo que `collectColorData` devuelve de la página; la extensión lo trata como no fiable. */
export interface ColorData {
	readonly dark: boolean
	readonly element: string
	readonly hasUi: boolean
	readonly fontSize: number
	readonly fontWeight: number
	readonly color: string
	readonly outline: { readonly style: string; readonly width: number; readonly color: string }
	/** Del ascendiente más lejano al propio elemento. */
	readonly chain: readonly ColorChainNode[]
	readonly surfaceIndex: number
	readonly toneIndex: number
	readonly tokens: Readonly<Record<string, string>>
	readonly surfaceToken: string
}

/** Propiedades personalizadas que lee la página: el contexto de @meekojs/ui y el tono del elemento. */
export const COLOR_TOKENS = ['--ui-surface', '--ui-foreground', '--ui-foreground-muted', '--ui-border-strong', '--ui-accent-9', '--ui-accent-11', '--ui-focus', '--ui-tone-9', '--ui-tone-11', '--ui-tone-contrast'] as const

const maxText = 500
const maxDescription = 100
const maxChain = 64
const maxClasses = 64

/**
 * Recoge, para `$0`, los datos de color de la página. Se serializa con `toString()` ya compilada: no puede usar nada de
 * fuera, ni una constante de este módulo.
 */
export function collectColorData(selected: Node | null, tokenNames: readonly string[], limit: number): ColorData | null {
	// A surface declares the context for what is inside it; a component that is a tone and a surface (Card, Alert…)
	// paints its root (ui-paint-*) and declares the context on its children (ui-context-*).
	const surfaceClass = /^ui-(?:surface(?:-(?:solid|soft|subtle|neutral|raised))?|(?:paint|context)-(?:solid|soft|subtle))$/
	const paintClass = /^ui-paint-/
	// @meekojs/ui 3 calls them ui-tone-*; up to 2, tone-*.
	const toneClass = /^(?:ui-)?tone-[a-z]+$/
	let current = selected
	while (current && current.nodeType !== 1) current = current.parentElement ?? current.parentNode
	if (!current) return null
	const element = current as Element
	const classesOf = (node: Element): string[] => Array.from(node.classList ?? [], String)
	const describe = (node: Element): string => {
		const text = `${String(node.localName ?? node.nodeName).toLowerCase()}${node.id ? `#${node.id}` : ''}${classesOf(node)
			.slice(0, 4)
			.map((name) => `.${name}`)
			.join('')}`
		return text.length > 80 ? `${text.slice(0, 79)}…` : text
	}
	const parentOf = (node: Element): Element | null => node.parentElement ?? (node.getRootNode && (node.getRootNode() as ShadowRoot).host) ?? null
	const nodes: Element[] = []
	for (let node: Element | null = element; node && nodes.length < limit; node = parentOf(node)) nodes.unshift(node)
	const chain = nodes.map((node) => {
		const { backgroundColor, backgroundImage } = getComputedStyle(node)
		return { description: describe(node), classes: classesOf(node), background: backgroundColor, image: Boolean(backgroundImage) && backgroundImage !== 'none' }
	})
	const surfaceIndex = chain.map((entry) => entry.classes.some((name) => surfaceClass.test(name))).lastIndexOf(true)
	const toneIndex = chain.map((entry) => entry.classes.some((name) => toneClass.test(name))).lastIndexOf(true)
	const style = getComputedStyle(element)
	const tokens: Record<string, string> = {}
	for (const name of tokenNames) tokens[name] = style.getPropertyValue(name).trim()
	const scheme = String(style.colorScheme ?? '')
	const dark = scheme.includes('dark') && (!scheme.includes('light') || (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches))
	const surfaceNode = nodes[surfaceIndex]
	let surfaceToken = ''
	if (surfaceNode) {
		const surfaceStyle = getComputedStyle(surfaceNode)
		// A painted root does not declare --ui-surface (its own is the one around it): its surface is what it paints.
		surfaceToken = classesOf(surfaceNode).some((name) => paintClass.test(name)) ? surfaceStyle.backgroundColor : surfaceStyle.getPropertyValue('--ui-surface').trim()
	}
	return {
		dark,
		element: describe(element),
		hasUi: Boolean(tokens['--ui-surface']),
		fontSize: Number.parseFloat(style.fontSize) || 16,
		fontWeight: Number.parseInt(style.fontWeight, 10) || 400,
		color: style.color,
		outline: { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) || 0, color: style.outlineColor },
		chain,
		surfaceIndex,
		toneIndex,
		tokens,
		surfaceToken,
	}
}

/** Expresión para `inspectedWindow.eval`: mide el elemento seleccionado en Elements (`$0`). */
export function colorExpression(): string {
	return `(${collectColorData.toString()})(typeof $0 === 'undefined' ? null : $0, ${JSON.stringify(COLOR_TOKENS)}, ${maxChain})`
}

type Raw = Readonly<Record<string, unknown>>

function isRecord(value: unknown): value is Raw {
	return typeof value === 'object' && value !== null
}

function text(value: unknown, limit = maxText): string {
	return typeof value === 'string' ? value.slice(0, limit) : ''
}

function finite(value: unknown, fallback = 0): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** Acepta sólo la forma de `ColorData`; `null` si la página no devolvió un elemento. */
export function normalizeColorData(raw: unknown): ColorData | null {
	if (!isRecord(raw) || !Array.isArray(raw.chain) || raw.chain.length === 0) return null
	const nodes: unknown[] = raw.chain.slice(0, maxChain)
	if (!nodes.every(isRecord)) return null
	const chain = nodes.map((node) => ({
		description: text(node.description, maxDescription),
		classes: Array.isArray(node.classes)
			? node.classes
					.filter((name) => typeof name === 'string')
					.slice(0, maxClasses)
					.map((name) => name.slice(0, maxDescription))
			: [],
		background: text(node.background),
		image: node.image === true,
	}))
	const tokens = Object.create(null) as Record<string, string>
	const rawTokens = isRecord(raw.tokens) ? raw.tokens : {}
	for (const name of COLOR_TOKENS) tokens[name] = text(rawTokens[name])
	const outline = isRecord(raw.outline) ? raw.outline : {}
	const position = (index: unknown): number => (typeof index === 'number' && Number.isInteger(index) && index >= -1 && index < chain.length ? index : -1)
	return {
		dark: raw.dark === true,
		element: text(raw.element, maxDescription),
		hasUi: raw.hasUi === true,
		fontSize: finite(raw.fontSize, 16),
		fontWeight: finite(raw.fontWeight, 400),
		color: text(raw.color),
		outline: { style: text(outline.style, 20), width: finite(outline.width), color: text(outline.color) },
		chain,
		surfaceIndex: position(raw.surfaceIndex),
		toneIndex: position(raw.toneIndex),
		tokens,
		surfaceToken: text(raw.surfaceToken),
	}
}
