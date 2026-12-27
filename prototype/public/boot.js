// Runs before the first paint. The theme is the one of Chrome DevTools; outside DevTools, the system's.
const theme = globalThis.chrome?.devtools?.panels?.themeName
const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
document.documentElement.dataset.theme = dark ? 'dark' : 'light'

// Chrome opens the file, not the route: with /index.html the router finds no page and reloads forever.
if (location.pathname === '/index.html') history.replaceState(null, '', '/')
