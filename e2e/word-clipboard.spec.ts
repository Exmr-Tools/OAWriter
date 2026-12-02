import { test, expect, type Page } from '@playwright/test'
import { blocks, focusAt, openApp, wc } from './helpers'

// Chromium on macOS rewrites HTML in a sanitized read (drops Word's list markup), so the tests read
// it unsanitized, as written.

// Copying and pasting with Word for Windows (step 4b in our WordCraft copy): the ribbon's Paste reads
// the system clipboard, a copy is Word's own HTML with its list numbers, and Word's list paragraphs
// paste as items of the document's OA list. Chromium only: it's the browser that lets a test read and
// write the real clipboard.

/** Two list items and a plain paragraph as Word for Windows puts them on the clipboard. */
const WORD_HTML =
  `<html><body><!--StartFragment-->` +
  `<p class=MsoListParagraphCxSpFirst style='margin-left:0in;text-indent:0in;line-height:200%;mso-list:l0 level1 lfo1;tab-stops:list .5in'>` +
  `<![if !supportLists]><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]>First from Word.</p>` +
  `<p class=MsoListParagraphCxSpLast style='margin-left:0in;text-indent:0in;line-height:200%;mso-list:l0 level1 lfo1;tab-stops:list .5in'>` +
  `<![if !supportLists]><span style='mso-list:Ignore'>2.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]>Second from Word.</p>` +
  `<p class=MsoNormal>Plain from Word.</p>` +
  `<!--EndFragment--></body></html>`

const WORD_TEXT = '1.\tFirst from Word.\r\n2.\tSecond from Word.\r\nPlain from Word.'

/** Home › Paste (P) or Copy (O) through the ribbon's key tips: Alt, H, then the control's letter. */
async function ribbon(page: Page, letter: string) {
  await page.keyboard.press('Alt')
  await page.waitForTimeout(150)
  await page.keyboard.press('h')
  await page.waitForTimeout(150)
  await page.keyboard.press(letter)
}

test.beforeEach(async ({ browserName, context }) => {
  test.skip(browserName !== 'chromium', 'clipboard access in tests is Chromium only')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

test('the ribbon\'s Paste pastes Word\'s list paragraphs as numbered items of the OA list', async ({ page }) => {
  const frame = await openApp(page, { newDocument: true })
  await page.evaluate(
    ([html, text]) =>
      navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]),
    [WORD_HTML, WORD_TEXT] as const,
  )
  // The new document's caret line is numbered 2 (after 7.03).
  const before = await blocks(frame)
  const caretLine = before.length - 1
  await focusAt(page, frame, caretLine, 0)
  await ribbon(page, 'p')
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('Plain from Word.')
  const after = await blocks(frame)
  const first = after.find((b) => b.text === 'First from Word.')
  const second = after.find((b) => b.text === 'Second from Word.')
  const plain = after.find((b) => b.text === 'Plain from Word.')
  // No typed numbers; real list items in the 7.03 paragraph's list.
  expect(after.some((b) => b.text?.startsWith('1.'))).toBe(false)
  const oa = before.find((b) => b.list)?.list
  expect(first?.list).toEqual({ level: 0, num: oa?.num })
  expect(second?.list).toEqual({ level: 0, num: oa?.num })
  expect(plain?.list).toBeUndefined()
})

test('the ribbon\'s Copy puts Word\'s HTML on the clipboard, numbered as in the document', async ({ page }) => {
  const frame = await openApp(page, { newDocument: true })
  // The 7.03 paragraph, numbered 1, with its paragraph mark.
  const all = await blocks(frame)
  const fp = all.findIndex((b) => b.list)
  await focusAt(page, frame, fp, 0)
  await wc(frame, 'select.range', { anchor: { block: fp, off: 0 }, focus: { block: fp + 1, off: 0 } })
  await page.waitForTimeout(250)
  await ribbon(page, 'o')
  await expect
    .poll(() =>
      page
        .evaluate(async () => {
          const item = (await (navigator.clipboard as unknown as { read(o: object): Promise<ClipboardItems> }).read({ unsanitized: ['text/html'] })).find((i) => i.types.includes('text/html'))
          return item ? await (await item.getType('text/html')).text() : ''
        })
        // Read while the copy is landing: try again.
        .catch(() => ''),
    )
    .toContain('mso-list:l0 level1')
  const html = await page.evaluate(async () => {
    const item = (await (navigator.clipboard as unknown as { read(o: object): Promise<ClipboardItems> }).read({ unsanitized: ['text/html'] })).find((i) => i.types.includes('text/html'))
    return item ? await (await item.getType('text/html')).text() : ''
  })
  // The browser writes it back re-serialized: quoted attributes.
  expect(html).toMatch(/<meta name="?ProgId"? content="?Word\.Document/)
  expect(html).toMatch(/<span style=["']mso-list:Ignore["']>1\./)
  expect(html).toContain('line-height:200%')
  expect(html).not.toContain('font-family')
})

test('Ctrl+Shift+V pastes plain text, even after Ctrl+Shift+C picked up formatting', async ({ page }) => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.press(`${mod}+b`)
  await page.keyboard.type('Bold')
  await wc(frame, 'select.all')
  await page.keyboard.press(`${mod}+Shift+c`)
  await wc(frame, 'caret.docEnd')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+Shift+v`)
  // A browser follows the key with a paste event (Edge does; headless Chromium doesn't): send it,
  // with another program's formatted copy.
  await frame.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', 'From Word')
    data.setData('text/html', '<p>From <i>Word</i></p>')
    const target = document.activeElement ?? document.body
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('From Word')
  const b = (await blocks(frame)).find((x) => x.text === 'From Word') as unknown as { runs?: { props?: { italic?: boolean; bold?: boolean } }[] }
  expect(b.runs?.some((r) => r.props?.italic || r.props?.bold) ?? false).toBe(false)
})

test('Word\'s fill-ins paste as fill-ins that F9 finds, and copy back as Word FILLIN fields', async ({ page }) => {
  const frame = await openApp(page)
  const field =
    `<!--[if supportFields]><span style='mso-element:field-begin'></span><span style='mso-spacerun:yes'> </span>FILLIN ` +
    `&quot;Insert the claim numbers.&quot; \\d &quot;[ 1 ]&quot;<span style='mso-element:field-separator'></span><![endif]-->` +
    `<b>[ 1 ]</b><!--[if supportFields]><span style='mso-element:field-end'></span><![endif]-->`
  const html = `<html><body><!--StartFragment--><p class=MsoNormal>Claim ${field} is rejected.</p><!--EndFragment--></body></html>`
  await page.evaluate(
    ([h]) =>
      navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob(['Claim [ 1 ] is rejected.'], { type: 'text/plain' }),
          'text/html': new Blob([h], { type: 'text/html' }),
        }),
      ]),
    [html] as const,
  )
  await focusAt(page, frame, 0, 0)
  await ribbon(page, 'p')
  await expect.poll(async () => (await blocks(frame))[0]?.text ?? '').toContain('is rejected.')
  await wc(frame, 'caret.docStart')
  const found = await wc<{ prompt: string; default: string }>(frame, 'oa.nextFillin')
  expect(found).toMatchObject({ prompt: 'Insert the claim numbers.', default: '[ 1 ]' })

  // The paragraph back to the clipboard with the ribbon's Copy: a FILLIN field in Word's markup.
  await wc(frame, 'select.all')
  await page.waitForTimeout(250)
  await ribbon(page, 'o')
  await expect
    .poll(() =>
      page
        .evaluate(async () => {
          const item = (await (navigator.clipboard as unknown as { read(o: object): Promise<ClipboardItems> }).read({ unsanitized: ['text/html'] })).find((i) => i.types.includes('text/html'))
          return item ? await (await item.getType('text/html')).text() : ''
        })
        .catch(() => ''),
    )
    .toMatch(/mso-element:field-begin["']><\/span> FILLIN &quot;Insert the claim numbers\.&quot; \\d &quot;\[ 1 \]&quot;/)
})
