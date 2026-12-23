// Office action numbering, our WordCraft copy's Patent examiner numbering (../wordcraft
// crates/engine/src/cmd/oa/numbering.rs, lists.rs): typed "N. " numbering, ending a list with Enter, the
// Numbering button continuing the count past headings, Continue Numbering and Set Numbering Value,
// levels, and form paragraphs inserted into a list.
import { test, expect, type Frame, type Page } from '@playwright/test'
import { blocks, ci, focusAt, openApp, openFixture, storedDocx, wc, type Block } from './helpers'
import { isOaLayout, type ListLevel, type NumBlock } from '../src/editor/numbering'

// Each numbering fix-up is several WordCraft commands, and each takes a frame. On CI there's no GPU,
// and Chromium draws in software: give these tests three times the usual time there.
test.slow(!!process.env.CI)

/** Let WordCraft apply the keys just typed (it does on its next frame; numbering is part of the key). */
async function settled(page: Page) {
  await page.waitForTimeout(ci(150))
}
/** Type into the editor and let WordCraft apply it. */
async function type(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 20 })
  await settled(page)
}
async function enter(page: Page) {
  await page.keyboard.press('Enter')
  await settled(page)
}

/**
 * The number each paragraph shows (null for none), from list membership, order, level and each list's
 * start values. A paragraph at one level restarts the levels below it.
 */
function computeNumbers(blocks: NumBlock[], levelsOf: (num: number) => ListLevel[] | undefined): (number | null)[] {
  const counters = new Map<number, number[]>()
  return blocks.map((b) => {
    if (!b.list) return null
    const { num, level } = b.list
    const c = counters.get(num) ?? []
    const value = c[level] === undefined ? (levelsOf(num)?.[level]?.start ?? 1) : c[level] + 1
    c[level] = value
    c.length = level + 1
    counters.set(num, c)
    return value
  })
}

/** The levels of list `num`. */
const levels = (frame: Frame, num: number) => wc<{ levels: ListLevel[] }>(frame, 'list.get', { num }).then((l) => l.levels)

/** Each paragraph's text and the number it shows ("" for none), e.g. ["1 One", "2 Two", " Plain"]. */
async function numbered(frame: Frame): Promise<string[]> {
  const bs = await blocks(frame)
  const lv = new Map<number, ListLevel[]>()
  for (const b of bs) if (b.list && !lv.has(b.list.num)) lv.set(b.list.num, await levels(frame, b.list.num))
  const nums = computeNumbers(bs, (n) => lv.get(n))
  return bs.map((b, i) => `${nums[i] ?? ''} ${b.text ?? ''}`).filter((s) => s.trim() !== '')
}

/** A ribbon button: its command, as the click runs it. */
async function ribbon(page: Page, frame: Frame, command: string, params: Record<string, unknown> = {}) {
  await wc(frame, command, params)
  await settled(page)
}

const caretBlock = async (frame: Frame): Promise<Block> => {
  const sel = await wc<{ focus: { path: number[] } }>(frame, 'document.selection')
  return (await blocks(frame))[sel.focus.path[0]]
}

test('"1. " starts an OA-style list; Enter on an empty item ends it; "3. " continues it', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await expect.poll(() => numbered(frame)).toEqual(['1 One'])
  // The office action layout: number at the margin, text at the 0.5" tab, wrapped lines at the margin.
  const first = await caretBlock(frame)
  expect(isOaLayout(await levels(frame, first.list!.num))).toBe(true)

  await enter(page)
  await type(page, 'Two')
  await enter(page)
  await enter(page) // empty item: ends the list
  await type(page, 'Plain')
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 Two', ' Plain'])

  await enter(page)
  await type(page, '3. Three')
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 Two', ' Plain', '3 Three'])
  expect((await caretBlock(frame)).list!.num).toBe(first.list!.num)

})

test('a typed number that doesn\'t follow on starts there: "1. " again at 1, "7. " at 7', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await enter(page)
  await type(page, 'Gap')
  await enter(page)
  await type(page, '1. Again')
  await enter(page)
  await enter(page)
  await type(page, '7. Seven')
  // WordCraft doesn't report a set start value: numbered() shows the list's own start (1), and the
  // saved document has the override.
  await expect.poll(() => numbered(frame)).toEqual(['1 One', ' Gap', '1 Again', '1 Seven'])
  const bs = await blocks(frame)
  const lists = ['One', 'Again', 'Seven'].map((t) => bs.find((b) => b.text === t)!.list!.num)
  expect(new Set(lists).size).toBe(3)
  // Save now (Ctrl/Cmd+S in the editor stores the document in the browser) rather than wait for autosave.
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+s`)
  await expect
    .poll(async () => (await storedDocx(page))['word/numbering.xml'] ?? '', { timeout: ci(15_000) })
    .toMatch(/<w:startOverride w:val="7"\/>/)
})

test('the Numbering button continues the count past a heading, which stays unnumbered', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await type(page, 'Two')
  await enter(page)
  await enter(page)
  await type(page, 'Claim Rejections')
  await wc(frame, 'para.set', { props: { align: 'center' } })
  await enter(page)
  await wc(frame, 'para.set', { props: { align: 'left' } })
  await type(page, 'Body after the heading')
  await ribbon(page, frame, 'para.numbering', { kind: 'numbered' })
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 Two', ' Claim Rejections', '3 Body after the heading'])
  const b = await caretBlock(frame)
  expect(isOaLayout(await levels(frame, b.list!.num))).toBe(true)
  expect(b.style ?? 'Normal').not.toBe('ListParagraph')

  // Numbering a selection that includes the heading leaves the heading unnumbered.
  const bs = await blocks(frame)
  const h = bs.findIndex((x) => x.text === 'Claim Rejections')
  await wc(frame, 'select.range', { anchor: { story: 'body', path: [h], off: 0 }, focus: { story: 'body', path: [h + 1], off: 3 } })
  await ribbon(page, frame, 'para.numbering', { off: true })
  await ribbon(page, frame, 'para.numbering', { kind: 'numbered' })
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 Two', ' Claim Rejections', '3 Body after the heading'])
})

test('"N." then Tab numbers the line too', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1.')
  await page.keyboard.press('Tab')
  await type(page, 'One')
  await enter(page)
  await enter(page)
  await type(page, 'Plain')
  await enter(page)
  await type(page, '2.')
  await page.keyboard.press('Tab')
  await type(page, 'Two')
  await expect.poll(() => numbered(frame)).toEqual(['1 One', ' Plain', '2 Two'])
  const bs = await blocks(frame)
  expect(bs.find((b) => b.text === 'Two')!.list!.num).toBe(bs.find((b) => b.text === 'One')!.list!.num)
})

test('a typed number after a heading continues the list above it', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await enter(page)
  await type(page, 'Heading')
  await wc(frame, 'para.set', { props: { align: 'center' } })
  await enter(page)
  await wc(frame, 'para.set', { props: { align: 'left' } })
  await type(page, '2. Two')
  await expect.poll(() => numbered(frame)).toEqual(['1 One', ' Heading', '2 Two'])
  const bs = await blocks(frame)
  expect(bs.find((x) => x.text === 'Two')!.list!.num).toBe(bs.find((x) => x.text === 'One')!.list!.num)
})

test('Tab moves an item to a. at the next level, laid out by the list', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await page.keyboard.press('Tab')
  await settled(page)
  await type(page, 'Sub')
  const b = await caretBlock(frame)
  expect(b.list?.level).toBe(1)
  const lv = await levels(frame, b.list!.num)
  expect(lv[1]).toMatchObject({ format: 'lowerLetter', alignedAt: 36, indentAt: 36 })
  // No indent of its own overriding the list's.
  const p = await wc<{ paragraph: { props: Record<string, unknown> } }>(frame, 'document.paragraph', { path: [b.index] })
  expect(p.paragraph.props.indentFirst ?? 0).toBe(0)
  expect(p.paragraph.props.indentLeft ?? 0).toBe(0)
})

async function insertFp(page: Page, id: string, display: string) {
  const inserts = Number(await page.getByTestId('fp-panel').getAttribute('data-inserts'))
  await page.getByLabel('Search form paragraphs').fill(id)
  // Selected already (just inserted): a click in the list would deselect it.
  if (!(await page.getByRole('button', { name: new RegExp(`^Insert (¶ )?${display}( only)?$`) }).isVisible())) await page.getByText(`(${display})`, { exact: true }).first().click()
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await expect(page.getByTestId('fp-panel')).toHaveAttribute('data-inserts', String(inserts + 1), { timeout: ci(20_000) })
}

test('a form paragraph inserted on an empty numbered line continues the list; quotes stay unnumbered', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await insertFp(page, '7.30.01', '07-30-01')
  const bs = await blocks(frame)
  const list = bs[0].list!
  const inserted = bs.slice(1, 5)
  // 7.30.01: paragraph, quote, paragraph, quote.
  expect(inserted.map((b) => (b.list ? `${b.list.num}/${b.list.level}` : '-'))).toEqual([`${list.num}/0`, '-', `${list.num}/0`, '-'])
  const shown = await numbered(frame)
  expect(shown[1]).toMatch(/^2 /)
  expect(shown[3]).toMatch(/^3 /)
  // Numbered body paragraphs are laid out by the list (no 0.5" first-line indent of their own).
  const p = await wc<{ paragraph: { props: Record<string, unknown> } }>(frame, 'document.paragraph', { path: [1] })
  expect(p.paragraph.props.indentFirst ?? 0).toBe(0)
})

test('7.30.05 in a list: its (A)-(C) items stay unnumbered, and one undo (key or ribbon) removes it all', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  const before = await numbered(frame)
  await insertFp(page, '7.30.05', '07-30-05')
  const shown = await numbered(frame)
  expect(shown[1]).toMatch(/^2 The claims/)
  expect(shown[2]).toMatch(/^3 As explained/)
  for (const label of ['(A)', '(B)', '(C)']) expect(shown.find((l) => l.includes(` ${label}`))).toMatch(/^ \(/)
  expect(shown[6]).toMatch(/^4 Use of the word/)

  await focusAt(page, frame, 0, 0)
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => numbered(frame)).toEqual(before)
  await page.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => numbered(frame)).toEqual(shown)

  // The ribbon's Undo and Redo buttons (a click around WordCraft's one-step command) do the same.
  await ribbon(page, frame, 'edit.undo')
  await expect.poll(() => numbered(frame)).toEqual(before)
  await ribbon(page, frame, 'edit.redo')
  await expect.poll(() => numbered(frame)).toEqual(shown)
  // Then the key again: still the whole insert.
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => numbered(frame)).toEqual(before)
})

/** After an insert, wait until the editor has the keyboard (on a slow machine a first key can come too soon). */
async function editorFocused(page: Page) {
  const frame = page.frame({ url: /oa-host\.html/ })!
  await expect.poll(() => frame.evaluate(() => document.hasFocus()), { timeout: ci(10_000) }).toBe(true)
}

test('on an empty numbered line, the insert goes in front of it: that line is left below, numbered next, with the caret on it', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await insertFp(page, '7.30.05', '07-30-05')
  // One, then 7.30.05's body paragraphs as 2-6, then the one empty line, numbered 7.
  const shown = await numbered(frame)
  expect(shown[0]).toBe('1 One')
  expect(shown.at(-2)).toMatch(/^6 \S/)
  expect(shown.at(-1)).toBe('7 ')
  expect((await blocks(frame)).filter((b) => b.text === '')).toHaveLength(1)
  // Nothing to fill in: the caret is on that line, ready to type.
  await editorFocused(page)
  await type(page, 'Typed')
  expect((await numbered(frame)).at(-1)).toBe('7 Typed')
})

test('7.23.aia in a list: its own "1." to "4." items stay unnumbered and the count goes on below', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await insertFp(page, '7.23.aia', '07-23-aia')
  await editorFocused(page)
  // The insert ends on its own unnumbered "4." item; the line below it is numbered 3, caret on it.
  await type(page, 'Typed')
  const shown = await numbered(frame)
  expect(shown[1]).toMatch(/^2 The factual inquiries/)
  expect(shown.slice(2, 6).map((l) => l.slice(0, 4))).toEqual([' 1. ', ' 2. ', ' 3. ', ' 4. '])
  expect(shown.at(-1)).toBe('3 Typed')
  expect(shown).toHaveLength(7)
})

test('below a paragraph with text after it: no empty line between, the caret in front of that text, which keeps its formatting', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, 'Plain')
  await enter(page)
  await type(page, 'Next')
  const next = (await blocks(frame))[1].props
  await focusAt(page, frame, 0, 5) // the end of "Plain"
  await insertFp(page, '7.30.05', '07-30-05')
  // Plain, the 8 inserted paragraphs, Next
  await expect.poll(async () => (await blocks(frame)).slice(9).map((b) => b.text)).toEqual(['Next'])
  // The next insert goes under the first, still in front of Next.
  await insertFp(page, '7.03.aia', '07-03-aia')
  await editorFocused(page)
  await type(page, 'Typed ')
  const bs = await blocks(frame)
  expect(bs.slice(9).map((b) => b.text)).toEqual([expect.stringMatching(/^The present application/), 'Typed Next'])
  expect(bs[10].list).toBeUndefined()
  expect(bs[10].props).toEqual(next)
  expect((await numbered(frame)).some((l) => /^\d/.test(l))).toBe(false)
})

test('after typing in an inserted form paragraph, undo takes back the typing, then the whole insert', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  const before = await numbered(frame)
  await insertFp(page, '7.30.05', '07-30-05')
  const shown = await numbered(frame)
  for (const undo of ['key', 'ribbon']) {
    await focusAt(page, frame, 1, 0)
    await type(page, 'Typed ')
    await expect.poll(async () => (await numbered(frame))[1]).toMatch(/^2 Typed The claims/)
    // The typing goes back one step at a time (the last word, say), then the insert all at once.
    for (let i = 0; i < 8 && (await numbered(frame))[1] !== shown[1]; i++) {
      if (undo === 'key') await page.keyboard.press(`${mod}+z`)
      else await ribbon(page, frame, 'edit.undo')
      await page.waitForTimeout(ci(150))
    }
    expect(await numbered(frame)).toEqual(shown)
    if (undo === 'key') await page.keyboard.press(`${mod}+z`)
    else await ribbon(page, frame, 'edit.undo')
    await expect.poll(() => numbered(frame)).toEqual(before)
    await page.keyboard.press(`${mod}+Shift+z`)
    await expect.poll(() => numbered(frame)).toEqual(shown)
  }
})

test('Insert into a list puts in only that form paragraph, and its body paragraphs continue the count', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await type(page, 'Two')
  await enter(page)
  // 7.15.aia's notes ask for 7.03.aia, 7.07.aia, 7.08.aia and 7.12.aia: none of them goes in.
  await insertFp(page, '7.15.aia', '07-15-aia')
  const shown = await numbered(frame)
  expect(shown).toEqual(['1 One', '2 Two', expect.stringMatching(/^3 Claim\(s\) \[ 1 \] is\/are rejected/), '4 '])
  const fps = (await blocks(frame)).flatMap((b) =>
    ((b as Block & { objects?: { type: string; name?: string }[] }).objects ?? []).filter((o) => o.type === 'bookmarkStart' && o.name?.startsWith('FP_')),
  )
  expect(fps.map((o) => o.name)).toEqual(['FP_07_15_AIA'])
})

test('7.20.aia leaves a numbered line below its quote, 12 pt down; 7.21.aia takes it and leaves the next', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await insertFp(page, '7.20.aia', '07-20-aia')
  expect((await numbered(frame)).at(-1)).toBe('3 ')
  await insertFp(page, '7.21.aia', '07-21-aia')
  const shown = await numbered(frame)
  expect(shown[0]).toBe('1 One')
  expect(shown[1]).toMatch(/^2 The following is a quotation of 35 U\.S\.C\. 103/)
  expect(shown.at(-2)).toMatch(/^3 Claim \[ 1 \] is\/are rejected under 35 U\.S\.C\. 103/)
  expect(shown.at(-1)).toBe('4 ')
  expect(shown).toHaveLength(5) // One, 7.20.aia, its quote, 7.21.aia, the one empty line
  // 7.20.aia's quote: 12 pt after it, so what comes next doesn't sit right against it.
  const quote = (await blocks(frame)).find((b) => b.text?.startsWith('A patent for a claimed invention'))
  expect(quote?.props?.spaceAfter).toBe(12)
})

test('7.21.aia after 7.23.aia continues the count past 7.23.aia’s own unnumbered "1."–"4." items', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await insertFp(page, '7.23.aia', '07-23-aia')
  await insertFp(page, '7.21.aia', '07-21-aia')
  const shown = await numbered(frame)
  expect(shown[1]).toMatch(/^2 The factual inquiries/)
  expect(shown.slice(2, 6).map((l) => l.slice(0, 4))).toEqual([' 1. ', ' 2. ', ' 3. ', ' 4. '])
  expect(shown.at(-2)).toMatch(/^3 Claim \[ 1 \] is\/are rejected under 35 U\.S\.C\. 103/)
  expect(shown.at(-1)).toBe('4 ')
  expect(shown).toHaveLength(8)
})

/** Put the caret in front of a paragraph's first word, as a click or Home does (past its hidden bookmark). */
async function homeOf(page: Page, frame: Frame, start: string) {
  await focusAt(page, frame, (await blocks(frame)).findIndex((b) => b.text?.startsWith(start)), 8)
  await page.keyboard.press('Home')
  await settled(page)
}

test('at the start of 7.21.aia, 7.23.aia goes in above it: it takes the number, 7.21.aia moves down with no empty line between, one undo', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. ')
  await insertFp(page, '7.20.aia', '07-20-aia')
  await insertFp(page, '7.21.aia', '07-21-aia')
  const before = await numbered(frame)
  await homeOf(page, frame, 'Claim [ 1 ]')
  await insertFp(page, '7.23.aia', '07-23-aia')
  const shown = await numbered(frame)
  expect(shown.map((l) => l.slice(0, 14))).toEqual([
    '1 The followin', ' A patent for ', '2 The factual ', ' 1. Determinin', ' 2. Ascertaini', ' 3. Resolving ', ' 4. Considerin',
    '3 Claim [ 1 ] ', '4 ',
  ])
  // 7.21.aia keeps its bookmark to itself: 7.23.aia is in front of it, not in it.
  const starts = (await blocks(frame)).map((b) => ((b as Block & { objects?: { type: string; name?: string }[] }).objects ?? []).filter((o) => o.type === 'bookmarkStart' && o.name?.startsWith('FP_')).map((o) => o.name))
  expect(starts[2]).toEqual(['FP_07_23_AIA'])
  expect(starts[7]).toEqual(['FP_07_21_AIA'])
  await editorFocused(page)
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => numbered(frame)).toEqual(before)
})

test('the caret stays in front of the text pushed down: the next insert goes between, and typing goes there', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. ')
  await insertFp(page, '7.21.aia', '07-21-aia')
  await homeOf(page, frame, 'Claim [ 1 ]')
  await insertFp(page, '7.23.aia', '07-23-aia')
  await insertFp(page, '7.03.aia', '07-03-aia')
  const starts = ['1 The factual', ' 1. Determini', ' 2. Ascertain', ' 3. Resolving', ' 4. Consideri', '2 The present']
  expect((await numbered(frame)).map((l) => l.slice(0, 13))).toEqual([...starts, '3 Claim [ 1 ]', '4 '])
  await editorFocused(page)
  await type(page, 'Typed ')
  expect((await numbered(frame))[6]).toMatch(/^3 Typed Claim \[ 1 \]/)
})

test('at the start of 7.21.aia, a form paragraph with fill-ins: its first is selected, no empty line below it', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. ')
  await insertFp(page, '7.21.aia', '07-21-aia')
  await homeOf(page, frame, 'Claim [ 1 ]')
  await insertFp(page, '7.22.aia', '07-22-aia')
  const shown = await numbered(frame)
  expect(shown).toHaveLength(3)
  expect(shown[0]).toMatch(/^1 Claim/)
  expect(shown[1]).toMatch(/^2 Claim \[ 1 \] is\/are rejected/)
  expect(shown[2]).toBe('3 ')
  const starts = (await blocks(frame)).flatMap((b) => ((b as Block & { objects?: { type: string; name?: string }[] }).objects ?? []).filter((o) => o.type === 'bookmarkStart' && o.name?.startsWith('FP_')).map((o) => o.name))
  expect(starts).toEqual(['FP_07_22_AIA', 'FP_07_21_AIA'])
  await editorFocused(page)
  await type(page, '5')
  expect((await numbered(frame))[0]).toMatch(/^1 Claim(\(s\))? ?5/)
})

test('in the middle of a numbered line, an insert splits it; at its end, it goes below; one undo', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One two')
  await enter(page)
  await type(page, 'Next')
  const before = await numbered(frame)
  await focusAt(page, frame, 0, 4)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect(await numbered(frame)).toEqual(['1 One ', expect.stringMatching(/^2 The present/), '3 two', '4 Next'])
  await editorFocused(page)
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => numbered(frame)).toEqual(before)

  await focusAt(page, frame, 0, 7)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect(await numbered(frame)).toEqual(['1 One two', expect.stringMatching(/^2 The present/), '3 Next'])
  // The caret is in front of the next line's text.
  await editorFocused(page)
  await type(page, 'Typed ')
  expect((await numbered(frame)).at(-1)).toBe('3 Typed Next')
})

/** Select from one body position to another. */
const select = (frame: Frame, from: [number, number], to: [number, number]) =>
  wc(frame, 'select.range', { anchor: { story: 'body', path: [from[0]], off: from[1] }, focus: { story: 'body', path: [to[0]], off: to[1] } })

test('selected text is overwritten by the insert, and what follows it is pushed down; one undo brings it back', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, 'One two three')
  await enter(page)
  await type(page, 'Middle')
  await enter(page)
  await type(page, 'Next')
  const texts = async () => (await blocks(frame)).map((b) => b.text)
  const before = await texts()
  const fp = expect.stringMatching(/^The present application/)
  const cases: [[number, number], [number, number], unknown[]][] = [
    [[0, 4], [0, 8], ['One ', fp, 'three', 'Middle', 'Next']], // part of a line
    [[0, 8], [0, 4], ['One ', fp, 'three', 'Middle', 'Next']], // the same, selected backwards
    [[1, 0], [1, 6], ['One two three', fp, 'Next']], // a whole line: no empty line left
    [[0, 4], [1, 3], ['One ', fp, 'dle', 'Next']], // across lines
    [[2, 0], [2, 4], ['One two three', 'Middle', fp, '']], // the last line: one empty line for the caret
  ]
  for (const [i, [from, to, after]] of cases.entries()) {
    await focusAt(page, frame, 0, 0)
    await select(frame, from, to)
    await settled(page)
    await insertFp(page, '7.03.aia', '07-03-aia')
    expect(await texts(), `case ${i}`).toEqual(after)
    // The caret is at the start of the line below the insert.
    const { focus } = await wc<{ focus: { path: number[]; off: number } }>(frame, 'document.selection')
    const line = (await texts()).findIndex((t) => t?.startsWith('The present')) + 1
    expect(focus.path[0], `case ${i}`).toBe(line)
    if (after[line] !== '') expect(focus.off, `case ${i}`).toBe(0) // an empty line has only hidden bookmark marks
    await editorFocused(page)
    await page.keyboard.press(`${mod}+z`)
    await expect.poll(texts).toEqual(before)
  }
})

test('with a fill-in selected, or in the selected text, the next insert goes right after its whole form paragraph', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. ')
  await insertFp(page, '7.21.aia', '07-21-aia')
  await homeOf(page, frame, 'Claim [ 1 ]')
  // In front of 7.21.aia. Two paragraphs, its fill-ins in the first; leaves [ 1 ] selected.
  await insertFp(page, '7.48.aia', '07-48-aia')
  await insertFp(page, '7.03.aia', '07-03-aia')
  const starts = async () => (await numbered(frame)).map((l) => l.slice(0, 20))
  const [fp48, fp48b, fp03, fp21] = ['Claim [ 1 ] rejecte', 'Failure to present ', 'The present applica', 'Claim [ 1 ] is/are ']
  const list = (...lines: string[]) => lines.map((l, i) => `${i + 1} ${l}`.slice(0, 20))
  // One empty line in all: the one at the bottom.
  expect(await starts()).toEqual(list(fp48, fp48b, fp03, fp21, ''))

  // Text selected with a fill-in in it: kept.
  await select(frame, [0, 3], [0, 20])
  await settled(page)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect(await starts()).toEqual(list(fp48, fp48b, fp03, fp03, fp21, ''))

  // Text selected right after a fill-in, with none in it, is overwritten.
  const claim = (await blocks(frame))[4].text!
  await select(frame, [4, 12], [4, 15])
  await settled(page)
  await insertFp(page, '7.03.aia', '07-03-aia')
  const now = (await blocks(frame)).map((b) => b.text)
  expect(now[4]).toBe('Claim [ 1 ]')
  expect(now[5]).toMatch(/^The present/)
  expect(now[6]).toBe(claim.slice('Claim [ 1 ]'.length + 3))
})

test('with a fill-in selected in the last form paragraph, the insert is at the bottom: an empty line below it', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await insertFp(page, '7.21.aia', '07-21-aia')
  // Take out the empty line below it, then select its first fill-in.
  await wc(frame, 'caret.set', { pos: { story: 'body', path: [1], off: 0 } })
  await page.keyboard.press('Backspace')
  await expect.poll(async () => (await blocks(frame)).length).toBe(1)
  await select(frame, [0, 9], [0, 12])
  await settled(page)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect((await blocks(frame)).map((b) => (b.text ?? '').slice(0, 11))).toEqual(['Claim [ 1 ]', 'The present', ''])
})

test('at the end of a form paragraph’s first paragraph, the insert goes in between its paragraphs', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. ')
  await insertFp(page, '7.48.aia', '07-48-aia')
  await focusAt(page, frame, 0, (await blocks(frame))[0].len!)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect((await numbered(frame)).map((l) => l.slice(0, 9))).toEqual(['1 Claim [', '2 The pre', '3 Failure', '4 '])
})

test('below the last paragraph, a line is added for the caret, numbered next', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect(await numbered(frame)).toEqual(['1 One', expect.stringMatching(/^2 The present/), '3 '])
  await editorFocused(page)
  await type(page, 'Typed')
  expect((await numbered(frame)).at(-1)).toBe('3 Typed')
})

test('at the start of the first numbered line, under plain text, the insert becomes 1 and the line 2', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, 'Plain')
  await enter(page)
  await type(page, '1. One')
  await homeOf(page, frame, 'One')
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect(await numbered(frame)).toEqual([' Plain', expect.stringMatching(/^1 The present/), '2 One'])
})

test('a form paragraph inserted on a plain line is not numbered', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await insertFp(page, '7.03.aia', '07-03-aia')
  expect((await blocks(frame)).filter((b) => b.list)).toEqual([])
})

test('Restart at 1, then Continue Numbering or Set Numbering Value at the next number, makes one list again', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, '1. One')
  await enter(page)
  await type(page, 'Two')
  await enter(page)
  await type(page, 'Three')
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 Two', '3 Three'])
  const listOf = async (text: string) => (await blocks(frame)).find((b) => b.text === text)!.list!.num
  const one = await listOf('One')

  await wc(frame, 'caret.set', { pos: { story: 'body', path: [1], off: 0 } })
  await ribbon(page, frame, 'para.restartNumbering')
  expect(await listOf('Two')).not.toBe(one)
  await ribbon(page, frame, 'oa.continueNumbering')
  expect([await listOf('Two'), await listOf('Three')]).toEqual([one, one])

  await ribbon(page, frame, 'para.restartNumbering')
  await ribbon(page, frame, 'oa.setNumberingValue', { value: 2 }) // what One's list gives next
  expect([await listOf('Two'), await listOf('Three')]).toEqual([one, one])
  // The dialog opens on a numbered paragraph.
  expect(await wc(frame, 'ui.dialog', { name: 'setNumberingValue' })).toEqual({ dialog: 'setNumberingValue' })
  await wc(frame, 'ui.closeDialog')
})

test("a document's own lists are left as they are", async ({ page }) => {
  const frame = await openApp(page)
  await openFixture(page, frame)
  const before = (await blocks(frame)).map((b) => b.list ?? null)
  const i = (await blocks(frame)).findIndex((b) => b.text?.startsWith('Restarted list item'))
  await focusAt(page, frame, i, 2)
  await frame.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup')))
  await page.waitForTimeout(ci(500))
  expect((await blocks(frame)).map((b) => b.list ?? null)).toEqual(before)
})

/** Patent examiner numbering on or off, as Options › Proofing › AutoCorrect Options › AutoFormat As You Type does. */
const setExaminerNumbering = (frame: Frame, on: boolean) =>
  wc(frame, 'tools.autocorrect', on ? { examinerNumbering: true } : { examinerNumbering: false, numbering: true })

test('Patent examiner numbering is a WordCraft option, on at first; off leaves numbering to WordCraft', async ({ page }) => {
  const frame = await openApp(page)
  const options = () => wc<{ numbering: boolean; examinerNumbering: boolean }>(frame, 'tools.autocorrect', {})
  // On, and WordCraft's "Automatic numbered lists" off: the two are exclusive.
  expect(await options()).toMatchObject({ examinerNumbering: true, numbering: false })
  await setExaminerNumbering(frame, false)
  expect(await options()).toMatchObject({ examinerNumbering: false, numbering: true })

  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('1. One', { delay: 20 })
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter') // WordCraft: another empty item, not the end of the list
  await expect.poll(() => numbered(frame)).toEqual(['1 One', '2 ', '3 '])
  const one = (await blocks(frame)).find((b) => b.text === 'One')!
  expect(isOaLayout(await levels(frame, one.list!.num))).toBe(false) // Word's hanging layout

  await setExaminerNumbering(frame, true)
  expect(await options()).toMatchObject({ examinerNumbering: true, numbering: false })
})

test('with Patent examiner numbering off, a form paragraph inserted after a numbered line is not joined to the list', async ({ page }) => {
  const frame = await openApp(page)
  await setExaminerNumbering(frame, false)
  await focusAt(page, frame, 0, 0)
  await wc(frame, 'text.insert', { text: 'One' })
  await wc(frame, 'para.numbering', { kind: 'numbered' })
  await wc(frame, 'caret.set', { pos: { story: 'body', path: [0], off: 3 } })
  await insertFp(page, '7.30.01', '07-30-01')
  const bs = await blocks(frame)
  expect(bs[0].list).toBeTruthy()
  // 7.30.01's four paragraphs go below, unnumbered: no fix-up joined them to the list.
  expect(bs.slice(1, 5).map((b) => (b.list ? 'numbered' : '-'))).toEqual(['-', '-', '-', '-'])
})

for (const [where, command, params] of [
  ['a table', 'insert.table', { rows: 1, cols: 2 }],
  ['the header', 'insert.editHeader', {}],
] as const) {
  test(`with the caret in ${where}, an insert is refused with a message and changes nothing`, async ({ page }) => {
    const frame = await openApp(page)
    await focusAt(page, frame, 0, 0)
    await type(page, 'Text')
    await page.getByLabel('Search form paragraphs').fill('7.03.aia')
    await page.getByText('(07-03-aia)', { exact: true }).click()
    await wc(frame, command, params)
    await settled(page)
    const { focus } = await wc<{ focus: { story: unknown; path: number[] } }>(frame, 'document.selection')
    expect(focus.story === 'body' && focus.path.length === 1).toBe(false)
    const before = await blocks(frame)
    await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
    await expect(page.getByTestId('doc-status')).toContainText('not a header, footer or table')
    expect(await blocks(frame)).toEqual(before)
  })
}
