/** Ejecuta una expresión pequeña en el marco principal de la página inspeccionada y devuelve su valor, que no es fiable. */
export function evaluateInPage(expression: string): Promise<unknown> {
	return new Promise((resolve, reject) => {
		// Without Chrome DevTools: the page opened in a normal tab.
		const inspected = typeof chrome === 'undefined' ? undefined : chrome.devtools?.inspectedWindow
		if (!inspected) {
			reject(new Error('Abre este panel desde Chrome DevTools.'))
			return
		}
		inspected.eval(expression, (result, exception) => {
			if (exception) reject(new Error(exception.value ?? exception.description ?? 'La página no respondió.'))
			else resolve(result)
		})
	})
}

export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}
