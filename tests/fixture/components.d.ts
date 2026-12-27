/** The fixture is a Vite app without Meeko Framework, which would write these types. */
declare module '*.meeko' {
	export function renderToString(props?: object): string
	export function hydrate(root: Element, props?: object): () => void
}
