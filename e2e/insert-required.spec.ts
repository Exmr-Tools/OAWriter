// "Insert with required paragraphs": the split Insert buttons, the card, and what goes in
// (src/components/form-paragraphs/RequirementsCard.tsx, requirementsPlan.ts).
import { test, expect, type Frame, type Page } from '@playwright/test'
import { blocks, ci, focusAt, openApp, wc } from './helpers'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

async function selectFp(page: Page, id: string, display: string) {
  await page.getByLabel('Search form paragraphs').fill(id)
  await page.getByText(`(${display})`, { exact: true }).first().click()
}

/** Wait until `n` inserts have finished (the panel counts them). */
async function insertsDone(page: Page, n: number) {
  await expect(page.getByTestId('fp-panel')).toHaveAttribute('data-inserts', String(n), { timeout: ci(20_000) })
}

/**
 * The form paragraph and heading bookmarks in the office action, in order. While an insert runs its
 * source fragment is briefly the active document, so this returns [] until only the office action is open.
 */
async function marks(frame: Frame): Promise<string[]> {
  const docs = await wc<{ documents: unknown[] }>(frame, 'view.switchWindows')
  if (docs.documents.length !== 1) return []
  const doc = (await frame.evaluate(() =>
    (window as unknown as { wordcraft: { docInspect(): Promise<unknown> } }).wordcraft.docInspect(),
  )) as { blocks: { objects?: { type: string; name?: string }[] }[] }
  return doc.blocks.flatMap((b) =>
    (b.objects ?? []).filter((o) => o.type === 'bookmarkStart' && /^(FP|HEADING)_/.test(o.name ?? '')).map((o) => o.name!),
  )
}

/** The bookmarks after 7.03.aia's (a new office action starts with its headings and 7.03.aia). */
async function inserted(frame: Frame): Promise<string[]> {
  const all = await marks(frame)
  return all.slice(all.indexOf('FP_07_03_AIA') + 1)
}

/** A new office action with the caret on its empty last line. */
async function newAction(page: Page): Promise<Frame> {
  const frame = await openApp(page, { newDocument: true })
  await focusAt(page, frame, (await blocks(frame)).length - 1, 0)
  return frame
}

/** The selected FILLIN's placeholder ("[ 1 ]"), or null. */
async function selectedFillin(frame: Frame): Promise<string | null> {
  const fields = await wc<{ instr: string }[]>(frame, 'fields.selected')
  return (fields?.[0] && /\\d\s*"([^"]*)"/.exec(fields[0].instr)?.[1]) || null
}

const card = (page: Page) => page.getByTestId('req-card')

test('07-21-aia: the card offers its heading, 07-06 and the statute; Insert puts them in, and one Undo takes them out', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.21.aia', '07-21-aia')

  // Side by side: with its required paragraphs on the left, the paragraph alone on the right.
  await expect(page.getByTestId('fp-insert-with')).toHaveText('Insert with required paragraphs')
  await expect(page.getByTestId('fp-insert-only')).toHaveText('Insert ¶ 07-21-aia only')
  await page.getByTestId('fp-insert-with').click()

  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText('Choose paragraphs required with 07-21-aia')
  await expect(page.getByTestId('req-heading')).toContainText('103 rejections')
  // 7.06 (only for pre-AIA priority claims) starts as an Add row; the statute is a choice.
  await expect(page.getByTestId('req-add')).toContainText('07-06')
  await expect(card(page).getByRole('radio', { name: '07-20-aia' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('req-insert')).toHaveText('Insert heading + 2 paragraphs')

  const before = await marks(frame)
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 1)
  await expect(card(page)).toHaveCount(0)
  await expect.poll(() => inserted(frame)).toEqual(['HEADING_103_REJECTIONS_', 'FP_07_20_AIA', 'FP_07_21_AIA'])
  // The caret is on the chosen paragraph's first fill-in (7.20.aia has none).
  await expect.poll(() => selectedFillin(frame)).toBe('[ 1 ]')

  // One Undo takes back the whole insert.
  await page.keyboard.press(`${mod}+z`)
  await expect.poll(() => marks(frame)).toEqual(before)
})

test('07-21-aia: picking 07-103 and adding 07-06 changes what goes in', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.21.aia', '07-21-aia')
  await page.getByTestId('fp-insert-with').click()
  await card(page).getByRole('radio', { name: '07-103' }).click()
  await page.getByTestId('req-add').filter({ hasText: '07-06' }).getByRole('button', { name: 'Add' }).click()
  await expect(page.getByTestId('req-insert')).toHaveText('Insert heading + 3 paragraphs')
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 1)
  // 7.06 goes right under the heading, above the statute.
  await expect.poll(() => inserted(frame)).toEqual(['HEADING_103_REJECTIONS_', 'FP_07_06', 'FP_07_103', 'FP_07_21_AIA'])
})

test('a required paragraph already in the document shows as a faded line and isn’t inserted again', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.20.aia', '07-20-aia')
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await insertsDone(page, 1)

  await selectFp(page, '7.21.aia', '07-21-aia')
  await page.getByTestId('fp-insert-with').click()
  await expect(page.getByTestId('req-met')).toContainText('07-20-aia (Statement of Statutory Basis, 35 U.S.C. 103) is already in the document')
  await expect(page.getByTestId('req-insert')).toHaveText('Insert heading + 1 paragraph')
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 2)
  await expect.poll(() => inserted(frame)).toEqual(['FP_07_20_AIA', 'HEADING_103_REJECTIONS_', 'FP_07_21_AIA'])
})

test('07-15-aia: 07-07-aia rules out 07-103 below it, and "Both" puts in 07-08-aia and 07-12-aia', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.15.aia', '07-15-aia')
  await page.getByTestId('fp-insert-with').click()
  await expect(card(page).getByRole('radio', { name: '07-07-aia' })).toHaveAttribute('aria-checked', 'true')
  // 7.07.aia's own "7.103 where the statute isn't cited" isn't offered: 07-103 was the other choice.
  await expect(page.getByTestId('req-add').filter({ hasText: '07-103' })).toHaveCount(0)
  await expect(card(page).getByRole('radio', { name: '07-08-aia' })).toHaveAttribute('aria-checked', 'true')
  await card(page).getByRole('radio', { name: 'Both' }).click()
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 1)
  await expect.poll(() => inserted(frame)).toEqual(['HEADING_102_REJECTIONS_', 'FP_07_07_AIA', 'FP_07_08_AIA', 'FP_07_12_AIA', 'FP_07_15_AIA'])
})

test('07-29-01: a paragraph with no requirements still offers its section heading', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.29.01', '07-29-01')
  await expect(page.getByTestId('fp-insert-with')).toHaveText('Insert heading and ¶ 07-29-01')
  await page.getByTestId('fp-insert-with').click()
  await expect(card(page)).toContainText('Insert 07-29-01 with its section heading')
  await expect(page.getByTestId('req-heading')).toContainText('Claim objections')
  await expect(page.getByTestId('req-insert')).toHaveText('Insert heading + 1 paragraph')
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 1)
  await expect.poll(() => inserted(frame)).toEqual(['HEADING_CLAIM_OBJECTIONS_', 'FP_07_29_01'])

  // In its section now: one Insert button.
  await expect(page.getByTestId('fp-insert-with')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Insert 07-29-01' })).toBeVisible()
})

test('the card closes with Esc or Cancel, and the side panel can be resized while it shows', async ({ page }) => {
  await newAction(page)
  await selectFp(page, '7.21.aia', '07-21-aia')
  await page.getByTestId('fp-insert-with').click()
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)

  await page.getByTestId('fp-insert-with').click()
  await expect(card(page)).toBeVisible()
  // Drag the panel's left edge level with the card: the handle is above it.
  const panel = (await page.getByTestId('side-panel').boundingBox())!
  const cardBox = (await card(page).boundingBox())!
  const y = cardBox.y + cardBox.height / 2
  await page.mouse.move(panel.x + 2, y)
  await page.mouse.down()
  await page.mouse.move(panel.x - 60, y, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await page.getByTestId('side-panel').boundingBox())!.width).toBeGreaterThan(panel.width + 40)
  await expect(card(page)).toBeVisible()

  await page.getByTestId('req-cancel').click()
  await expect(card(page)).toHaveCount(0)
})

test('at the start of a section heading, an insert goes above it, into the section before; from the Outline, below it', async ({ page }) => {
  const frame = await newAction(page)
  await selectFp(page, '7.21.aia', '07-21-aia')
  await page.getByTestId('fp-insert-with').click()
  await page.getByTestId('req-insert').click()
  await insertsDone(page, 1)
  const heading = (await blocks(frame)).findIndex((b) => b.text === '103 rejections')

  // In front of the heading: not in the 103 section, so the card offers a heading.
  await focusAt(page, frame, heading, 9)
  await page.keyboard.press('Home')
  await page.waitForTimeout(ci(250))
  await selectFp(page, '7.06', '07-06') // the panel reads the cursor's section when a paragraph is selected
  await selectFp(page, '7.21.aia', '07-21-aia')
  await page.getByTestId('fp-insert-with').click()
  await expect(page.getByTestId('req-heading')).toContainText('103 rejections')
  await page.keyboard.press('Escape')
  await selectFp(page, '7.06', '07-06')
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await insertsDone(page, 2)
  await expect.poll(() => inserted(frame)).toEqual(['FP_07_06', 'HEADING_103_REJECTIONS_', 'FP_07_20_AIA', 'FP_07_21_AIA'])

  // The heading clicked in the Outline: under it.
  await page.getByRole('tab', { name: 'Outline' }).click()
  await page.getByTestId('outline-row').filter({ hasText: '103 rejections' }).click()
  await page.getByRole('tab', { name: 'Form paragraphs' }).click()
  await selectFp(page, '7.23.aia', '07-23-aia')
  await page.getByRole('button', { name: /^Insert (¶ )?\d/ }).click()
  await insertsDone(page, 3)
  await expect.poll(() => inserted(frame)).toEqual(['FP_07_06', 'HEADING_103_REJECTIONS_', 'FP_07_23_AIA', 'FP_07_20_AIA', 'FP_07_21_AIA'])
})
