/// <reference types="vite/client" />

import { hydrate, renderToString } from './Counter.meeko'

const root = document.querySelector('#app')
if (!root) throw new Error('Missing #app root')

root.innerHTML = renderToString({ initial: 2 })
hydrate(root, { initial: 2 })

if (import.meta.env.DEV) {
	void import('@meekojs/meeko/devtools-ui').then(({ mountDevtoolsPanel }) => {
		mountDevtoolsPanel()
	})
}
