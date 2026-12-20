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
   * body paragraphs continue it. Every insert leaves one empty line below it (numbered when the
   * insert is), and the caret goes there. Returns where it went (null when `build` made nothing).
   */
  insertDocx(build: (taken: string[]) => BuiltInsert | null): Promise<Inserted | null>
  /**
   * Select the next (or previous) FILLIN field, wrapping around (not within `within`'s paragraphs); null
   * when there are none. Typing then replaces it with plain (not bold) text (our WordCraft copy does both).
   */
  nextFillin(back?: boolean, within?: { from: number; to: number }): Promise<Fillin | null>
  /** The FILLIN field the selection is on, if any. */
  selectedFillin(): Promise<Fillin | null>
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

export interface InsertPlan {
  /** First add an empty line after this paragraph (at the end, or in front of a table). */
  newLineAfter: number | null
  /** The paragraph it goes in front of; also its first paragraph once in. */
  at: number
  /** The empty line below it once in, where the caret goes. */
  below: number
}

/**
 * Where an insert at the caret goes. Pure: `blocks` is the body now, `caret` the caret's paragraph.
 * - On the caret's line if it's empty, else in front of the paragraph after it.
 * - At the end, or in front of a table, an empty line is added for it first.
 * - Every insert leaves one empty line below it: the empty line it landed on, pushed down, or else a
 *   new one (WordCraft's caretBelow). Never two.
 */
export function planInsert(blocks: PlanBlock[], caret: number, paragraphs: number): InsertPlan {
  const blank = (n: number) => n < blocks.length && blocks[n].type !== 'table' && (blocks[n].text ?? '') === ''
  const at = blank(caret) ? caret : caret + 1
  const newLine = at >= blocks.length || blocks[at].type === 'table'
  return { newLineAfter: newLine ? at - 1 : null, at, below: at + paragraphs }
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
  const bookmarks = (b: NumBlock | undefined, type: string) =>
    (b?.objects ?? []).flatMap((o) => (o.type === type && o.name?.startsWith('FP_') ? [o.name] : []))
  let j = at - 1
  while (j >= 0 && blocks[j].type !== 'table' && (blocks[j].text ?? '') === '') j--
  if (j < 0 || blocks[j].type === 'table' || blocks[j].list) return null
  // The form paragraph around j: the nearest FP_ bookmark starting at or above it that ends at or below it.
  for (let k = j; k >= 0; k--) {
    for (const name of bookmarks(blocks[k], 'bookmarkStart')) {
      let end = k
      while (end < blocks.length && !bookmarks(blocks[end], 'bookmarkEnd').includes(name)) end++
      if (end < j) continue
      for (let i = k; i <= j; i++) if (blocks[i].list) return i
      return null
    }
  }
  return null
}

export interface Fillin {
  prompt: string
  /** The field's default result, e.g. "[ 1 ]". */
  result: string
  /** Paragraph index of the field. */
  paragraph: number
}

interface Pos {
  story: unknown
  path: number[]
  off: number
}

interface FieldInfo {
  instr: string
  pos: Pos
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
  docInspect(): Promise<{ blocks: InspectBlock[]; selection?: { focus?: Pos } }>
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
  /** An offset past any paragraph's end: caret.set clamps it to the end. */
  const END = 1_000_000_000

  async function insertDocx(build: (taken: string[]) => BuiltInsert | null): Promise<Inserted | null> {
    const sel = await execute<{ focus: Pos }>('document.selection')
    if (sel.focus.story !== 'body' || sel.focus.path.length !== 1) {
      throw new Error('Put the cursor on a line of the document body (not a header, footer or table) to insert.')
    }
    // One reading of the document: the insert is built and placed from it.
    const blocks = await inspectBlocks()
    const taken = blocks.flatMap((b) => (b.objects ?? []).flatMap((o) => (o.type === 'bookmarkStart' && o.name ? [o.name] : [])))
    const built = build(taken)
    if (!built || built.paragraphs === 0) return null
    const plan = planInsert(blocks, sel.focus.path[0] ?? 0, built.paragraphs)
    const listOf = listAnchor(blocks, plan.at)
    // WordCraft (Patent examiner numbering on) works out the list it goes into: its body paragraphs
    // continue it; quotes, centered lines, headings and sub-items don't.
    const continueList = bodyRuns(built.kinds ?? []).flatMap(([a, z]) => Array.from({ length: z - a }, (_, j) => a + j))
    // One oa.group: one undo step, one frame.
    const commands: Command[] = []
    if (plan.newLineAfter !== null) commands.push(caretAt(plan.newLineAfter, END), ['text.newParagraph'])
    commands.push(caretAt(plan.at), [
      'oa.insertDocx',
      {
        data: toBase64(built.bytes),
        name: `oawriter-insert-${++insertCount}.docx`,
        continueList,
        // The empty line below: a plain body line, numbered when the insert is; the caret goes there.
        caretBelow: blockParaProps('para'),
        ...(listOf !== null ? { listOf } : {}),
      },
    ])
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
      }
    },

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
