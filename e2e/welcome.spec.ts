import { expect, test, type Page, type Route } from '@playwright/test'
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ci, editorFrame, trackExternalRequests } from './helpers'

// A first visit: no `oa-welcome-hidden` (openApp in helpers.ts sets it for every other test).

const FEATURES = [
  'Native .docx editing in the browser',
  'Full backwards compatibility with OC and OACS',
  'Numbering that just works',
  '1-click undo / redo',
  'Form Paragraph inserter',
  'Action Outline and Claim Disposition Validators',
]

const dialog = (page: Page) => page.getByRole('dialog', { name: 'OA Writer' })

/** Wait until the document is open behind the dialog (title bar status: empty, or a new document's first save). */
async function waitReady(page: Page) {
  await expect(page.getByTestId('doc-status')).toHaveText(/^(|Saved in browser.*)$/, { timeout: ci(60_000) })
  await expect(page.getByTestId('welcome-status')).toHaveText('✓ OA Writer is ready')
}

test('shows on a first visit with the six features, and loading turns to ready', async ({ page }) => {
  const external = trackExternalRequests(page)
  await page.goto('./')
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('listitem')).toHaveText(FEATURES)
  await expect(page.getByRole('button', { name: 'Get started' })).toBeFocused()
  await waitReady(page)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  // The editor loaded behind it, and it stays open; the keyboard stays in the dialog.
  await editorFrame(page)
  await expect(dialog(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get started' })).toBeFocused()
  expect(external).toEqual([])
})

test('Get started closes it, and it does not come back after a reload', async ({ page }) => {
  await page.goto('./')
  await waitReady(page)
  await page.getByRole('button', { name: 'Get started' }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('oa-welcome-hidden'))).toBe('1')
  await page.reload()
  await expect(page.getByTestId('doc-status')).toHaveText(/^(|Saved in browser.*)$/, { timeout: ci(60_000) })
  await expect(dialog(page)).toHaveCount(0)
})

test('Escape closes it, and gives the keyboard back to the page', async ({ page }) => {
  await page.goto('./')
  await waitReady(page)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('✕ closes it, and Tab stays inside it', async ({ page }) => {
  await page.goto('./')
  await waitReady(page)
  const close = page.getByRole('button', { name: 'Close', exact: true })
  const start = page.getByRole('button', { name: 'Get started' })
  await expect(start).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(start).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(close).toBeFocused()
  await close.click()
  await expect(dialog(page)).toHaveCount(0)
})

test('a click on the backdrop, or on the document under it, does not close it', async ({ page }) => {
  await page.goto('./')
  await waitReady(page)
  await page.mouse.click(8, 8)
  // Lower left of the editor, outside the dialog: the backdrop takes the click, not the document.
  const box = (await page.locator('iframe[title="Office action editor"]').boundingBox())!
  const x = box.x + 40
  const y = box.y + box.height - 40
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid'), [x, y])).toBe(
    'welcome-backdrop',
  )
  await page.mouse.click(x, y)
  await expect(dialog(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get started' })).toBeFocused()
})

const WASM = '**/wordcraft/wordcraft-web_bg.wasm'

test('the bar grows with the download, then the editor starts', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'slows the download through the Chrome DevTools Protocol')
  // Record every value the bar and its text take.
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = [])
    new MutationObserver(() => {
      const bar = document.querySelector('[role=progressbar]')
      const text = document.querySelector('[data-testid=welcome-status]')?.textContent ?? ''
      const entry = `${bar?.getAttribute('aria-valuenow')}|${text}`
      if (bar && seen[seen.length - 1] !== entry) seen.push(entry)
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  // About 60 MB at 30 MB/s: two seconds of download.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: 30 * 1024 * 1024,
    uploadThroughput: -1,
  })
  await page.goto('./')
  await waitReady(page)
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  const percents = seen
    .map((e) => /^(\d+)\|Loading editor… (\d+)%$/.exec(e))
    .filter((m) => m !== null)
    .map((m) => {
      expect(m[1]).toBe(m[2]) // the bar and the number agree
      return Number(m[2])
    })
  expect(percents.length, seen.join('\n')).toBeGreaterThan(5)
  expect(percents).toEqual([...percents].sort((a, b) => a - b))
  expect(seen).toContain('100|Starting the editor…')
  expect(seen[seen.length - 1]).toBe('100|✓ OA Writer is ready')
})

test('the percentage is real when the server compresses the editor, as GitHub Pages does', async ({ page }) => {
  // Served compressed, the size in the response is the compressed one, while the download counts
  // unpacked bytes: only the size OAWriter passes the editor page (?wasmSize=) gives a true percentage.
  // Without it, the editor counts megabytes instead (oa-host.js: total 0 when the response is encoded).
  // Test browsers don't unpack a response a test supplies, so this one stays unpacked and is marked
  // encoded ('identity'), which is what oa-host.js checks.
  const unpacked = statSync(fileURLToPath(new URL('../public/wordcraft/wordcraft-web_bg.wasm', import.meta.url))).size
  await page.route(WASM, async (route) => {
    const original = await route.fetch()
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/wasm', 'content-encoding': 'identity' },
      body: await original.body(),
    })
  })
  // Every total the editor page reports while it downloads.
  await page.addInitScript(() => {
    const totals: number[] = ((window as unknown as { totals: number[] }).totals = [])
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'oa:progress') totals.push(e.data.total)
    })
  })
  await page.goto('./')
  await waitReady(page)
  const totals = await page.evaluate(() => (window as unknown as { totals: number[] }).totals)
  // At least one report during the download (the last comes when it's complete), all with the real size.
  expect(totals.length).toBeGreaterThanOrEqual(2)
  expect([...new Set(totals)]).toEqual([unpacked])
})

test('cannot be closed while the editor loads', async ({ page }) => {
  // Hold the editor's download until the checks are done.
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route(WASM, async (route: Route) => {
    await held
    await route.continue()
  })
  await page.goto('./')
  await expect(page.getByTestId('welcome-status')).toHaveText('Loading editor…')
  const start = page.getByRole('button', { name: 'Get started' })
  await expect(start).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Playwright won't click an aria-disabled button; a user can.
  await start.click({ force: true })
  await expect(dialog(page)).toBeVisible()
  await expect(page.getByTestId('doc-status')).toHaveText('Loading…')

  release()
  await waitReady(page)
  await expect(start).not.toHaveAttribute('aria-disabled')
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
  await start.click()
  await expect(dialog(page)).toHaveCount(0)
})

test('says so when the editor cannot download, and can then be closed', async ({ page }) => {
  await page.route(WASM, (route) => route.fulfill({ status: 404, body: 'Not found' }))
  await page.goto('./')
  const alert = dialog(page).getByRole('alert')
  await expect(alert).toContainText("OA Writer couldn't finish loading.", { timeout: ci(30_000) })
  await expect(alert).toContainText('wordcraft-web_bg.wasm: HTTP 404')
  await expect(page.getByTestId('doc-status')).toContainText('The editor could not load')
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
})

test('says so when the editor page cannot start', async ({ page }) => {
  await page.route('**/wordcraft/wordcraft-web.js', (route) => route.abort())
  await page.goto('./')
  const alert = dialog(page).getByRole('alert')
  await expect(alert).toContainText("OA Writer couldn't finish loading.", { timeout: ci(30_000) })
  await expect(alert).toContainText('its files are missing')
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).last().click()
  await expect(dialog(page)).toHaveCount(0)
})
