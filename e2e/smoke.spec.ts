import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { bodyText, ci, editorFrame, FIXTURE, focusAt, openApp, openFixture, storedDocx, trackExternalRequests, unzipText, wc } from './helpers'

test('starts from the OA template with zero external requests', async ({ page }) => {
  const external = trackExternalRequests(page)
  const frame = await openApp(page, { newDocument: true })
  const docs = await wc<{ documents: { path: string }[] }>(frame, 'view.switchWindows')
  expect(docs.documents.map((d) => d.path)).toEqual(['office-action.docx'])
  // Times New Roman and Arial have their metric-compatible stand-ins (bundled, not downloaded).
  const missing = await wc<{ missing: { font: string; metricCompatible: boolean }[] }>(frame, 'font.missing')
  expect(missing.missing.filter((m) => !m.metricCompatible)).toEqual([])
  await page.waitForTimeout(1500) // let any late asset loads happen
  expect(external).toEqual([])
})

test('Tinos and Arimo load without errors on the first visit and the next', async ({ page }) => {
  // WordCraft keeps added fonts in IndexedDB and restores them on the next visit, before oa-host.js
  // adds them again ("already available", which isn't an error).
  const fontErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && /font/i.test(m.text())) fontErrors.push(m.text())
  })
  let frame = await openApp(page, { newDocument: true })
  for (const visit of ['first', 'next']) {
    if (visit === 'next') {
      await page.reload()
      await expect(page.getByTestId('doc-status')).toHaveText(/^(|Saved in browser.*)$/, { timeout: ci(60_000) })
      frame = await editorFrame(page)
    }
    await frame.evaluate(() => (window as unknown as { oaFontsReady: Promise<void> }).oaFontsReady)
    expect((await wc<{ fonts: unknown[] }>(frame, 'font.list')).fonts, visit).toHaveLength(8)
  }
  expect(fontErrors).toEqual([])
})

test('autosaves to IndexedDB and restores after reload', async ({ page }) => {
  const frame = await openApp(page)
  await focusAt(page, frame, 0, 0)
  await page.keyboard.type('Claims 1-3 are pending in this test.')
  await expect(page.getByTestId('doc-status')).toHaveText(/Saved in browser/, { timeout: ci(10_000) })
  await expect.poll(async () => (await storedDocx(page))['word/document.xml']).toContain('Claims 1-3 are pending in this test.')
  await page.reload()
  await expect(page.getByTestId('doc-status')).toHaveText('', { timeout: ci(60_000) })
  expect(await bodyText(await editorFrame(page))).toContain('Claims 1-3 are pending in this test.')
})

test('application number and art unit fill the header', async ({ page }) => {
  const frame = await openApp(page)
  await page.getByLabel('Application number').fill('17123456')
  await page.getByLabel('Art unit').fill('1234')
  await page.getByLabel('Art unit').press('Enter')
  await expect(page.getByLabel('Application number')).toHaveValue('17/123,456')
  await expect
    .poll(async () => (await storedDocx(page))['docProps/custom.xml'], { timeout: ci(10_000) })
    .toMatch(/<vt:lpwstr>17\/123,456<\/vt:lpwstr>.*<vt:lpwstr>1234<\/vt:lpwstr>/s)
  const saved = await storedDocx(page)
  // The header's DOCPROPERTY fields now show the values…
  // (WordCraft renumbers header parts when it saves: find the one with the DOCPROPERTY fields.)
  const part = Object.entries(saved).find(([k, v]) => /header\d*\.xml$/.test(k) && v.includes('DOCPROPERTY'))
  expect(part, 'header with DOCPROPERTY fields').toBeTruthy()
  const header = part![1].replace(/<w:instrText[^>]*>[^<]*<\/w:instrText>/g, '').replace(/<[^>]+>/g, '')
  expect(header).toContain('17/123,456')
  expect(header).toContain('1234')
  // …and nothing leaked into the body.
  expect(saved['word/document.xml']).not.toContain('1234')
  expect(await bodyText(frame)).not.toContain('1234')
  await expect(page.getByLabel('Art unit')).toHaveValue('1234')
})

test('opens a .docx and downloads it with Word structures intact', async ({ page }) => {
  const external = trackExternalRequests(page)
  const frame = await openApp(page, { newDocument: true })
  await openFixture(page, frame)
  // Only one document stays open in the editor (the old one closes just after the new one shows).
  await expect.poll(async () => (await wc<{ documents: unknown[] }>(frame, 'view.switchWindows')).documents.length).toBe(1)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download .docx' }).click()
  const saved = unzipText(readFileSync(await (await download).path()))
  const orig = unzipText(readFileSync(FIXTURE))

  const doc = saved['word/document.xml']
  const count = (s: string, re: RegExp) => (s.match(re) ?? []).length
  // WordCraft rewrites the package, so compare what Word needs rather than bytes.
  for (const re of [/<w:numPr>/g, /FILLIN/g, /FORMTEXT/g, /MACROBUTTON/g, /<w:sdt>/g, /w:name="Text3"/g, /fp:7\.03\.aia/g]) {
    expect(count(doc, re), String(re)).toBe(count(orig['word/document.xml'], re))
  }
  expect(saved['word/styles.xml']).toContain('OANumbered')
  expect(saved['word/numbering.xml']).toContain('<w:abstractNum')
  expect(external).toEqual([])
})

test('form paragraph panel loads lazily and previews brackets with prompts', async ({ page }) => {
  const external = trackExternalRequests(page)
  await openApp(page)
  await page.getByLabel('Search form paragraphs').fill('7.15.aia')
  await page.getByText('(07-15-aia)', { exact: true }).first().click()
  const preview = page.getByTestId('fp-preview')
  await expect(preview).toContainText('is/are rejected under 35 U.S.C. 102')
  await expect(preview.getByTestId('fp-field')).toHaveCount(4)
  await expect(preview).toContainText('Insert the claim numbers which are under rejection.')
  expect(external).toEqual([])
})
