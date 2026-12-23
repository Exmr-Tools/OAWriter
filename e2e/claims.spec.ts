import { test, expect, type Page } from '@playwright/test'
import { blockIndex, blocks, ci, focusAt, openApp, typeText, wc } from './helpers'

/** The Claims tab's rows: "claim: status | kind: notice". Read in one go, so a re-render can't strand it. */
function rows(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="claims-row"]')].map((row) => {
      const lines = [...row.querySelectorAll('[data-testid="claims-disposition"], [data-testid="claims-warning"], [data-testid="claims-undisposed"]')].map(
        (el) => {
          const kind = el.getAttribute('data-kind')
          return kind ? `${kind}: ${el.querySelector('[data-notice-text]')?.textContent}` : (el.textContent ?? '').trim()
        },
      )
      return `${row.getAttribute('data-claim')}: ${lines.join(' | ')}`
    }),
  )
}

test('the Claims tab lists each claim with its status, flags a canceled claim still rejected, and goes to the paragraph', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await typeText(page, frame, 'Claims 1-4 are pending. Claim 4 has been canceled.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('102 rejections')
  await page.keyboard.press('Enter')
  await typeText(page, frame, 'Claims 1-2 and 4 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await blocks(frame)).map((b) => b.text).join('\n')).toContain('anticipated by Smith.')

  // From the keyboard: in WebKit, after typing in the editor, a click on a tab is lost (see outline.spec.ts).
  await page.getByRole('tab', { name: 'Claims' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('claims-status')).toHaveText('Claims 1–4 pending · 4 canceled', { timeout: ci(10_000) })
  await expect.poll(() => rows(page), { timeout: ci(10_000) }).toEqual([
    '1: Rejected under § 102 over Smith',
    '2: Rejected under § 102 over Smith',
    '3: todo: No disposition yet',
    '4: contradiction: Canceled, but also rejected | Rejected under § 102 over Smith',
  ])

  // A status goes to the paragraph that says it.
  const statement = await blockIndex(frame, 'Claims 1-2 and 4 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')
  await page.getByTestId('claims-disposition').first().focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await wc<{ focus: { path: number[] } }>(frame, 'document.selection')).focus.path).toEqual([statement])

  // The caret goes to the paragraph's start (to scroll it into view), then its end: wait for that one.
  await expect.poll(async () => (await wc<{ focus: { off: number } }>(frame, 'document.selection')).focus.off).toBeGreaterThan(80)

  // The examiner drops claim 4 from the statement: the warning goes.
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await typeText(page, frame, 'Claims 1-2 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift')
  await expect.poll(() => rows(page), { timeout: ci(10_000) }).toEqual([
    '1: Rejected under § 102 over Smith',
    '2: Rejected under § 102 over Smith',
    '3: todo: No disposition yet',
    '4: Canceled',
  ])

  // Discussion of claim 3, which the statement doesn't list: a mistake, once the caret leaves, as in the Outline.
  await typeText(page, frame, 'Regarding claim 3, Smith teaches a lever.')
  await page.keyboard.press('Enter')
  await expect.poll(() => rows(page), { timeout: ci(10_000) }).toEqual([
    '1: Rejected under § 102 over Smith',
    '2: Rejected under § 102 over Smith',
    '3: mistake: Rejected under § 102 over Smith, but not listed in the statement',
    '4: Canceled',
  ])
})
