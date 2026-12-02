import { test, expect, type Frame } from '@playwright/test'
import { blocks, openApp, wc } from './helpers'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

/** Each paragraph's text (start) and whether it's numbered, in one list. */
async function outline(frame: Frame) {
  return (await blocks(frame)).map((b) => ({ text: (b.text ?? '').slice(0, 40), numbered: !!(b as unknown as { list?: unknown }).list }))
}

const expected = (status: string) => [
  { text: 'DETAILED ACTION', numbered: false },
  { text: 'Notice of Pre-AIA or AIA Status', numbered: false },
  { text: status, numbered: true },
  { text: '', numbered: true },
]

test('a new office action starts with its headings and 7.03, ready to type on line 2', async ({ page }) => {
  const frame = await openApp(page, { newDocument: true })
  // AIA (the title bar's default): 7.03.aia, numbered 1; the caret on the empty line 2.
  await expect.poll(() => outline(frame)).toEqual(expected('The present application, filed on or aft'))
  expect((await blocks(frame))[2].text).toContain('first inventor to file provisions of the AIA')
  const list = (b: unknown) => (b as { list: { num: number } }).list.num
  const all = await blocks(frame)
  expect(list(all[3])).toBe(list(all[2]))
  expect((await wc<{ focus: { path: number[]; off: number } }>(frame, 'document.selection')).focus).toMatchObject({ path: [3], off: 0 })
  await page.keyboard.type('Typed')
  await expect.poll(async () => (await blocks(frame))[3].text).toBe('Typed')
  // Undo takes back only the typing: the starting content isn't in the undo history.
  for (let i = 0; i < 4; i++) await page.keyboard.press(`${mod}+z`)
  await expect.poll(async () => (await outline(frame)).map((b) => b.text)).toEqual(expected('The present application, filed on or aft').map((b) => b.text))
  await page.waitForTimeout(400) // no late undo takes more away
  expect(await outline(frame)).toEqual(expected('The present application, filed on or aft'))

  // Pre-AIA (FTI), then New from template: 7.03.fti.
  await page.getByRole('button', { name: 'Pre-AIA (FTI)' }).click()
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'New from template' }).click()
  await expect.poll(async () => (await blocks(frame))[2]?.text ?? '').toContain('pre-AIA first to invent provisions')
  await expect.poll(() => outline(frame)).toEqual(expected('The present application, filed on or aft'))
})
