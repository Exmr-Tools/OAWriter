// The one place OAWriter touches the .docx engine: WordCraft's web build, vendored in public/wordcraft/
// and run in a same-origin iframe (public/wordcraft/oa-host.html). Everything else goes through DocEditor.
// Every difference from vanilla WordCraft is recorded, with the reason, in docs/wordcraft-changes.md.
//
// Two channels into the iframe:
// - WordCraft's host messages (?host=parent): it posts wordcraft:ready / :dirty / :save / :failed, and
//   opens what we post as wordcraft:open. Saves come back as bytes instead of browser downloads.
// - window.wordcraft in the iframe: execute(command, params) runs any WordCraft command.
import type { HeaderProps } from './docProps'
import { blockParaProps } from './fpDocx'
import { bodyRuns, type NumBlock } from './numbering'
import { outlineParagraphs, type OutlineParagraph } from './outline'

export interface DocEditor {
  /** Open .docx bytes, replacing the current document. */
  open(bytes: Uint8Array, fileName: string): Promise<void>
  /** The document as .docx bytes (WordCraft's File > Save, handed to us instead of downloaded). */
  save(): Promise<Uint8Array>
  /** Set the header's custom document properties and update the fields that show them. */
  setHeaderProps(props: HeaderProps): Promise<void>
  /** Run a WordCraft command. */
  execute<T = unknown>(command: string, params?: Record<string, unknown>): Promise<T>
  /**
   * The one way content goes into the document, at the caret (see planInsert). Reads the document
   * once, has `build` make the .docx (avoiding the document's bookmark names, `taken`), and pastes
   * its paragraphs (all but the .docx's last, empty one) in one undo step. Inserted into a list (an
   * empty numbered line, or after a numbered paragraph, looking past headings and empty lines), its
   * body paragraphs continue it. The caret goes to the start of the line below the insert. Returns
   * where it went (null when `build` made nothing).
   */
  insertDocx(build: (taken: string[]) => BuiltInsert | null): Promise<Inserted | null>
  /**
   * Select the next (or previous) FILLIN field, wrapping around (not within `within`'s paragraphs); null
   * when there are none. Typing then replaces it with plain (not bold) text (our WordCraft copy does both).
   */
  nextFillin(back?: boolean, within?: { from: number; to: number }): Promise<Fillin | null>
  /** The FILLIN field the selection is on, if any. */
  selectedFillin(): Promise<Fillin | null>
  /** The paragraph an insert now would go under (-1 at the top), for the section it lands in; null when not in the body. */
  insertUnder(): Promise<number | null>
  /** The body's bookmark names and paragraph texts. */
  bodyInfo(): Promise<{ bookmarks: string[]; texts: string[] }>
  /** What the Outline panel needs: paragraph texts, headings and numbered paragraphs, and the caret's block. */
  outlineInfo(): Promise<OutlineInfo>
  readonly fileName: string
  /** Unsaved changes since the last save(). */
  readonly dirty: boolean
  focus(): void
  destroy(): void
}

export interface DocEditorOptions {
  /** Name recorded on tracked changes and comments. */
  author: string
  /** Unsaved changes appeared (true) or were saved (false). */
  onDirty?: (dirty: boolean) => void
  /** A save the examiner made in WordCraft (Ctrl+S, File > Save): the document's bytes. */
  onSaved?: (bytes: Uint8Array, fileName: string) => void
  /** A file to hand to the browser as a download (Save As, Export as PDF, …). */
  onDownload?: (bytes: Uint8Array, fileName: string) => void
  onError?: (error: unknown) => void
  /** The editor's download, as it arrives (`total` 0: size unknown). Done when `loaded >= total`. */
  onProgress?: (progress: { loaded: number; total: number }) => void
  /** F9 (next fill-in) or Shift+F9 (previous) pressed in the editor. */
  onF9?: (back: boolean) => void
  /** A key, click, paste or drop in the editor: the document or the caret may have changed. */
  onActivity?: () => void
}

export interface OutlineInfo {
  texts: string[]
  /** Each body block's bookmark names (those starting in it: FP_…, HEADING_…). */
  bookmarks: string[][]
  /** The headings and numbered paragraphs (outlineParagraphs). */
  paragraphs: OutlineParagraph[]
  /** The caret's body block index, or null when it isn't in the body. */
  caret: number | null
  /** insertUnder, when this reading can tell; 'ask' when it can't. */
  under?: number | null | 'ask'
}

export interface BuiltInsert {
  bytes: Uint8Array
  /** How many paragraphs the .docx has before its final empty one. */
  paragraphs: number
  /** Each paragraph's kind (fpDocx FragmentBody.kinds): the 'para' ones are numbered in a list. */
  kinds?: string[]
}

export interface Inserted {
  /** Its first paragraph. */
  start: number
  paragraphs: number
}

/** What planInsert needs of a body block. */
export interface PlanBlock {
  type?: string
  text?: string
}

/** Where an insert goes: at the caret, in place of the selected text, or after a form paragraph (as at its end). */
export interface InsertPlace {
  /** The first and last paragraphs selected (the same one for a caret). */
  from: number
  to: number
  /** Whether there's text in front of it in its paragraph, and after it. */
  before: boolean
  after: boolean
  /** Whether it overwrites the selected text. */
  overwrite: boolean
}

export interface InsertPlan {
  /** First split the paragraph at the caret (once the selected text is gone). */
  split: boolean
  /** First add an empty line after this paragraph (at the end, or in front of a table), for the caret to end up on. */
  newLineAfter: number | null
  /** The paragraph it goes in front of; also its first paragraph once in. */
  at: number
  /** The line below it once in; the caret goes to its start. */
  below: number
  /** Whether that line is empty: the one the insert landed on or above, or the one added. */
  belowEmpty: boolean
  /** The selected text was all of its paragraph: the insert takes that paragraph's place. */
  replaceLine: boolean
}

/**
 * Where an insert goes. Pure: `blocks` is the body now. See docs/fp-insertion-flowchart.md.
 * - At the caret: text after it in its paragraph is pushed down, splitting the paragraph when there's
 *   also text in front.
 * - Selected text is overwritten, and what comes after it pushed down.
 * - With a fill-in selected: after the whole form paragraph it's in (placeOf, lastOfFp).
 * - No empty line is added below it, except at the bottom of the document (or in front of a table),
 *   where no line follows for the caret; an empty line already there is used.
 */
export function planInsert(blocks: PlanBlock[], place: InsertPlace, paragraphs: number): InsertPlan {
  const line = (n: number) => n < blocks.length && blocks[n].type !== 'table'
  const blank = (n: number) => line(n) && (blocks[n].text ?? '') === ''
  const plan = { split: false, newLineAfter: null, replaceLine: false }
  const { from, to, before, after, overwrite } = place
  const next = to + 1
  if (!before) {
    // On the caret's line. Emptied by the overwrite, that line isn't left below, unless nothing follows.
    const replaceLine = overwrite && !after && line(next)
    return { ...plan, replaceLine, at: from, below: from + paragraphs, belowEmpty: !after && (!replaceLine || blank(next)) }
  }
  const at = from + 1
  if (after) return { ...plan, split: true, at, below: at + paragraphs, belowEmpty: false }
  return { ...plan, newLineAfter: line(next) ? null : from, at, below: at + paragraphs, belowEmpty: !line(next) || blank(next) }
}

/**
 * The paragraph whose list an insert in front of paragraph `at` continues, or null for WordCraft to
 * find it. Pushing down text of a numbered line: that line's own list, so the insert takes the next
 * number (or the line's, at its start). Otherwise see listAnchor.
 */
export function listFor(blocks: NumBlock[], place: InsertPlace, at: number): number | null {
  return place.after && blocks[place.from].list ? place.from : listAnchor(blocks, at)
}

/**
 * The paragraph whose list an insert landing in front of paragraph `at` continues, when WordCraft
 * can't tell on its own: the nearest paragraph above with text is an unnumbered part of a form
 * paragraph (7.23.aia's own "1."–"4." items, 7.20.aia's statute quote, 7.30.05's (A)–(C)) whose form
 * paragraph is in a list. Then it's that form paragraph's first numbered paragraph. Otherwise null,
 * and WordCraft finds the list (an empty numbered landing line, the paragraph above, …). A form
 * paragraph is the paragraphs from its FP_ bookmark's start to its end.
 */
export function listAnchor(blocks: NumBlock[], at: number): number | null {
  let j = at - 1
  while (j >= 0 && blocks[j].type !== 'table' && (blocks[j].text ?? '') === '') j--
  if (j < 0 || blocks[j].type === 'table' || blocks[j].list) return null
  const fp = fpAround(blocks, j)
  if (!fp) return null
  for (let i = fp.start; i <= j; i++) if (blocks[i].list) return i
  return null
}

/** The names of the bookmarks that start (or end) in a block, of those that match `kind`. */
const bookmarks = (b: NumBlock, type: 'bookmarkStart' | 'bookmarkEnd', kind: RegExp) =>
  (b.objects ?? []).flatMap((o) => (o.type === type && o.name && kind.test(o.name) ? [o.name] : []))

/** The form paragraph that paragraph `n` is in: the nearest FP_ bookmark starting at or above it that ends at or below it. */
function fpAround(blocks: NumBlock[], n: number): { start: number; end: number } | null {
  for (let start = n; start >= 0; start--) {
    for (const name of bookmarks(blocks[start], 'bookmarkStart', /^FP_/)) {
      const end = blocks.findIndex((b, i) => i >= start && bookmarks(b, 'bookmarkEnd', /^FP_/).includes(name))
      if (end >= n) return { start, end }
    }
  }
  return null
}

/**
 * The last paragraph with text of the form paragraph that paragraph `n` is in, or `n` when it's not in
 * one. Not past the start of another form paragraph or a heading: text typed right at a form
 * paragraph's end can stretch its bookmark over what comes next.
 */
export function lastOfFp(blocks: NumBlock[], n: number): number {
  const fp = fpAround(blocks, n)
  if (!fp) return n
  const next = blocks.findIndex((b, i) => i > fp.start && bookmarks(b, 'bookmarkStart', /^(FP|HEADING)_/).length > 0)
  let end = next === -1 ? fp.end : Math.min(fp.end, next - 1)
  while (end > n && (blocks[end].text ?? '') === '') end--
  return Math.max(end, n)
}

export interface Fillin {
  prompt: string
  /** The field's default result, e.g. "[ 1 ]". */
  result: string
  /** Paragraph index of the field. */
  paragraph: number
}

/** An offset past any paragraph's end: caret.set clamps it to the end. */
export const END_OF_PARAGRAPH = 1_000_000_000

interface Pos {
  story: unknown
  path: number[]
  off: number
}

interface Sel {
  anchor: Pos
  focus: Pos
}

const inBody = (p: Pos) => p.story === 'body' && p.path.length === 1
/** `sel`'s ends in document order (both on body paragraphs). */
const ordered = ({ anchor: a, focus: b }: Sel): [Pos, Pos] => (a.path[0] - b.path[0] || a.off - b.off) <= 0 ? [a, b] : [b, a]
const samePos = (a: Pos, b: Pos) => a.path[0] === b.path[0] && a.off === b.off

interface FieldInfo {
  instr: string
  pos: Pos
  /** Made of a start and an end (some of Word's), not one object: it can contain the selection. */
  range?: boolean
}

/** A bookmark's start or end is one hidden character in a paragraph, 3 long in WordCraft's (UTF-8) offsets. */
const MARK_LEN = 3

/**
 * Whether offset `off` in `block` could be in front of all its text: 0, or just past bookmark marks (a
 * form paragraph's FP_ bookmark starts in front of its first word, and a click there lands after it).
 * 'maybe': as many letters would give the same offset, so the text before it has to be read.
 */
export function startOffset(block: NumBlock | undefined, off: number): boolean | 'maybe' {
  if (off === 0) return true
  if (off % MARK_LEN !== 0) return false
  const before = (block?.objects ?? []).slice(0, off / MARK_LEN)
  return before.length === off / MARK_LEN && before.every((o) => /^bookmark(Start|End)$/.test(o.type)) ? 'maybe' : false
}

/** The same for the end: whether `off` could be after all of `block`'s text (at its end, or just before bookmark marks). */
export function endOffset(block: (NumBlock & { len?: number }) | undefined, off: number): boolean | 'maybe' {
  if (block?.len === undefined) return 'maybe'
  const rest = block.len - off
  if (rest <= 0) return true
  if (rest % MARK_LEN !== 0) return false
  const after = (block.objects ?? []).slice(-rest / MARK_LEN)
  return after.length === rest / MARK_LEN && after.every((o) => /^bookmark(Start|End)$/.test(o.type)) ? 'maybe' : false
}

interface InspectBlock extends NumBlock {
  index: number
  len?: number
}

/** Prompt and default of a FILLIN field code: FILLIN "prompt" \d "default". */
export function parseFillin(instr: string): { prompt: string; result: string } | null {
  const m = /^\s*FILLIN\b\s*(?:"((?:[^"\\]|\\.)*)"|(\S+))?(.*)$/is.exec(instr)
  if (!m) return null
  const prompt = (m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1')
  const d = /\\d\s*(?:"((?:[^"\\]|\\.)*)"|(\S+))/i.exec(m[3])
  return { prompt, result: (d?.[1] ?? d?.[2] ?? '').replace(/\\(.)/g, '$1') }
}

const toBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

interface WordCraftApi {
  execute(command: string, params?: Record<string, unknown>): Promise<unknown>
  docInspect(): Promise<{ blocks: InspectBlock[]; selection?: Sel & { text?: string } }>
}

interface HostWindow extends Window {
  wordcraft?: WordCraftApi
  /** Set by oa-host.js: resolves once Tinos/Arimo are installed. */
  oaFontsReady?: Promise<void>
  /** Set by oa-host.js as it starts: its files loaded. */
  oaHost?: boolean
}

interface OpenDocuments {
  documents: { id: number; active: boolean; dirty: boolean; path: string }[]
}

type HostMessage =
  | { type: 'wordcraft:ready' }
  | { type: 'wordcraft:dirty'; dirty: boolean }
  | { type: 'wordcraft:save'; name: string; saveAs: boolean; bytes: ArrayBuffer }
  | { type: 'wordcraft:failed'; error: string }
  | { type: 'oa:f9'; back: boolean }
  | { type: 'oa:activity' }
  | { type: 'oa:progress'; loaded: number; total: number }
  | { type: 'oa:failed'; error: string }

/** The editor page inside the iframe, relative to the app's base URL. */
export const EDITOR_URL = `${import.meta.env.BASE_URL}wordcraft/oa-host.html`
const OPEN_TIMEOUT_MS = 30_000

const isDocx = (name: string) => /\.docx$/i.test(name)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function mountDocEditor(container: HTMLElement, opts: DocEditorOptions): DocEditor {
  const iframe = document.createElement('iframe')
  iframe.title = 'Office action editor'
  iframe.src = `${EDITOR_URL}?host=parent&author=${encodeURIComponent(opts.author)}&wasmSize=${__WASM_SIZE__}`
  iframe.allow = 'clipboard-read; clipboard-write'
  iframe.className = 'block h-full w-full border-0'
  container.appendChild(iframe)

  let fileName = 'office-action.docx'
  let dirty = false
  let destroyed = false
  // Our own save() calls, answered in order by WordCraft's save messages.
  const pendingSaves: { resolve: (b: Uint8Array) => void; reject: (e: unknown) => void }[] = []

  let markReady!: () => void
  let markFailed!: (e: Error) => void
  const started = new Promise<void>((resolve, reject) => {
    markReady = resolve
    markFailed = reject
  })
  const ready = started.then(async () => {
    const win = iframe.contentWindow as HostWindow
    while (!win.wordcraft?.execute) await sleep(20)
    await win.oaFontsReady
    return win.wordcraft
  })
  ready.catch(() => {}) // reported through onError; callers see the rejection when they use the editor

  let failed = false
  const fail = (err: Error) => {
    if (failed) return
    failed = true
    markFailed(err)
    opts.onError?.(err)
  }
  // The editor page loaded but oa-host.js never started (a file of the editor missing, or the page
  // itself): nothing else would report it, and OAWriter would wait forever.
  iframe.addEventListener('load', () => {
    const win = iframe.contentWindow as HostWindow | null
    let started: boolean | undefined
    try {
      if (win?.location.href === 'about:blank') return
      started = win?.oaHost
    } catch { /* not our page */ }
    if (!started) fail(new Error('The editor could not load: its files are missing.'))
  })

  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin) return
    const msg = e.data as HostMessage
    // In WebKit, oa-host.js's messages now and then arrive with this page as their source (the whole
    // time the page is open). Its own messages (oa:…) only come from oa-host.js, so they're taken from either.
    const fromEditor = e.source === iframe.contentWindow || (typeof msg?.type === 'string' && msg.type.startsWith('oa:') && e.source === window)
    if (!fromEditor) return
    switch (msg?.type) {
      case 'wordcraft:ready':
        markReady()
        break
      case 'wordcraft:failed':
        fail(
          new Error(
            `The editor could not start: ${msg.error}. OAWriter needs a browser with WebGPU or WebGL2 (current Safari, Edge or Chrome).`,
          ),
        )
        break
      case 'oa:failed':
        fail(new Error(`The editor could not load (${msg.error}).`))
        break
      case 'oa:progress':
        opts.onProgress?.({ loaded: msg.loaded, total: msg.total })
        break
      case 'oa:f9':
        opts.onF9?.(msg.back)
        break
      case 'oa:activity':
        opts.onActivity?.()
        break
      case 'wordcraft:dirty':
        dirty = msg.dirty
        opts.onDirty?.(msg.dirty)
        break
      case 'wordcraft:save': {
        const bytes = new Uint8Array(msg.bytes)
        // Save As and exports (PDF, …) are files for the examiner; plain saves of the .docx are ours.
        if (msg.saveAs || !isDocx(msg.name)) opts.onDownload?.(bytes, msg.name)
        else {
          fileName = msg.name
          const pending = pendingSaves.shift()
          if (pending) pending.resolve(bytes)
          else opts.onSaved?.(bytes, msg.name)
        }
        break
      }
    }
  }
  window.addEventListener('message', onMessage)

  const execute = async <T,>(command: string, params: Record<string, unknown> = {}): Promise<T> => {
    const api = await ready
    return (await api.execute(command, params)) as T
  }

  const inspectBlocks = async () => (await (await ready).docInspect()).blocks

  const selectedFillin = async (): Promise<Fillin | null> => {
    const fields = await execute<FieldInfo[]>('fields.selected')
    const f = fields?.[0]
    const parsed = f && parseFillin(f.instr)
    return parsed ? { ...parsed, paragraph: f.pos.path[0] } : null
  }

  let insertCount = 0

  // ---- Numbering (rules in numbering.ts; see docs/wordcraft-changes.md) ----

  // Fix-ups run one at a time, and never during an insert.
  let chain: Promise<unknown> = Promise.resolve()
  const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn)
    chain = run.catch(() => {})
    return run
  }

  type Command = [string, Record<string, unknown>?]
  const caretAt = (i: number, off = 0): Command => ['caret.set', { pos: { story: 'body', path: [i], off } }]

  /** Whether there's any text from `from` to `to`, read by selecting it (the caller puts the selection back). */
  const hasText = async (from: Pos, to: Pos) => {
    await execute('select.range', { anchor: from, focus: to })
    return (await execute<{ text: string }>('document.selection')).text !== ''
  }

  /** Below paragraph `n`: the same as with the caret at its end. */
  const below = (n: number): InsertPlace => ({ from: n, to: n, before: true, after: false, overwrite: false })

  /** Where an insert goes with `sel` (both ends on body paragraphs): see planInsert. */
  async function placeOf(sel: Sel, blocks: InspectBlock[]): Promise<InsertPlace> {
    const [a, b] = ordered(sel)
    const overwrite = !samePos(a, b)
    if (overwrite) {
      // With none in the selection, fields.selected gives the one just before it: not that one.
      const justBefore = (f: FieldInfo) => !f.range && inBody(f.pos) && samePos(a, { ...f.pos, off: f.pos.off + MARK_LEN })
      const fillin = (await execute<FieldInfo[]>('fields.selected')).findLast((f) => parseFillin(f.instr) && !justBefore(f))
      if (fillin) return below(lastOfFp(blocks, fillin.pos.path[0]))
    }
    const [first, last] = [blocks[a.path[0]], blocks[b.path[0]]]
    const start = startOffset(first, a.off)
    const end = endOffset(last, b.off)
    let [before, after] = [start === false, end === false]
    if (start === 'maybe' || end === 'maybe') {
      try {
        if (start === 'maybe') before = await hasText({ ...a, off: 0 }, a)
        if (end === 'maybe') after = await hasText(b, { ...b, off: last.len ?? END_OF_PARAGRAPH })
      } finally {
        await execute('select.range', { anchor: sel.anchor, focus: sel.focus })
      }
    }
    return { from: a.path[0], to: b.path[0], before, after, overwrite }
  }

  /** insertUnder from one reading of the document, or 'ask'. */
  function underNow(sel: (Sel & { text?: string }) | undefined, blocks: InspectBlock[]): number | null | 'ask' {
    if (!sel || !inBody(sel.anchor) || !inBody(sel.focus)) return null
    const n = sel.focus.path[0]
    if (samePos(sel.anchor, sel.focus)) {
      const start = startOffset(blocks[n], sel.focus.off)
      return start === 'maybe' ? 'ask' : start ? n - 1 : n
    }
    // One fill-in selected, as most inserts leave it: known without asking.
    const one = sel.anchor.path[0] === n && Math.abs(sel.anchor.off - sel.focus.off) === MARK_LEN
    const fillin = blocks[n].objects?.some((o) => o.type === 'field' && !!o.instr && !!parseFillin(o.instr) && o.result === sel.text)
    return one && fillin ? lastOfFp(blocks, n) : 'ask'
  }

  async function insertDocx(build: (taken: string[]) => BuiltInsert | null): Promise<Inserted | null> {
    const sel = await execute<Sel>('document.selection')
    if (!inBody(sel.anchor) || !inBody(sel.focus)) {
      throw new Error('Put the cursor on a line of the document body (not a header, footer or table) to insert.')
    }
    // One reading of the document: the insert is built and placed from it.
    const blocks = await inspectBlocks()
    const taken = blocks.flatMap((b) => (b.objects ?? []).flatMap((o) => (o.type === 'bookmarkStart' && o.name ? [o.name] : [])))
    const built = build(taken)
    if (!built || built.paragraphs === 0) return null
    const place = await placeOf(sel, blocks)
    const plan = planInsert(blocks, place, built.paragraphs)
    const listOf = listFor(blocks, place, plan.at)
    // WordCraft (Patent examiner numbering on) works out the list it goes into: its body paragraphs
    // continue it; quotes, centered lines, headings and sub-items don't.
    const continueList = bodyRuns(built.kinds ?? []).flatMap(([a, z]) => Array.from({ length: z - a }, (_, j) => a + j))
    // One oa.group: one undo step, one frame.
    const commands: Command[] = []
    const [start, end] = ordered(sel)
    if (place.overwrite) commands.push(['select.range', { anchor: start, focus: end }], ['text.delete'])
    if (plan.split) commands.push(caretAt(start.path[0], start.off), ['text.newParagraph'])
    if (plan.newLineAfter !== null) commands.push(caretAt(plan.newLineAfter, END_OF_PARAGRAPH), ['text.newParagraph'])
    commands.push(caretAt(plan.at), [
      'oa.insertDocx',
      {
        data: toBase64(built.bytes),
        name: `oawriter-insert-${++insertCount}.docx`,
        continueList,
        // An empty line below is numbered when the insert is; the caret goes there. With text below,
        // WordCraft leaves the caret in front of it (caretBelow would add a line between).
        ...(plan.replaceLine ? { replaceBlank: true } : plan.belowEmpty ? { caretBelow: blockParaProps('para') } : {}),
        ...(listOf !== null ? { listOf } : {}),
      },
    ])
    // replaceBlank leaves the caret at the insert's end.
    if (plan.replaceLine) commands.push(caretAt(plan.below))
    await execute('oa.group', { label: 'Insert Form Paragraph', commands: commands.map(([id, params]) => ({ id, params: params ?? {} })) })
    return { start: plan.at, paragraphs: built.paragraphs }
  }

  return {
    execute,
    selectedFillin,

    async bodyInfo() {
      const blocks = await inspectBlocks()
      const bookmarks: string[] = []
      for (const b of blocks) for (const o of b.objects ?? []) if (o.type === 'bookmarkStart' && o.name) bookmarks.push(o.name)
      return { bookmarks, texts: blocks.map((b) => b.text ?? '') }
    },

    async outlineInfo() {
      const doc = await (await ready).docInspect()
      const focus = doc.selection?.focus
      // In a table: the table's block.
      const caret = focus?.story === 'body' && focus.path.length > 0 ? focus.path[0] : null
      return {
        texts: doc.blocks.map((b) => b.text ?? ''),
        bookmarks: doc.blocks.map((b) => (b.objects ?? []).flatMap((o) => (o.type === 'bookmarkStart' && o.name ? [o.name] : []))),
        paragraphs: outlineParagraphs(doc.blocks),
        caret,
        under: underNow(doc.selection, doc.blocks),
      }
    },

    insertUnder: () =>
      serial(async () => {
        const sel = await execute<Sel>('document.selection')
        if (!inBody(sel.anchor) || !inBody(sel.focus)) return null
        const { from, before } = await placeOf(sel, await inspectBlocks())
        return before ? from : from - 1
      }),

    insertDocx: (build) => serial(() => insertDocx(build)),

    async nextFillin(back = false, within) {
      // One command in our WordCraft copy: skips other fields, wraps (not within an insert's paragraphs).
      // Within an insert: from its start (the caret is left at its end), so its first fill-in comes first.
      if (within && !back) await execute('caret.set', { pos: { story: 'body', path: [within.from], off: 0 } })
      const r = await execute<{ prompt: string; default: string; paragraph: number }>(
        back ? 'oa.previousFillin' : 'oa.nextFillin',
        within ? { from: within.from, to: within.to } : {},
      ).catch(() => null)
      return r ? { prompt: r.prompt, result: r.default, paragraph: r.paragraph } : null
    },

    async open(bytes, name) {
      await ready
      const before = await execute<OpenDocuments>('view.switchWindows')
      const known = new Set(before.documents.map((d) => d.id))
      // WordCraft copies the bytes; send a copy so the caller's array isn't detached or shared.
      iframe.contentWindow!.postMessage({ type: 'wordcraft:open', name, bytes: bytes.slice() }, location.origin)
      // WordCraft doesn't announce the open: wait for the new document to become the active one.
      const deadline = Date.now() + OPEN_TIMEOUT_MS
      let now: OpenDocuments
      for (;;) {
        now = await execute<OpenDocuments>('view.switchWindows')
        if (now.documents.some((d) => d.active && !known.has(d.id))) break
        if (Date.now() > deadline) throw new Error(`Could not open ${name}`)
        await sleep(50)
      }
      // Each open adds a document; OAWriter edits one, so close the others (their state is autosaved).
      for (const d of now.documents) if (!d.active) await execute('file.closeDocument', { id: d.id, force: true })
      fileName = name
      dirty = false
    },

    async save() {
      await ready
      const bytes = new Promise<Uint8Array>((resolve, reject) => pendingSaves.push({ resolve, reject }))
      try {
        await execute('file.save')
      } catch (e) {
        pendingSaves.pop()?.reject(e)
      }
      return bytes
    },

    async setHeaderProps(props) {
      const selection = await execute<{ anchor: unknown; focus: unknown }>('document.selection')
      await execute('file.properties', { custom: { ...props } })
      await execute('references.updateFields', { all: true })
      // Updating fields can move the caret; put it back where the examiner left it.
      await execute('select.range', { anchor: selection.anchor, focus: selection.focus }).catch(() => {})
    },

    get fileName() {
      return fileName
    },
    get dirty() {
      return dirty
    },
    focus() {
      // The canvas takes the keyboard (focusing just the frame loses the first key press).
      iframe.focus()
      iframe.contentWindow?.focus()
      iframe.contentDocument?.getElementById('wordcraft_canvas')?.focus()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      window.removeEventListener('message', onMessage)
      for (const p of pendingSaves.splice(0)) p.reject(new Error('Editor closed'))
      iframe.remove()
    },
  }
}

/** Trigger a browser download of file bytes (no network involved). */
export function downloadFile(bytes: Uint8Array, fileName: string) {
  const type = /\.pdf$/i.test(fileName)
    ? 'application/pdf'
    : isDocx(fileName)
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/octet-stream'
  const blob = new Blob([bytes as BlobPart], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
