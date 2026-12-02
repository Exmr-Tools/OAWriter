// Cmd/Ctrl+Z must not reach the browser's own Undo: in Safari, with nothing of its own to undo, that
// reopens a recently closed tab. The tab itself can't be observed here, so check that the key's
// default action is cancelled while WordCraft's undo still works.
import { test, expect, type Frame, type Page } from '@playwright/test'
import { bodyText, focusAt, openApp } from './helpers'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

/** Record, in `target`, whether each undo/redo key press had its default action cancelled. */
async function watchUndoKeys(target: Page | Frame, capture: boolean) {
  await target.evaluate((capture) => {
    const w = window as unknown as { __undoKeys: boolean[] }
    w.__undoKeys = []
    // In the editor: capture phase, after oa-host.js's listener (WordCraft stops the key from
    // bubbling). In the page: bubble phase, after OAEditor's listener.
    window.addEventListener(
      'keydown',
      (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') w.__undoKeys.push(e.defaultPrevented)
      },
      capture,
    )
  }, capture)
}
const undoKeys = (target: Page | Frame) => target.evaluate(() => (window as unknown as { __undoKeys: boolean[] }).__undoKeys)

test('Cmd/Ctrl+Z in the editor undoes there and never reaches the browser', async ({ page }) => {
  const frame = await openApp(page)
  await watchUndoKeys(frame, true)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('hello', { delay: 20 })
  await expect.poll(() => bodyText(frame)).toBe('hello')
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => bodyText(frame)).toBe('')
  await page.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => bodyText(frame)).toBe('hello')
  // Pressed again and again with nothing left to undo: still cancelled every time.
  for (let i = 0; i < 4; i++) await page.keyboard.press(`${mod}+z`)
  expect(await undoKeys(frame)).toEqual([true, true, true, true, true, true])
})

test("Cmd/Ctrl+Z outside the editor is cancelled, except in text fields", async ({ page }) => {
  await openApp(page)
  await watchUndoKeys(page, false)
  await page.getByRole('button', { name: 'Form paragraphs' }).focus()
  await page.keyboard.press(`${mod}+z`)
  const search = page.getByLabel('Search form paragraphs')
  await search.fill('abc')
  await search.focus()
  await page.keyboard.press(`${mod}+z`)
  // The button's press is cancelled; the search field keeps the browser's undo.
  expect(await undoKeys(page)).toEqual([true, false])
})
