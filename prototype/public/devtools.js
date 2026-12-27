chrome.devtools.panels.create('Meeko UI', 'icons/icon-16.png', 'index.html', () => {
	document.documentElement.dataset.meekoPanelRegistered = 'true'
})
