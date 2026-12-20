import { test, expect, type Page } from '@playwright/test'
import { at, blockIndex, blocks, ci, focusAt, openApp, typeText, wc } from './helpers'

/**
 * A key that changes nothing, so the editor host tells the app the user did something
 * (public/wordcraft/oa-host.js). Not a synthetic pointerup on the canvas: in WebKit that is a click
 * at its corner, which moves the caret.
 */
async function activity(page: Page) {
  await page.keyboard.press('Shift')
}

/** The Outline's rows: [title, current]. */
async function rows(page: Page) {
  const out: [string, boolean][] = []
  for (const row of await page.getByTestId('outline-row').all()) {
    out.push([(await row.textContent()) ?? '', (await row.getAttribute('aria-current')) === 'location'])
  }
  return out
}

test('the Outline lists the sections with their headings, follows the caret, and goes to a section', async ({ page }) => {
  const frame = await openApp(page, { newDocument: true })

  // Form paragraphs is the side panel's first tab; Outline is behind it.
  await expect(page.getByTestId('fp-panel')).toBeVisible()
  await expect(page.getByTestId('outline-panel')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Outline' }).click()
  await expect(page.getByTestId('fp-panel')).toBeHidden()

  // A new office action: two headings, and the caret on the empty line 2 under the second.
  await expect.poll(() => rows(page), { timeout: ci(10_000) }).toEqual([
    ['DETAILED ACTION', false],
    ['Notice of Pre-AIA or AIA Status', true],
  ])

  // Type a paragraph, end the list, a known section heading on a plain line, then "3. " under it.
  await page.keyboard.type('Second.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('103 rejections')
  await page.keyboard.press('Enter')
  await page.keyboard.type('3. Claims 1-5 are rejected.')
  await expect.poll(async () => (await blocks(frame)).at(-1)?.text).toBe('Claims 1-5 are rejected.')
  await expect.poll(() => rows(page), { timeout: ci(10_000) }).toEqual([
    ['DETAILED ACTION', false],
    ['Notice of Pre-AIA or AIA Status', false],
    ['103 rejections', true],
  ])

  // The caret moves up into "Second." and the user presses a key: the highlight follows it.
  await wc(frame, 'caret.set', { pos: at(await blockIndex(frame, 'Second.'), 0) })
  await activity(page)
  await expect.poll(async () => (await rows(page)).map((r) => r[1]), { timeout: ci(10_000) }).toEqual([false, true, false])

  // Click a section: the caret goes to its heading.
  await page.getByTestId('outline-row').first().click()
  await expect
    .poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path)
    .toEqual([0])
  await expect.poll(async () => (await rows(page)).map((r) => r[1])).toEqual([true, false, false])

  // The title bar's buttons switch tabs; the one showing closes the panel. The choice is kept.
  await page.getByRole('button', { name: 'Outline', exact: true }).click()
  await expect(page.getByTestId('side-panel')).toBeHidden()
  await page.getByRole('button', { name: 'Form paragraphs', exact: true }).click()
  await expect(page.getByTestId('fp-panel')).toBeVisible()
  await page.getByRole('tab', { name: 'Outline' }).click()
  await page.reload()
  await expect(page.getByTestId('outline-panel')).toBeVisible({ timeout: ci(60_000) })
  await page.getByRole('button', { name: 'Close side panel' }).click()
  await expect(page.getByTestId('side-panel')).toBeHidden()
})

/** The rejection rows and their notices, in order: ["row", text] / [the notice's kind, text]. Read in one go. */
function rejectionLines(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="outline-rejection"], [data-testid="outline-warning"]')].map((el): [string, string] =>
      el.getAttribute('data-testid') === 'outline-rejection'
        ? ['row', (el.textContent ?? '').trim()]
        : [el.getAttribute('data-kind') ?? '?', el.querySelector('[data-notice-text]')?.textContent ?? ''],
    ),
  )
}

test('while a rejection is written, the Outline lists its claims and flags one discussed but not in the statement', async ({ page }) => {
  test.slow() // it types a whole rejection
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  // A section heading, then 7.21.aia on its own: "Claim [ 1 ] is/are rejected under 35 U.S.C. 103 …".
  await page.keyboard.type('103 rejections')
  await page.keyboard.press('Enter')
  await page.getByLabel('Search form paragraphs').fill('7.21.aia')
  await page.getByText('(07-21-aia)', { exact: true }).first().click()
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await expect(page.getByTestId('fp-panel')).toHaveAttribute('data-inserts', '1', { timeout: ci(20_000) })
  const statement = await blockIndex(frame, 'Claim [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ].')

  await page.getByRole('tab', { name: 'Outline' }).click()
  await expect.poll(() => rejectionLines(page), { timeout: ci(10_000) }).toEqual([['row', 'Claims not filled in yet · § 103']])

  // Its row goes to the statement; F9 selects the first fill-in, and typing fills it in.
  await page.getByTestId('outline-rejection').click()
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([statement])
  await page.keyboard.press('F9')
  await page.keyboard.type('1-3')
  await page.keyboard.press('F9')
  await page.keyboard.type('Smith')
  await expect.poll(async () => (await blocks(frame))[statement].text).toBe('Claim 1-3 is/are rejected under 35 U.S.C. 103 as being unpatentable over Smith.')
  await expect.poll(() => rejectionLines(page), { timeout: ci(10_000) }).toEqual([['row', 'Claims 1–3 · § 103 over Smith']])

  // Discussion of claim 4: nothing is flagged while it's being typed …
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Regarding claim 4, Smith teaches a lever.')
  await page.waitForTimeout(ci(600))
  expect(await rejectionLines(page)).toEqual([['row', 'Claims 1–3 · § 103 over Smith']])
  // … and once the caret leaves the paragraph, claim 4 is listed and flagged.
  await page.keyboard.press('Enter')
  await expect.poll(() => rejectionLines(page), { timeout: ci(10_000) }).toEqual([
    ['row', 'Claims 1–4 · § 103 over Smith'],
    ['mistake', 'Claim 4 is discussed but not listed in the statement'],
  ])

  // The warning goes to the statement and stays there while the caret is in it …
  await page.getByTestId('outline-warning').click()
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([statement])
  await activity(page)
  await page.waitForTimeout(ci(600))
  expect(await rejectionLines(page)).toEqual([
    ['row', 'Claims 1–4 · § 103 over Smith'],
    ['mistake', 'Claim 4 is discussed but not listed in the statement'],
  ])
  // … until the statement lists claim 4.
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await typeText(page, frame, 'Claims 1-4 are rejected under 35 U.S.C. 103 as being unpatentable over Smith.')
  await expect.poll(async () => (await blocks(frame))[statement].text).toBe('Claims 1-4 are rejected under 35 U.S.C. 103 as being unpatentable over Smith.')
  await expect.poll(() => rejectionLines(page), { timeout: ci(10_000) }).toEqual([['row', 'Claims 1–4 · § 103 over Smith']])
})

// Chromium only: it's the browser that lets a test write the real clipboard.
test('claims pasted under a statement are listed as not written up until each is', async ({ page, browserName, context }) => {
  test.skip(browserName !== 'chromium', 'clipboard access in tests is Chromium only')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('103 rejections')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claims  is/are rejected under 35 U.S.C. 103 as being unpatentable over Greg.')
  await page.keyboard.press('Enter')
  // The claim set, pasted as plain text.
  await page.evaluate(() =>
    navigator.clipboard.writeText(
      '12. The widget of claim 11, further comprising a sheet with eye holes cut out.\n13. The widget of claim 12, wherein the sheet has the bottom edge cut as a zig zag pattern.',
    ),
  )
  await page.waitForTimeout(250)
  await page.keyboard.press(`${mod}+v`)
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('13. The widget of claim 12')
  const pending = page.getByTestId('outline-pending').locator('[data-notice-text]')

  await page.getByRole('tab', { name: 'Outline' }).click()
  await activity(page)
  await expect.poll(() => rejectionLines(page), { timeout: ci(10_000) }).toEqual([['row', 'Claims not filled in yet · § 103 over Greg']])
  // The caret is still in claim 13, which isn't read until it leaves.
  await expect(pending).toHaveText('Not written up yet: 12')
  await page.keyboard.press('Enter')
  await expect(pending).toHaveText('Not written up yet: 12–13', { timeout: ci(10_000) })

  // The line goes to claim 12; a paragraph of discussion under it writes it up once the caret moves on.
  await pending.click()
  const twelve = await blockIndex(frame, '12. The widget of claim 11, further comprising a sheet with eye holes cut out.')
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([twelve])
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Greg shows a sheet 14 with eye holes 16.')
  await page.waitForTimeout(ci(600))
  await expect(pending).toHaveText('Not written up yet: 12–13')
  await page.keyboard.press('Enter')
  await expect(pending).toHaveText('Not written up yet: 13', { timeout: ci(10_000) })
})

test('the Outline lists objected and allowable claims under their headings as they are typed', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('Claim Objections')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claims 2, 4- are objected to because of the following informalities:')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Allowable Subject Matter')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claim 5 is objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.')
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('would be allowable if rewritten.')
  // From the keyboard: in WebKit, after typing in the editor, a click on the tab is lost (Playwright
  // says the page's <html> takes it, though elementFromPoint finds the tab).
  await page.getByRole('tab', { name: 'Outline' }).focus()
  await page.keyboard.press('Enter')
  const lines = page.getByTestId('outline-disposition')
  // The caret's paragraph is read as typed: a half-typed range counts as far as it goes.
  await expect(lines).toHaveText(['Claims 2, 4 · objected to', 'Claim 5 · allowable if rewritten'], { timeout: ci(10_000) })
  await expect(lines.last()).toHaveAttribute('aria-current', 'location')

  // Finish the range; the row goes to its paragraph.
  const objection = await blockIndex(frame, 'Claims 2, 4- are objected to because of the following informalities:')
  await focusAt(page, frame, objection, 'Claims 2, 4-'.length)
  await page.keyboard.type('6')
  await expect(lines.first()).toHaveText('Claims 2, 4–6 · objected to', { timeout: ci(10_000) })
  await lines.last().focus() // as the tab: a click is lost in WebKit here
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([objection + 2])
})

test('claims allowed but also rejected get a warning once the caret leaves, until the text agrees', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('102 rejections')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claims 1-2 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Allowable Subject Matter')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claims 1-3 are allowed.')
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('Claims 1-3 are allowed.')
  const allowed = await blockIndex(frame, 'Claims 1-3 are allowed.')

  // From the keyboard, as in the test above (a click on the tab is lost in WebKit after typing).
  await page.getByRole('tab', { name: 'Outline' }).focus()
  await page.keyboard.press('Enter')
  const rows = page.getByTestId('outline-disposition')
  const warning = page.getByTestId('outline-warning')
  await expect(rows).toHaveText(['Claims 1–3 · allowed'], { timeout: ci(10_000) })
  const warningText = warning.locator('[data-notice-text]')
  // Nothing while the caret is in the paragraph …
  await expect(warning).toHaveCount(0)
  // … then the warning, once it leaves.
  await focusAt(page, frame, allowed, 'Claims 1-3 are allowed.'.length)
  await page.keyboard.press('Enter')
  await expect(warningText).toHaveText(['Claims 1–2 are also rejected under § 102'], { timeout: ci(10_000) })
  await expect(warning).toHaveAttribute('data-kind', 'contradiction')

  // The examiner corrects the paragraph: the warning goes.
  await focusAt(page, frame, allowed, 0)
  await page.keyboard.press('Shift+End')
  await typeText(page, frame, 'Claim 3 is allowed.')
  await page.keyboard.press('ArrowDown')
  await activity(page)
  await expect(rows).toHaveText(['Claim 3 · allowed'], { timeout: ci(10_000) })
  await expect(warning).toHaveCount(0)
})

// ── Required paragraphs (src/editor/missingRequired.ts) ──

async function insertOnly(page: Page, id: string, display: string, n: number) {
  await page.getByRole('tab', { name: 'Form paragraphs' }).click()
  await page.getByLabel('Search form paragraphs').fill(id)
  await page.getByText(`(${display})`, { exact: true }).first().click()
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await expect(page.getByTestId('fp-panel')).toHaveAttribute('data-inserts', String(n), { timeout: ci(20_000) })
  await page.getByRole('tab', { name: 'Outline' }).click()
}

const missing = (page: Page) => page.getByTestId('outline-missing')
/** The notices' text (without the screen reader's "Mistake: "). */
const missingText = (page: Page) => missing(page).locator('[data-notice-text]')

test('the Outline flags required paragraphs that are missing, goes to the one that needs them, and clears once they’re in', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await insertOnly(page, '7.21.aia', '07-21-aia', 1)
  await expect(missingText(page)).toHaveText(
    ['07-03-aia (AIA status) is missing. 07-21-aia needs it.', '07-21-aia needs 07-20-aia or 07-103 before it.'],
    { timeout: ci(10_000) },
  )
  await expect(missing(page).first()).toHaveAttribute('data-kind', 'mistake')

  // The notice goes to 07-21-aia.
  const fp = (await blocks(frame)).findIndex((b) => b.text?.startsWith('Claim'))
  await missing(page).nth(1).click()
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([fp])

  // 07-20-aia anywhere meets 07-21-aia's requirement (here it goes in below it, at the caret); the
  // notice names what needs 07-03-aia in document order.
  await insertOnly(page, '7.20.aia', '07-20-aia', 2)
  await expect(missingText(page)).toHaveText(['07-03-aia (AIA status) is missing. 07-21-aia and 07-20-aia need it.'], { timeout: ci(10_000) })
})

test('a Claim Interpretation heading counts as 07-30-03-h for 07-34-23; the rest of the set is listed', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await typeText(page, frame, 'Claim Interpretation')
  await wc(frame, 'para.set', { props: { align: 'center' } })
  await page.keyboard.press('Enter')
  await wc(frame, 'para.set', { props: { align: 'left' } })
  await page.waitForTimeout(ci(250))
  await insertOnly(page, '7.34.23', '07-34-23', 1)
  const texts = async () => (await missingText(page).allTextContents()).filter((t) => t.includes('(Claim Interpretation)'))
  await expect
    .poll(texts, { timeout: ci(10_000) })
    .toEqual(['07-30-03 (Claim Interpretation) is missing. 07-34-23 needs it.', '07-30-05 (Claim Interpretation) is missing. 07-34-23 needs it.'])
})
