import { test, expect } from '@playwright/test'
import { at, blockIndex, blocks, focusAt, openApp, openFixture, wc } from './helpers'

interface Layout {
  caret: { x: number; y: number; h: number; page: number }
}

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

test('the ruler is shown by default', async ({ page }) => {
  const frame = await openApp(page)
  expect(await wc<{ ruler: boolean }>(frame, 'view.state')).toMatchObject({ ruler: true })
})

test('Enter at the end of a numbered item puts the caret after the new number', async ({ page }) => {
  const frame = await openApp(page)
  await openFixture(page, frame)
  const i = await blockIndex(frame, 'Fourth numbered paragraph.')
  const item = (await blocks(frame))[i]

  // Where the item's text starts (after its "4." label), and the caret's height there.
  await focusAt(page, frame, i, 0)
  const textStart = (await wc<Layout>(frame, 'document.layout')).caret

  await wc(frame, 'caret.set', { pos: at(i, item.len ?? 'Fourth numbered paragraph.'.length) })
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)

  const after = await blocks(frame)
  expect(after[i + 1]).toMatchObject({ text: '', style: 'OANumbered' })
  const caret = (await wc<Layout>(frame, 'document.layout')).caret
  // At the text column (after the new "5."), one line down, and as tall as on a line with text.
  expect(caret.x).toBeCloseTo(textStart.x, 0)
  expect(caret.y).toBeGreaterThan(textStart.y)
  expect(caret.h).toBeCloseTo(textStart.h, 0)

  await page.keyboard.type('Fifth')
  await expect.poll(async () => (await blocks(frame))[i + 1]).toMatchObject({ text: 'Fifth', style: 'OANumbered' })
})

test('copying a numbered paragraph and pasting it pastes once and keeps the numbering', async ({ page }) => {
  const frame = await openApp(page)
  await openFixture(page, frame)
  const i = await blockIndex(frame, 'Fourth numbered paragraph.')
  const plain = await blockIndex(frame, 'Unnumbered plain paragraph between numbered ones.')

  // The whole paragraph, with its paragraph mark (as a triple-click selects it).
  await focusAt(page, frame, i, 0)
  await wc(frame, 'select.range', { anchor: at(i, 0), focus: at(i + 1, 0) })
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+c`)
  await page.waitForTimeout(250)

  // Into a new empty paragraph after the plain one.
  const plainLen = (await blocks(frame))[plain].len!
  await wc(frame, 'caret.set', { pos: at(plain, plainLen) })
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+v`)
  await page.waitForTimeout(800)

  const after = await blocks(frame)
  expect(after[plain + 1]).toMatchObject({ text: 'Fourth numbered paragraph.', style: 'OANumbered' })
  // Once: the next paragraph is the empty one the paste went into, not a second copy.
  expect(after[plain + 2].text).toBe('')
  expect(after.filter((b) => b.text === 'Fourth numbered paragraph.')).toHaveLength(2)
})

// The system clipboard carries formatting both ways (upstream PR #4525 in our WordCraft copy). Chromium
// only: it's the browser that lets a test read and write the real clipboard.
test('copying puts HTML on the clipboard, and pasting another program\'s HTML keeps its formatting', async ({ page, browserName, context }) => {
  test.skip(browserName !== 'chromium', 'clipboard access in tests is Chromium only')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('Plain ')
  await page.keyboard.press(`${mod}+b`)
  await page.keyboard.type('bold')
  await wc(frame, 'select.all')
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+c`)
  await page.waitForTimeout(250)
  const html = await page.evaluate(async () => {
    const item = (await navigator.clipboard.read()).find((i) => i.types.includes('text/html'))
    return item ? await (await item.getType('text/html')).text() : ''
  })
  expect(html).toMatch(/<(b|strong)\b[^>]*>bold<\/(b|strong)>/)

  // Another program's copy: HTML with italic, pasted once with its formatting.
  await page.evaluate(() =>
    navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob(['From Word'], { type: 'text/plain' }),
        'text/html': new Blob(['<p>From <i>Word</i></p>'], { type: 'text/html' }),
      }),
    ]),
  )
  await wc(frame, 'caret.docEnd')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+v`)
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('From Word')
  const all = await blocks(frame)
  expect(all.filter((b) => b.text?.includes('From Word'))).toHaveLength(1)
  const b = all.find((x) => x.text?.includes('From Word')) as unknown as { text: string; runs: { start: number; end: number; props?: { italic?: boolean } }[] }
  const at = b.text.indexOf('Word')
  expect(b.runs.some((r) => r.props?.italic && r.start <= at && r.end > at)).toBe(true)
})
