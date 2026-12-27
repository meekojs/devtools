interface ChromeDevtoolsPanel {
	readonly onShown: { addListener(listener: (window: Window) => void): void }
	readonly onHidden: { addListener(listener: () => void): void }
}

interface ChromeDevtoolsSidebarPane {
	setPage(path: string): void
}

/** Lo que usa la extensión de la API de Chrome. `devtools` falta si la página se abre fuera de Chrome DevTools. */
interface ChromeDevtools {
	readonly panels: {
		readonly elements: {
			createSidebarPane(title: string, callback?: (sidebar: ChromeDevtoolsSidebarPane) => void): void
			/** Se dispara al cambiar el nodo seleccionado en el panel Elements. */
			readonly onSelectionChanged: { addListener(listener: () => void): void }
		}
		/** "dark" con el tema oscuro de Chrome DevTools; "default", si no. */
		readonly themeName?: string
		setThemeChangeHandler?(listener: (themeName: string) => void): void
		create(title: string, iconPath: string, pagePath: string, callback?: (panel: ChromeDevtoolsPanel) => void): void
	}
	readonly inspectedWindow: {
		eval(expression: string, callback: (result: unknown, exception?: { readonly isError?: boolean; readonly value?: string; readonly description?: string }) => void): void
	}
}

declare const chrome: { readonly devtools?: ChromeDevtools } | undefined
