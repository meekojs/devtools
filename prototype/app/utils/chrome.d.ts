interface ChromeEvaluationError {
	readonly value?: string
	readonly description?: string
}

/** Only what the panel uses. `devtools` is missing when the page is opened outside Chrome DevTools. */
declare const chrome:
	| {
			readonly devtools?: {
				readonly inspectedWindow: {
					eval(expression: string, callback: (result: unknown, exception?: ChromeEvaluationError) => void): void
				}
			}
	  }
	| undefined
