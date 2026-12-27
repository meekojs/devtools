// Runs before the first paint: the theme is the one of Chrome DevTools and follows it. Outside DevTools, the system's.
const panels = globalThis.chrome?.devtools?.panels

function setTheme(name) {
	const dark = name ? name === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
	document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

setTheme(panels?.themeName)
panels?.setThemeChangeHandler?.(setTheme)
