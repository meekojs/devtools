import type { ColorResolver, Rgba } from './color'

/**
 * Un canvas de un píxel resuelve `color-mix()`, `oklab()` y demás a sRGB con alfa. Un valor que no entiende deja el
 * estilo anterior: se prueba con dos centinelas para distinguirlo de un color válido igual al centinela.
 */
export function createCanvasResolver(): ColorResolver {
	const canvas = document.createElement('canvas')
	canvas.width = 1
	canvas.height = 1
	const context = canvas.getContext('2d', { willReadFrequently: true })
	return (css) => {
		if (!context) return null
		const paint = (sentinel: string): Rgba => {
			context.clearRect(0, 0, 1, 1)
			context.fillStyle = sentinel
			context.fillStyle = css
			context.fillRect(0, 0, 1, 1)
			const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data
			return [red, green, blue, alpha / 255]
		}
		const first = paint('#010203')
		const second = paint('#fdfcfb')
		if (first.some((channel, index) => channel !== second[index])) return null
		return first
	}
}
