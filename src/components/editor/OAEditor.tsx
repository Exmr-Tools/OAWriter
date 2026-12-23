import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FormParagraphPanel, type FpInserter } from '@/components/form-paragraphs/FormParagraphPanel'
import { OutlinePanel } from '@/components/outline/OutlinePanel'
import { ClaimsPanel } from '@/components/claims/ClaimsPanel'
import { SidePanel, type SideTab } from '@/components/layout/SidePanel'
import { WelcomeDialog } from '@/components/ui/WelcomeDialog'
import { DocxEditorHost } from '@/editor/DocxEditorHost'
import { EditorContext } from '@/editor/EditorContext'
import { downloadFile, type DocEditor } from '@/editor/docEditor'
import { fragmentBody, fragmentDocx, type FragmentBody } from '@/editor/fpDocx'
import { bookmarkIndex } from '@/editor/fpBookmarks'
import { docStateOf } from '@/components/form-paragraphs/docState'
import { loadFormParagraphs } from '@/data/loadFormParagraphs'
import { fileNameFor, formatAppNumber, getCustomProps } from '@/editor/docProps'
import { PLACEHOLDER_PROPS } from '@/editor/docPropsXml'
import { clearCurrentDoc, loadCurrentDoc } from '@/editor/persist'
import { useAutoSave } from '@/hooks/useAutoSave'
import { LEGACY_STORAGE_KEYS, StorageKey, readWelcomeHidden, writeWelcomeHidden } from '@/constants/storage'

const TEMPLATE_URL = `${import.meta.env.BASE_URL}templates/oa-template.docx`

async function fetchTemplate(): Promise<Uint8Array> {
  const res = await fetch(TEMPLATE_URL)
  if (!res.ok) throw new Error(`Could not load the document template (${res.status})`)
  return new Uint8Array(await res.arrayBuffer())
}

/** A new office action, by the title bar's AIA / Pre-AIA choice (built by `npm run make-template`). */
const newDocumentUrl = (regime: 'aia' | 'fti') => `${import.meta.env.BASE_URL}templates/oa-new-${regime}.docx`

/**
 * A new office action: DETAILED ACTION, Notice of Pre-AIA or AIA Status and 7.03.aia or 7.03.fti
 * (numbered 1), all in the file, and the caret on its last line (numbered 2), ready to type.
 */
async function openNewDocument(editor: DocEditor, regime: 'aia' | 'fti'): Promise<Uint8Array> {
  const res = await fetch(newDocumentUrl(regime))
  if (!res.ok) throw new Error(`Could not load the new office action (${res.status})`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  await editor.open(bytes, 'office-action.docx')
  const { texts } = await editor.bodyInfo()
  await editor.execute('caret.set', { pos: { story: 'body', path: [texts.length - 1], off: 0 } })
  return bytes
}

function readExaminerName(): string {
  try {
    return localStorage.getItem(StorageKey.ExaminerName) || 'Examiner'
  } catch {
    return 'Examiner'
  }
}

/** Header props as shown in the title bar: the template's placeholders read as empty. */
function headerPropsFrom(bytes: Uint8Array) {
  const p = getCustomProps(bytes)
  const clean = (k: keyof typeof PLACEHOLDER_PROPS) => (p[k] && p[k] !== PLACEHOLDER_PROPS[k] ? p[k] : '')
  return { appNum: clean('FormattedApplicationNumber'), artUnit: clean('HeaderArtUnit') }
}


/** The side panel as the examiner left it: Form paragraphs (the default), Outline, Claims, or closed. */
function readSideTab(): SideTab | null {
  try {
    const v = localStorage.getItem(StorageKey.SidePanel)
    return v === 'outline' || v === 'claims' ? v : v === 'none' ? null : 'fp'
  } catch {
    return 'fp'
  }
}

/** Cmd/Ctrl+Z (undo), Shift+Cmd/Ctrl+Z or Ctrl+Y (redo). */
const isUndoKey = (e: KeyboardEvent) =>
  (e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === 'z' || (e.ctrlKey && e.key.toLowerCase() === 'y'))

export function OAEditor() {
  const [editor, setEditor] = useState<DocEditor | null>(null)
  const [sideTab, setSideTabState] = useState<SideTab | null>(readSideTab)
  const setSideTab = useCallback((tab: SideTab | null) => {
    setSideTabState(tab)
    try {
      localStorage.setItem(StorageKey.SidePanel, tab ?? 'none')
    } catch { /* storage blocked */ }
  }, [])
  // Goes up when the document or the caret may have changed: the Outline or Claims tab reads the
  // document again. Only while one of them shows (each reads on opening): otherwise every key would
  // re-render the title bar and the form paragraph panel for nothing.
  const [docVersion, setDocVersion] = useState(0)
  const readsDocument = useRef(false)
  readsDocument.current = sideTab === 'outline' || sideTab === 'claims'
  const bump = useCallback(() => {
    if (readsDocument.current) setDocVersion((v) => v + 1)
  }, [])
  const [regime, setRegime] = useState<'aia' | 'fti'>('aia')
  // A new document's 7.03 follows the title bar's choice when it's made.
  const regimeRef = useRef(regime)
  regimeRef.current = regime
  const [appNum, setAppNum] = useState('')
  const [artUnit, setArtUnit] = useState('')
  const [status, setStatus] = useState<string | null>('Loading…')
  // The welcome dialog, on the first visit. Closing it is remembered, so it shows only once.
  const [welcomeOpen, setWelcomeOpen] = useState(() => !readWelcomeHidden())
  const welcomeOpenRef = useRef(welcomeOpen)
  welcomeOpenRef.current = welcomeOpen
  // The editor's download, for the welcome dialog (only while it shows).
  const [download, setDownload] = useState<{ loaded: number; total: number } | null>(null)
  const onProgress = useCallback((p: { loaded: number; total: number }) => {
    if (welcomeOpenRef.current) setDownload(p)
  }, [])
  const closeWelcome = useCallback(() => {
    writeWelcomeHidden()
    setWelcomeOpen(false)
  }, [])
  // Values last written into (or read from) the document, to skip no-op updates on blur.
  const applied = useRef({ appNum: '', artUnit: '' })
  // Header updates run one at a time.
  const headerQueue = useRef<Promise<void>>(Promise.resolve())
  const titleBarRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const showProps = useCallback((bytes: Uint8Array) => {
    const p = headerPropsFrom(bytes)
    applied.current = p
    setAppNum(p.appNum)
    setArtUnit(p.artUnit)
  }, [])

  // Every stored document: if its header values changed elsewhere (File > Open in the editor, Undo),
  // show them, unless the examiner is typing in the title bar.
  const syncProps = useCallback((bytes: Uint8Array) => {
    if (titleBarRef.current?.contains(document.activeElement)) return
    const p = headerPropsFrom(bytes)
    if (p.appNum !== applied.current.appNum || p.artUnit !== applied.current.artUnit) showProps(bytes)
  }, [showProps])

  const { schedule, saveNow, store, lastSaved, error: saveError } = useAutoSave(editor, syncProps)

  const openBytes = useCallback(async (ed: DocEditor, bytes: Uint8Array, name: string) => {
    await ed.open(bytes, name)
    showProps(bytes)
    bump()
  }, [showProps, bump])

  const openNew = useCallback(async (ed: DocEditor) => {
    showProps(await openNewDocument(ed, regimeRef.current))
    bump()
    // Not while the welcome dialog is open: it keeps the keyboard until it's closed.
    if (!welcomeOpenRef.current) ed.focus()
  }, [showProps, bump])

  // First mount: restore the autosaved document, else start from the template.
  useEffect(() => {
    if (!editor) return
    let cancelled = false
    ;(async () => {
      try {
        for (const k of LEGACY_STORAGE_KEYS) localStorage.removeItem(k)
      } catch { /* storage blocked */ }
      try {
        const stored = await loadCurrentDoc()
        if (cancelled) return
        if (stored) await openBytes(editor, stored.bytes, stored.name)
        else await openNew(editor)
        if (!cancelled) setStatus(null)
      } catch (e) {
        if (!cancelled) setStatus(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editor, openBytes, openNew])

  const report = useCallback((e: unknown) => setStatus(e instanceof Error ? e.message : String(e)), [])

  // ── Fill-ins: F9 / Shift+F9 select the next / previous FILLIN field. ──
  const handleF9 = useCallback(async (back: boolean) => {
    if (!editor) return
    try {
      await editor.nextFillin(back)
      editor.focus()
      bump()
    } catch (e) {
      report(e)
    }
  }, [editor, report, bump])

  // F9 pressed in OAWriter's own UI (the editor iframe reports its F9 through onF9).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F9' || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      if (!e.repeat) void handleF9(e.shiftKey)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleF9])

  // Cmd/Ctrl+Z outside a text field: Safari's Edit › Undo would reopen a closed tab ("Undo Close Tab").
  // Text fields (search, Application No., …) keep their own undo. The editor iframe does the same (oa-host.js).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isUndoKey(e)) return
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── Form paragraph insertion ──
  const templateRef = useRef<Promise<Uint8Array> | null>(null)
  const inserter = useMemo<FpInserter | undefined>(() => {
    if (!editor) return undefined
    const getTemplate = () => (templateRef.current ??= fetchTemplate().catch((e) => {
      templateRef.current = null
      throw e
    }))
    let index: Promise<Map<string, string>> | null = null
    return {
      async read() {
        index ??= loadFormParagraphs().then((i) => bookmarkIndex(i.byId.keys()))
        const info = await editor.outlineInfo()
        // The section an insert now would land in: at the start of a line, the one of the line above;
        // with a fill-in selected, its form paragraph's. Asked again only when this reading can't tell:
        // the panel's buttons change once this is in, so it has to be quick.
        const caret = info.under === 'ask' ? await editor.insertUnder() : (info.under ?? null)
        return docStateOf({ ...info, caret }, await index)
      },
      async insert(items, focus = 0) {
        try {
          const template = await getTemplate()
          let body: FragmentBody | null = null
          const placed = await editor.insertDocx((taken) => {
            body = fragmentBody(items, taken)
            if (body.paragraphs.length === 0) return null
            return { bytes: fragmentDocx(template, body), paragraphs: body.paragraphs.length, kinds: body.kinds }
          })
          // Ready to type: the first fill-in of the paragraph the examiner chose (items[focus]), else
          // the insert's first.
          const b = body as FragmentBody | null
          if (placed && b?.hasFields) {
            const item = items[focus]
            const [from, to] = b.ranges[focus] ?? [0, 0]
            const own = item?.kind === 'fp' && item.paragraph.fields.length > 0 && to > from
            await editor.nextFillin(false, own ? { from: placed.start + from, to: placed.start + to } : { from: placed.start, to: placed.start + placed.paragraphs })
          }
          editor.focus()
        } catch (e) {
          report(e)
        } finally {
          bump()
        }
      },
    }
  }, [editor, report, bump])

  /** Write the title bar's app number / art unit into the document's header properties. */
  const applyHeaderProps = () => {
    if (!editor) return
    const num = formatAppNumber(appNum)
    const unit = artUnit.trim()
    if (num !== appNum) setAppNum(num)
    if (num === applied.current.appNum && unit === applied.current.artUnit) return
    applied.current = { appNum: num, artUnit: unit }
    headerQueue.current = headerQueue.current
      .then(() =>
        editor.setHeaderProps({
          FormattedApplicationNumber: num || PLACEHOLDER_PROPS.FormattedApplicationNumber,
          HeaderArtUnit: unit || PLACEHOLDER_PROPS.HeaderArtUnit,
        }),
      )
      .then(() => saveNow())
      .catch(report)
  }

  const handleNew = async () => {
    if (!editor) return
    if (!confirm('Start a new document from the template? The current document will be replaced. Download it first if you need it.')) return
    try {
      await clearCurrentDoc()
      await openNew(editor)
      await saveNow()
    } catch (e) {
      report(e)
    }
  }

  const handleOpenFile = async (file: File | undefined) => {
    if (!editor || !file) return
    try {
      await openBytes(editor, new Uint8Array(await file.arrayBuffer()), file.name)
      await saveNow()
    } catch (e) {
      report(e)
    }
  }

  const handleDownload = async () => {
    if (!editor) return
    try {
      const bytes = await editor.save()
      await store(bytes, editor.fileName)
      downloadFile(bytes, appNum ? fileNameFor(appNum) : editor.fileName)
    } catch (e) {
      report(e)
    }
  }

  const commitOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur()
  }

  return (
    <EditorContext.Provider value={editor}>
      <div className="flex h-screen flex-col overflow-hidden">
        {/* Title bar */}
        <div ref={titleBarRef} className="oa-ui flex shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-4 py-1.5">
          <div className="flex items-center gap-1">
            {(['aia', 'fti'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setRegime(r)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  regime === r ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {r === 'aia' ? 'AIA' : 'Pre-AIA (FTI)'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleNew()}
            disabled={!editor}
            className="rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            New from template
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!editor}
            className="rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Open .docx…
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            data-testid="open-docx"
            onChange={(e) => {
              void handleOpenFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!editor}
            className="rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Download .docx
          </button>

          {/* Applied when focus leaves the pair, so moving between the two boxes doesn't reopen the document. */}
          <div
            className="mx-auto flex items-center gap-2 text-xs text-gray-600"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) applyHeaderProps()
            }}
          >
            <label className="flex items-center gap-1">
              Application
              <input
                type="text"
                value={appNum}
                onChange={(e) => setAppNum(e.target.value)}
                onKeyDown={commitOnEnter}
                placeholder="XX/XXX,XXX"
                aria-label="Application number"
                className="w-28 rounded border border-gray-300 px-1.5 py-0.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1">
              Art Unit
              <input
                type="text"
                value={artUnit}
                onChange={(e) => setArtUnit(e.target.value)}
                onKeyDown={commitOnEnter}
                placeholder="XXXX"
                aria-label="Art unit"
                className="w-16 rounded border border-gray-300 px-1.5 py-0.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>

          <span className="text-xs text-gray-400" role="status" data-testid="doc-status">
            {status ?? (saveError ? `Autosave failed: ${saveError}` : lastSaved ? `Saved in browser ${lastSaved.toLocaleTimeString()}` : '')}
          </span>
          {/* The side panel's tabs: click the one showing to close the panel. */}
          {(['fp', 'outline', 'claims'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSideTab(sideTab === t ? null : t)}
              className={`rounded px-2 py-0.5 text-xs hover:bg-gray-100 ${sideTab === t ? 'bg-gray-100 text-gray-900' : 'text-gray-600'}`}
              aria-pressed={sideTab === t}
            >
              {{ fp: 'Form paragraphs', outline: 'Outline', claims: 'Claims' }[t]}
            </button>
          ))}
        </div>

        {/* Main area: engine (ribbon + pages) + side panel (form paragraphs or outline) */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <DocxEditorHost
            className="min-w-0 flex-1"
            author={readExaminerName()}
            onReady={setEditor}
            onDirty={(dirty) => {
              if (dirty) schedule()
              bump()
            }}
            onSaved={(bytes, name) => void store(bytes, name)}
            onDownload={(bytes, name) => downloadFile(bytes, /\.docx$/i.test(name) && appNum ? fileNameFor(appNum) : name)}
            onError={report}
            onF9={(back) => void handleF9(back)}
            onActivity={bump}
            onProgress={onProgress}
          />
          <SidePanel
            tab={sideTab}
            onTab={setSideTab}
            formParagraphs={<FormParagraphPanel regime={regime} inserter={inserter} />}
            outline={<OutlinePanel editor={editor} version={docVersion} />}
            claims={<ClaimsPanel editor={editor} version={docVersion} />}
          />
        </div>
      </div>
      <WelcomeDialog open={welcomeOpen} status={status} download={download} onClose={closeWelcome} />
    </EditorContext.Provider>
  )
}
