import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

/** Chrome for the tests and the store images: `MEEKO_CHROME`, the one of Windows or the one that Playwright installs. */
export const chromePath = [process.env.MEEKO_CHROME, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', chromium.executablePath()].find((path) => path && existsSync(path))
