import { test, expect, type Frame, type Page } from '@playwright/test'
import { at, blockIndex, blocks, ci, focusAt, openApp, openFixture, storedDocx, trackExternalRequests, wc } from './helpers'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

async function selectFp(page: Page, id: string, display: string) {
  await page.getByLabel('Search form paragraphs').fill(id)
  await page.getByText(`(${display})`, { exact: true }).first().click()
}

async function insertSelected(page: Page) {
  await page.getByRole('button', { name: /^Insert \d/ }).click()
}

/** Wait until `n` inserts have finished (the panel counts them). */
async function insertsDone(page: Page, n: number) {
  await expect(page.getByTestId('fp-panel')).toHaveAttribute('data-inserts', String(n), { timeout: ci(20_000) })
}

/** The selected FILLIN's prompt and placeholder ("[ n ]"), or null. */
async function selectedFillin(frame: Frame): Promise<{ prompt: string; result: string } | null> {
  const fields = await wc<{ instr: string }[]>(frame, 'fields.selected')
  const m = fields?.[0] && /FILLIN\s+"([^"]*)"\s*\\d\s*"([^"]*)"/.exec(fields[0].instr)
  return m ? { prompt: m[1], result: m[2] } : null
}

/** The saved document.xml once it contains `needle`. */
async function savedDocument(page: Page, needle: string): Promise<string> {
  await expect.poll(async () => (await storedDocx(page))['word/document.xml'] ?? '', { timeout: ci(15_000) }).toContain(needle)
  return (await storedDocx(page))['word/document.xml']
}

/**
 * Bookmark names in the office action. While an insert runs, its source fragment is briefly the
 * active document (with the same bookmarks), so this returns [] until only the office action is open.
 */
async function bookmarkNames(frame: Frame): Promise<string[]> {
  const docs = await wc<{ documents: unknown[] }>(frame, 'view.switchWindows')
  if (docs.documents.length !== 1) return []
  const doc = (await frame.evaluate(() =>
    (window as unknown as { wordcraft: { docInspect(): Promise<unknown> } }).wordcraft.docInspect(),
  )) as { blocks: { objects?: { type: string; name?: string }[] }[] }
  return doc.blocks.flatMap((b) => (b.objects ?? []).filter((o) => o.type === 'bookmarkStart').map((o) => o.name!))
}

test('inserting 7.15.aia writes OACS-style fill-ins, bookmark and formatting', async ({ page }) => {
  const external = trackExternalRequests(page)
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await insertSelected(page)
  // 7.15.aia needs 7.03.aia (and 7.06) first: insert it alone here.
  await page.getByRole('button', { name: /only$/ }).click()
  await insertsDone(page, 1)

  // The first fill-in is selected.
  await expect.poll(() => selectedFillin(frame)).toEqual({ prompt: 'Insert the claim numbers which are under rejection.', result: '[ 1 ]' })

  const doc = await savedDocument(page, 'FP_07_15_AIA')
  const fp = doc.slice(doc.indexOf('w:name="FP_07_15_AIA"') - 400)
  expect(fp).toMatch(/<w:spacing [^>]*w:line="480" w:lineRule="auto"\/>/)
  expect(fp).toMatch(/<w:ind [^>]*w:firstLine="720"\/>/)
  const fillins = doc.match(/FILLIN &quot;[^<]*/g) ?? doc.match(/FILLIN "[^<]*/g) ?? []
  expect(fillins).toHaveLength(4)
  expect(fillins[0]).toContain('Insert the claim numbers which are under rejection.')
  expect(fillins[0]).toMatch(/\\d (&quot;|")\[ 1 \](&quot;|")/)
  // Results are bold.
  expect(doc).toMatch(/<w:b\/>(<w:bCs\/>)?<\/w:rPr><w:t[^>]*>\[ 1 \]<\/w:t>/)
  // Only the office action is open (the temporary copy source was closed).
  expect((await wc<{ documents: unknown[] }>(frame, 'view.switchWindows')).documents).toHaveLength(1)
  expect(external).toEqual([])
})

test('typing replaces a fill-in with plain text, and F9 moves to the next one', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await insertSelected(page)
  await page.getByRole('button', { name: /only$/ }).click()
  await insertsDone(page, 1)
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 1 ]')

  await page.keyboard.type('1-3')
  await expect.poll(async () => (await blocks(frame))[0].text).toMatch(/^Claim\(s\) 1-3 is\/are rejected/)
  // The typed text isn't bold (the [ n ] placeholders are).
  const runs = ((await blocks(frame))[0] as unknown as { runs: { start: number; end: number; props?: { bold?: boolean } }[] }).runs
  expect(runs.filter((r) => r.props?.bold && r.start < 15 && r.end > 12)).toEqual([])
  await page.keyboard.press('F9')
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 2 ]')
  expect((await selectedFillin(frame))?.prompt).toContain('(a)(1)')
  await page.keyboard.press('Shift+F9')
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 4 ]') // wraps: [ 1 ] was filled in
})

test('a click on a fill-in selects all of it, and typing replaces it with plain text', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await insertSelected(page)
  await page.getByRole('button', { name: /only$/ }).click()
  await insertsDone(page, 1)
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 1 ]')

  // Where "[ 1 ]" is on screen: WordCraft's text input follows the caret (for IMEs). Read it with
  // the caret at the fill-in's end (F9 from the top leaves it there) and at its start.
  const inputAt = async () => {
    await page.waitForTimeout(250)
    return frame.evaluate(() => {
      const r = document.querySelector('input,textarea')!.getBoundingClientRect()
      return { x: r.x, y: r.y + Math.max(r.height, 8) / 2 }
    })
  }
  await wc(frame, 'caret.set', { pos: at(0, 0) })
  const { anchor } = await wc<{ anchor: { off: number } }>(frame, 'oa.nextFillin', {})
  const end = await inputAt()
  await wc(frame, 'caret.set', { pos: at(0, anchor.off) })
  const start = await inputAt()
  const box = (await page.locator('iframe[title="Office action editor"]').boundingBox())!
  const y = box.y + start.y

  // A click on "Claim(s)" just places the caret.
  await page.mouse.click(box.x + start.x - 30, y)
  await page.waitForTimeout(ci(300))
  expect(await selectedFillin(frame)).toBeNull()
  // A click on the fill-in selects all of it, as F9 does.
  await page.mouse.click(box.x + (start.x + end.x) / 2, y)
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 1 ]')
  await page.keyboard.type('1-3')
  await expect.poll(async () => (await blocks(frame))[0].text).toMatch(/^Claim\(s\) 1-3 is\/are rejected/)
  const runs = ((await blocks(frame))[0] as unknown as { runs: { start: number; end: number; props?: { bold?: boolean } }[] }).runs
  expect(runs.filter((r) => r.props?.bold && r.start < 15 && r.end > 12)).toEqual([])
})

test('F10 selects the next fill-in and asks for it with its prompt', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await insertSelected(page)
  await page.getByRole('button', { name: /only$/ }).click()
  await insertsDone(page, 1)
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 1 ]')
  const first = async () => (await blocks(frame))[0].text ?? ''

  // F10: [ 2 ] is selected and the prompt dialog has the keyboard (the document doesn't change).
  await page.keyboard.press('F10')
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 2 ]')
  await page.keyboard.type('(a)(1)')
  await page.waitForTimeout(ci(300))
  expect(await first()).toContain('[ 2 ]')
  // Enter (OK) types the answer over the fill-in, as plain text.
  await page.keyboard.press('Enter')
  await expect.poll(first).toMatch(/U\.S\.C\. 102 \(a\)\(1\) as being/)
  const at = (await first()).indexOf('(a)(1)')
  const runs = ((await blocks(frame))[0] as unknown as { runs: { start: number; end: number; props?: { bold?: boolean } }[] }).runs
  expect(runs.filter((r) => r.props?.bold && r.start < at + 6 && r.end > at)).toEqual([])

  // Escape leaves the next fill-in selected, and typing then goes to the document.
  await page.keyboard.press('F10')
  await expect.poll(async () => (await selectedFillin(frame))?.result).toBe('[ 3 ]')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(ci(300))
  expect((await selectedFillin(frame))?.result).toBe('[ 3 ]')
  await page.keyboard.type('Smith')
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('Smith')
  expect((await blocks(frame)).map((b) => b.text).join('\n')).not.toContain('[ 3 ]')
})

test('one insert undoes with Undo, and the prerequisite dialog can insert everything', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await insertSelected(page)
  await page.getByRole('button', { name: /Insert all/ }).click()
  await insertsDone(page, 1)
  const names = (await bookmarkNames(frame)).filter((n) => n.startsWith('FP_'))
  expect(names).toEqual(['FP_07_03_AIA', 'FP_07_06', 'FP_07_15_AIA'])

  // One Cmd/Ctrl+Z removes the whole insert (the paste and the first paragraph's formatting).
  await focusAt(page, frame, 0, 0)
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(async () => (await bookmarkNames(frame)).filter((n) => n.startsWith('FP_'))).toEqual([])
  expect((await blocks(frame)).map((b) => b.text).join('')).toBe('')
})

test('inserting the same form paragraph twice gives unique bookmarks', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await selectFp(page, '7.03.aia', '07-03-aia')
  await insertSelected(page)
  await insertsDone(page, 1)
  await insertSelected(page)
  await insertsDone(page, 2)
  expect(await bookmarkNames(frame)).toEqual(expect.arrayContaining(['FP_07_03_AIA', 'FP_07_03_AIA_2']))
})

test('on an empty numbered line (numbered by its style) the form paragraph continues the list', async ({ page }) => {
  const frame = await openApp(page)
  await openFixture(page, frame)
  const i = await blockIndex(frame, 'Fourth numbered paragraph.')
  const len = (await blocks(frame))[i].len!
  const count = (await blocks(frame)).length
  await focusAt(page, frame, i, 0)
  await wc(frame, 'caret.set', { pos: at(i, len) })
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await blocks(frame)).length).toBe(count + 1)
  await selectFp(page, '7.03.aia', '07-03-aia')
  await insertSelected(page)
  await insertsDone(page, 1)
  const after = await blocks(frame)
  expect(after[i + 1].text).toMatch(/^The present application/)
  expect(after[i + 1]).toMatchObject({ style: 'OANumbered' })
})
