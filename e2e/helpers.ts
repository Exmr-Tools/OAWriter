import { expect, type Frame, type Page } from '@playwright/test'
import { unzipSync, strFromU8 } from 'fflate'
import { fileURLToPath } from 'node:url'

/** A wait in ms, tripled on CI (no GPU there; see playwright.config.ts). */
export const ci = (ms: number) => (process.env.CI ? ms * 3 : ms)

export const FIXTURE = fileURLToPath(new URL('./fixtures/fixture.docx', import.meta.url))

/** Every request the page (or its editor iframe) makes that isn't to its own origin (data:/blob: are local). */
export function trackExternalRequests(page: Page) {
  const external: string[] = []
  page.on('request', (r) => {
    const url = r.url()
    if (url.startsWith('data:') || url.startsWith('blob:')) return
    if (new URL(url).host !== 'localhost:4173') external.push(url)
  })
  return external
}

/** The editor iframe (WordCraft), once its page has loaded. */
export async function editorFrame(page: Page): Promise<Frame> {
  await expect.poll(() => page.frame({ url: /oa-host\.html/ }) !== null, { timeout: ci(30_000) }).toBe(true)
  return page.frame({ url: /oa-host\.html/ })!
}

/** The bare template: one empty line (a new office action starts with headings and 7.03 on it). */
const BLANK_TEMPLATE = fileURLToPath(new URL('../public/templates/oa-template.docx', import.meta.url))

/**
 * Load the app and wait until a document is open in the editor. Tests start from the bare template
 * (opened with Open .docx…), unless `newDocument`: the new office action as the app makes it.
 */
export async function openApp(page: Page, { newDocument = false } = {}): Promise<Frame> {
  await page.goto('./')
  // Open: no "Loading…" or error (a new office action is saved as it's made: "Saved in browser …").
  await expect(page.getByTestId('doc-status')).toHaveText(/^(|Saved in browser.*)$/, { timeout: ci(60_000) })
  const frame = await editorFrame(page)
  if (!newDocument) {
    await page.getByTestId('open-docx').setInputFiles(BLANK_TEMPLATE)
    await expect.poll(async () => (await blocks(frame)).length, { timeout: ci(15_000) }).toBe(1)
  }
  return frame
}

/** Run a WordCraft command in the editor iframe. */
export function wc<T = unknown>(frame: Frame, command: string, params: Record<string, unknown> = {}): Promise<T> {
  return frame.evaluate(
    ([command, params]) =>
      (window as unknown as { wordcraft: { execute(c: string, p: unknown): Promise<unknown> } }).wordcraft.execute(command, params),
    [command, params] as const,
  ) as Promise<T>
}

export interface Block {
  index: number
  text?: string
  style?: string
  list?: { level: number; num: number }
  len?: number
}

/** The body's paragraphs, as WordCraft reports them. */
export async function blocks(frame: Frame): Promise<Block[]> {
  const doc = (await frame.evaluate(() =>
    (window as unknown as { wordcraft: { docInspect(): Promise<unknown> } }).wordcraft.docInspect(),
  )) as { blocks: Block[] }
  return doc.blocks
}

export async function bodyText(frame: Frame): Promise<string> {
  return (await blocks(frame)).map((b) => b.text ?? '').join('\n')
}

export const at = (path: number, off: number) => ({ story: 'body', path: [path], off })

/** Click into the document and put the caret at a position (keys then go to the editor). */
export async function focusAt(page: Page, frame: Frame, path: number, off: number) {
  const box = (await page.locator('iframe[title="Office action editor"]').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6)
  // WebKit doesn't always focus the frame on a click (seen 2026-12-01 when another app was in front):
  // give WordCraft's text input the keyboard as the click would.
  await page.locator('iframe[title="Office action editor"]').focus()
  await frame.evaluate(() => (document.querySelector('input,textarea') as HTMLElement | null)?.focus())
  await wc(frame, 'caret.set', { pos: at(path, off) })
  // WordCraft applies input on its next frame.
  await page.waitForTimeout(250)
}

/** The autosaved .docx, read from the page's IndexedDB ({} before the first save). */
export async function storedDocx(page: Page): Promise<Record<string, string>> {
  const b64 = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const req = indexedDB.open('oawriter', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const get = req.result.transaction('docs').objectStore('docs').get('current')
          get.onsuccess = () => {
            const bytes: Uint8Array | undefined = get.result?.bytes
            if (!bytes) return resolve('') // nothing autosaved yet
            let s = ''
            for (const c of bytes) s += String.fromCharCode(c)
            resolve(btoa(s))
          }
          get.onerror = () => reject(get.error)
        }
      }),
  )
  return b64 ? unzipText(Buffer.from(b64, 'base64')) : {}
}

export function unzipText(bytes: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(unzipSync(bytes))) if (/\.(xml|rels)$/.test(k)) out[k] = strFromU8(v)
  return out
}

/**
 * Type `text` at the caret: all but its last character with WordCraft's text.insert (one step), the last
 * with a real key, so the app reacts to a key as when the examiner types. Typing key by key takes about
 * 0.7 s a character in Chromium on GitHub's runners (no GPU: WordCraft draws every key in software), so
 * a long sentence would use up a test's time. Keep real keys where they matter (a typed "3. " numbers).
 */
export async function typeText(page: Page, frame: Frame, text: string) {
  // Keys pressed just before (End, Enter) are applied on WordCraft's next frame: let it draw first, or
  // the text goes in where the caret was before them.
  await frame.evaluate(() => new Promise<void>((done) => {
    let n = 3
    const tick = () => (--n > 0 ? requestAnimationFrame(tick) : done())
    requestAnimationFrame(tick)
  }))
  if (text.length > 1) await wc(frame, 'text.insert', { text: text.slice(0, -1) })
  await page.keyboard.type(text.slice(-1))
}

/** Open the test fixture through the title bar's Open button. */
export async function openFixture(page: Page, frame: Frame) {
  await page.getByTestId('open-docx').setInputFiles(FIXTURE)
  await expect.poll(() => bodyText(frame), { timeout: ci(15_000) }).toContain('Fourth numbered paragraph.')
}

/** Index of the paragraph whose text is exactly `text`. */
export async function blockIndex(frame: Frame, text: string): Promise<number> {
  const i = (await blocks(frame)).findIndex((b) => b.text === text)
  expect(i, `paragraph "${text}"`).toBeGreaterThanOrEqual(0)
  return i
}
