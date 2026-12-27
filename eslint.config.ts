import { defineEslint } from '@meekojs/eslint-plugin'
import globals from 'globals'

export default defineEslint(
	{
		unusedImports: true,
		rules: {
			'meeko/order-macros': 'error',
			'meeko/padding-line-between-macros': 'error',
			'meeko/order-sections': 'error',
			'meeko/prefer-static-bindings': 'error',
			'meeko/attributes-order': 'error',
			'meeko/html-self-closing': 'error',
			'meeko/button-has-type': 'error',
			'perfectionist/sort-imports': 'error',
			'perfectionist/sort-named-imports': 'error',
			'@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'separate-type-imports' }],
		},
		ignores: ['**/node_modules/**', '**/.meeko/**', '**/artifacts/**', '.claude/**', '.codex/**', '.serena/**', '**/*.d.meeko.ts'],
	},
	{
		name: 'meeko/defaults',
		linterOptions: {
			// Stale eslint-disable comments fail, so every exception stays justified.
			reportUnusedDisableDirectives: 'error',
		},
		rules: {
			// A leading underscore marks a deliberately ignored binding.
			'unused-imports/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					destructuredArrayIgnorePattern: '^_',
					ignoreRestSiblings: true,
				},
			],
			'prefer-const': ['error', { ignoreReadBeforeAssign: true }],
		},
	},
	{
		name: 'meeko/node',
		files: ['**/*.{cjs,mjs}', 'scripts/**', 'tests/**', '*.config.ts'],
		languageOptions: { globals: { ...globals.node } },
	},
	{
		// Node scripts that also hold callbacks evaluated in a browser page (Playwright `evaluate`).
		name: 'meeko/browser-automation',
		files: ['tests/**', 'scripts/store-assets.mjs'],
		languageOptions: { globals: { ...globals.node, ...globals.browser } },
	},
	{
		// Chrome DevTools extension pages; its tests and scripts run in Node.
		name: 'meeko/devtools-extension',
		files: ['*.js', 'prototype/public/*.js'],
		languageOptions: { globals: { ...globals.browser, ...globals.webextensions } },
	},
)
