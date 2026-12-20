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
  await page.getByText(`(${display})`, { exact: true }).first().click()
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

test('before a following paragraph: one new plain body line between, the caret on it, and that paragraph keeps its formatting', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await type(page, 'Plain')
  await enter(page)
  await type(page, 'Next')
  const next = (await blocks(frame))[1].props
  await focusAt(page, frame, 0, 0)
  await insertFp(page, '7.30.05', '07-30-05')
  // Plain, the 8 inserted paragraphs, the new line, Next
  expect((await blocks(frame)).slice(9).map((b) => b.text)).toEqual(['', 'Next'])
  await editorFocused(page)
  await type(page, 'Typed')
  const bs = await blocks(frame)
  const typed = bs.findIndex((b) => b.text === 'Typed')
  expect(typed).toBe(9) // Plain, the 8 inserted paragraphs, then the new line
  expect(bs[typed].list).toBeUndefined()
  expect(bs[typed].props?.indentFirst).toBe(36) // a body paragraph's first-line indent
  expect(bs[typed + 1].text).toBe('Next')
  expect(bs[typed + 1].props).toEqual(next)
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
