import { test, expect, type Frame } from '@playwright/test'
import { blocks, focusAt, openApp } from './helpers'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

/** Each paragraph's text and whether it's numbered. */
async function outline(frame: Frame) {
  return (await blocks(frame)).map((b) => ({ text: (b.text ?? '').slice(0, 30), numbered: !!(b as unknown as { list?: unknown }).list }))
}

test('Alt+E and Ctrl+Alt+E insert the e-signature and e-initials with the art unit, unnumbered', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('oa-examiner-name', 'John Q Examiner'))
  const frame = await openApp(page, { newDocument: true })
  await page.getByLabel('Art unit').fill('1234')
  await page.getByLabel('Art unit').press('Enter')
  await expect.poll(async () => (await outline(frame))[3]).toEqual({ text: '', numbered: true })
  // On the new office action's empty, numbered line 2.
  await focusAt(page, frame, 3, 0)
  await page.keyboard.press('Alt+KeyE')
  const head = [
    { text: 'DETAILED ACTION', numbered: false },
    { text: 'Notice of Pre-AIA or AIA Status'.slice(0, 30), numbered: false },
    { text: 'The present application, filed on'.slice(0, 30), numbered: true },
  ]
  const signed = [...head, { text: '/John Q Examiner/', numbered: false }, { text: 'Art Unit 1234', numbered: false }]
  await expect.poll(() => outline(frame)).toEqual(signed)
  // After a line with text (the caret is after the art unit): new lines below it.
  await page.keyboard.press(`${mod}+Alt+KeyE`)
  await expect.poll(() => outline(frame)).toEqual([...signed, { text: '/J.Q.E/', numbered: false }, { text: 'Art Unit 1234', numbered: false }])
  // One undo each.
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => outline(frame)).toEqual(signed)
})
