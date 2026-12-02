import { useState, useRef, useEffect, useCallback } from 'react'
import { isField, type FormParagraph } from '@/types/formParagraph'
import type { InsertItem } from '@/editor/fpDocx'
import { useFormParagraphs } from './useFormParagraphs'
import { CATEGORIES, type CatNode } from './categories'
import { CATEGORIES_AIA } from './categories-aia'
import { ALPHABETICAL } from './alphabetical'
import { SUBJECT } from './subject'

interface PendingInsert {
  paragraph: FormParagraph
  missingHeaders: string[]      // prerequisite FP ids not yet in the document
  missingChoices: string[]      // "either … or …" prerequisite notes with none of their FPs present
  missingHeading?: string       // parent section heading label not yet in doc
}

// ─── Panel root ───────────────────────────────────────────────────────────────

/** What's already in the document, for the prerequisite check. */
export interface DocSnapshot {
  /** A form paragraph with this id (or id prefix, e.g. "7.03" for 7.03.aia) is in the document. */
  hasFp(id: string): boolean
  /** A paragraph with exactly this text (a section heading) is in the document. */
  hasHeading(label: string): boolean
}

/** What the panel needs from the document editor to insert form paragraphs. */
export interface FpInserter {
  snapshot(): Promise<DocSnapshot>
  /** Insert these, in order, at the cursor (one undo step). */
  insert(items: InsertItem[]): Promise<void>
}

interface FormParagraphPanelProps {
  regime: 'aia' | 'fti'
  /** Absent until the docx editor supports insertion: the panel is then browse-only. */
  inserter?: FpInserter
}

export function FormParagraphPanel({ regime, inserter }: FormParagraphPanelProps) {
  const { index, error, tree, searchQuery, setSearchQuery, selectedParagraph, setSelectedParagraph } =
    useFormParagraphs()

  const [tab, setTab] = useState<'chapters' | 'categories' | 'alphabetical' | 'subject'>('chapters')
  const [pendingInsert, setPendingInsert] = useState<PendingInsert | null>(null)
  const [selectedHeading, setSelectedHeading] = useState<{ id: string; label: string } | null>(null)
  const [selectedParagraphHeading, setSelectedParagraphHeading] = useState<string | undefined>()

  const MIN_WIDTH = 200
  const MAX_WIDTH = 600
  const [panelWidth, setPanelWidth] = useState(320)
  const dragStartX = useRef<number>(0)
  const dragStartWidth = useRef<number>(320)

  const onResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartX.current = e.clientX
    dragStartWidth.current = panelWidth
  }, [panelWidth])

  const onResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return
    const delta = dragStartX.current - e.clientX
    setPanelWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, dragStartWidth.current + delta)))
  }, [])

  const [busy, setBusy] = useState(false)
  // Completed inserts (exposed as data-inserts, so tests can wait for one to finish).
  const [inserts, setInserts] = useState(0)

  const run = async (items: InsertItem[]) => {
    if (!inserter || busy) return
    setBusy(true)
    try {
      await inserter.insert(items)
    } finally {
      setBusy(false)
      setInserts((n) => n + 1)
    }
  }

  const handleInsert = async (paragraph: FormParagraph, parentHeading?: string) => {
    if (!inserter || busy) return
    const doc = await inserter.snapshot()
    const required = paragraph.prerequisites.filter((r) => !r.alternatives)
    const missingHeaders = [...new Set(required.flatMap((r) => r.ids))].filter((id) => !doc.hasFp(id))
    const missingChoices = paragraph.prerequisites
      .filter((r) => r.alternatives && !r.ids.some((id) => doc.hasFp(id)))
      .map((r) => r.note)
    const missingHeading = parentHeading && !doc.hasHeading(parentHeading) ? parentHeading : undefined
    if (missingHeaders.length > 0 || missingChoices.length > 0 || missingHeading) {
      setPendingInsert({ paragraph, missingHeaders, missingChoices, missingHeading })
      return
    }
    await run([{ kind: 'fp', paragraph }])
  }

  const handleInsertHeading = (label: string) => run([{ kind: 'heading', label }])

  const handleInsertAll = async () => {
    if (!pendingInsert) return
    const items: InsertItem[] = []
    if (pendingInsert.missingHeading) items.push({ kind: 'heading', label: pendingInsert.missingHeading })
    for (const id of pendingInsert.missingHeaders) {
      const headerFP = index?.byId.get(id)
      if (headerFP) items.push({ kind: 'fp', paragraph: headerFP })
    }
    items.push({ kind: 'fp', paragraph: pendingInsert.paragraph })
    setPendingInsert(null)
    await run(items)
  }

  const handleInsertAnyway = async () => {
    if (!pendingInsert) return
    const paragraph = pendingInsert.paragraph
    setPendingInsert(null)
    await run([{ kind: 'fp', paragraph }])
  }

  const actions: NodeActions = {
    selectedId: selectedParagraph?.id ?? null,
    selectedHeadingId: selectedHeading?.id ?? null,
    onSelect: (p, parentHeading) => {
      setSelectedParagraph(p)
      setSelectedParagraphHeading(p ? parentHeading : undefined)
      if (p) setSelectedHeading(null)
    },
    onSelectHeading: (id, label) => {
      setSelectedHeading({ id, label })
      setSelectedParagraph(null)
      setSelectedParagraphHeading(undefined)
    },
    onInsert: (p, heading) => void handleInsert(p, heading),
    onInsertHeading: (label) => void handleInsertHeading(label),
    byId: index?.byId ?? new Map(),
    sourceDate: index?.source.lastModified.split(' ')[0] ?? '',
  }

  return (
    <>
      <div
        className="oa-ui relative flex h-full shrink-0 flex-col border-l border-gray-200 bg-white"
        style={{ fontFamily: 'Arial, Helvetica, sans-serif', width: panelWidth }}
        data-testid="fp-panel"
        data-inserts={inserts}
        // Keep the document's selection when clicking in the panel.
        onMouseDown={(e) => e.preventDefault()}
      >
        {/* Resize handle — drag left edge to resize panel */}
        <div
          className="absolute inset-y-0 left-0 z-10 w-1 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
        />

        {/* Header */}
        <div className="border-b border-gray-200 px-3 py-2">
          <h2 className="text-sm font-normal text-gray-800">Form Paragraphs</h2>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200">
          {(['chapters', 'categories', 'alphabetical', 'subject'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`flex-1 py-1 text-xs font-medium capitalize transition-colors ${
                tab === t
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Search — chapters only for now */}
        {tab === 'chapters' && (
          <div className="border-b border-gray-200 px-3 py-2">
            <input
              type="search"
              placeholder="Search…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
              aria-label="Search form paragraphs"
            />
          </div>
        )}

        {/* Tree */}
        <div className="flex-1 overflow-y-auto">
          {!index ? (
            <p className="px-3 py-4 text-sm text-gray-500" role="status">
              {error ? `Could not load form paragraphs: ${error}` : 'Loading form paragraphs…'}
            </p>
          ) : tab === 'chapters' ? (
            tree.length === 0 ? (
              <p className="px-3 py-4 text-sm text-gray-500">No paragraphs match.</p>
            ) : (
              <ul className="tree-view">
                {tree.map((chapterNode) => (
                  <ChapterSection
                    key={chapterNode.id}
                    node={chapterNode}
                    isSearching={searchQuery.length > 0}
                    {...actions}
                  />
                ))}
              </ul>
            )
          ) : (
            <ul className="tree-view">
              {(tab === 'categories'
                ? (regime === 'aia' ? CATEGORIES_AIA : CATEGORIES)
                : tab === 'alphabetical'
                ? ALPHABETICAL
                : SUBJECT
              ).map((cat) => (
                <CatSectionRoot key={cat.id} node={cat} {...actions} />
              ))}
            </ul>
          )}
        </div>

        {/* Preview of the selected paragraph, with its brackets and their prompts */}
        {selectedParagraph && <FpPreview fp={selectedParagraph} />}

        {/* Examiner note */}
        {selectedParagraph && selectedParagraph.examinerNote.length > 0 && (
          <div className="max-h-48 overflow-y-auto border-t border-yellow-200 bg-yellow-50 px-3 py-2">
            <p className="mb-1 text-xs font-normal text-yellow-800">Examiner Note</p>
            <p className="whitespace-pre-line text-xs leading-relaxed text-yellow-900">
              {selectedParagraph.examinerNote.join('\n')}
            </p>
          </div>
        )}

        {/* Bottom insert button */}
        <div className="border-t border-gray-200 px-3 py-2">
          <button
            type="button"
            disabled={!inserter || busy || (!selectedParagraph && !selectedHeading)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (selectedParagraph) void handleInsert(selectedParagraph, selectedParagraphHeading)
              else if (selectedHeading) void handleInsertHeading(selectedHeading.label)
            }}
            className="w-full rounded bg-blue-600 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
          >
            {!inserter
              ? 'Loading editor…'
              : busy
              ? 'Inserting…'
              : selectedParagraph
              ? `Insert ${toDisplayNum(selectedParagraph.id)}`
              : selectedHeading
              ? 'Insert heading'
              : 'Select a paragraph or heading'}
          </button>
        </div>
      </div>

      {pendingInsert && (() => {
        const resolvedFPs = pendingInsert.missingHeaders.map(
          (id) => index?.byId.get(id) ?? { id, title: 'Not in the current MPEP' },
        )
        const hasMultiple =
          resolvedFPs.length + pendingInsert.missingChoices.length + (pendingInsert.missingHeading ? 1 : 0) > 1
        return (
          <div
            className="oa-ui fixed inset-0 z-50 flex items-center justify-center bg-black/40"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
              <h2 className="mb-2 text-base font-semibold text-gray-900">
                {hasMultiple ? 'Prerequisites missing' : 'Prerequisite missing'}
              </h2>
              <p className="mb-3 text-sm text-gray-600">
                Before inserting{' '}
                <strong>¶ {pendingInsert.paragraph.id}</strong>{' '}
                ("{pendingInsert.paragraph.title}"), add{' '}
                {hasMultiple ? 'these' : 'this'} to your document first:
              </p>
              <ul className="mb-4 space-y-1">
                {pendingInsert.missingHeading && (
                  <li className="text-sm">
                    Section heading: <strong>"{pendingInsert.missingHeading}"</strong>
                  </li>
                )}
                {resolvedFPs.map((fp) => (
                  <li key={fp.id} className="text-sm">
                    <strong>¶ {fp.id}</strong> — {fp.title}
                  </li>
                ))}
                {pendingInsert.missingChoices.map((note) => (
                  <li key={note} className="text-sm text-gray-700">
                    One of: <em>{note}</em>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleInsertAll()}
                  className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Insert {hasMultiple ? 'all' : 'it'} + ¶ {pendingInsert.paragraph.id}
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleInsertAnyway()}
                  className="rounded border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Insert ¶ {pendingInsert.paragraph.id} only
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setPendingInsert(null)}
                  className="rounded px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </>
  )
}

// ─── Shared types ─────────────────────────────────────────────────────────────

interface NodeActions {
  selectedId: string | null
  selectedHeadingId: string | null
  onSelect: (p: FormParagraph | null, parentHeading?: string) => void
  onSelectHeading: (id: string, label: string) => void
  onInsert: (p: FormParagraph, parentHeading?: string) => void
  onInsertHeading: (label: string) => void
  /** Loaded form paragraphs by id (empty while loading). */
  byId: Map<string, FormParagraph>
  /** "03/09/2026": when the MPEP page the data came from was last modified. */
  sourceDate: string
}

// ─── Tree components ──────────────────────────────────────────────────────────

import type { TreeNode } from './buildTree'

// ─── Chapters tab ─────────────────────────────────────────────────────────────

function ChapterSection({
  node,
  isSearching,
  ...actions
}: { node: TreeNode; isSearching: boolean } & NodeActions) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    const el = detailsRef.current
    if (!el) return
    if (isSearching) {
      wasOpenRef.current = el.open
      el.open = true
    } else {
      el.open = wasOpenRef.current
    }
  }, [isSearching])

  return (
    <li>
      <details ref={detailsRef}>
        <summary className="text-xs font-semibold uppercase tracking-wide text-gray-700">
          Chapter {node.number}
        </summary>
        <ul>
          {node.children.map((child) => (
            <ChapterFpNode
              key={child.id}
              node={child}
              isSearching={isSearching}
              {...actions}
            />
          ))}
        </ul>
      </details>
    </li>
  )
}

function ChapterFpNode({
  node,
  isSearching,
  ...actions
}: { node: TreeNode; isSearching: boolean } & NodeActions) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const wasOpenRef = useRef(false)
  const hasChildren = node.children.length > 0
  const fp = node.paragraph!
  const isSelected = actions.selectedId === fp.id

  useEffect(() => {
    if (!hasChildren) return
    const el = detailsRef.current
    if (!el) return
    if (isSearching) {
      wasOpenRef.current = el.open
      el.open = true
    } else {
      el.open = wasOpenRef.current
    }
  }, [isSearching, hasChildren])

  if (!hasChildren) {
    return (
      <li
        className={isSelected ? 'fp-selected' : undefined}
        onClick={() => actions.onSelect(isSelected ? null : fp)}
        onDoubleClick={() => { actions.onSelect(fp); actions.onInsert(fp) }}
        style={{ cursor: 'pointer' }}
      >
        <FpLabel fp={fp} />
      </li>
    )
  }

  return (
    <li>
      <details ref={detailsRef}>
        <summary
          className={isSelected ? 'fp-selected' : undefined}
          onClick={() => actions.onSelect(isSelected ? null : fp)}
          onDoubleClick={(e) => {
            e.preventDefault()
            actions.onSelect(fp)
            actions.onInsert(fp)
          }}
        >
          <FpLabel fp={fp} />
        </summary>
        <ul>
          {node.children.map((child) => (
            <ChapterFpNode
              key={child.id}
              node={child}
              isSearching={isSearching}
              {...actions}
            />
          ))}
        </ul>
      </details>
    </li>
  )
}

// ─── Categories / Alphabetical / Subject tabs ─────────────────────────────────

function CatSectionRoot({ node, ...actions }: { node: CatNode } & NodeActions) {
  const hasChildren = (node.children?.length ?? 0) > 0
  const isSelectedHeading = node.isHeading && actions.selectedHeadingId === node.id
  const insertLabel = node.headingLabel ?? node.label!

  return (
    <li>
      <details>
        <summary
          className={isSelectedHeading ? 'fp-selected text-xs font-medium' : 'text-xs font-medium text-gray-700'}
          onMouseDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (node.isHeading) actions.onSelectHeading(node.id, insertLabel)
          }}
          onDoubleClick={(e) => {
            e.preventDefault()
            if (node.isHeading) actions.onInsertHeading(insertLabel)
          }}
        >
          {node.label}
        </summary>
        <ul>
          {hasChildren
            ? node.children!.map((child) => (
                <CatNodeRenderer
                  key={child.id}
                  node={child}
                  parentHeading={undefined}
                  {...actions}
                />
              ))
            : <li className="text-xs italic text-gray-400">No paragraphs assigned yet.</li>
          }
        </ul>
      </details>
    </li>
  )
}

function CatNodeRenderer({
  node,
  parentHeading,
  ...actions
}: { node: CatNode; parentHeading?: string } & NodeActions) {
  const hasChildren = (node.children?.length ?? 0) > 0
  const fp = node.fpId ? actions.byId.get(node.fpId) : undefined
  const childHeading = node.isHeading ? node.label : parentHeading
  const isSelectedHeading = node.isHeading && actions.selectedHeadingId === node.id

  // FP leaf (no children)
  if (fp && !hasChildren) {
    const isSelected = actions.selectedId === fp.id
    return (
      <li
        className={isSelected ? 'fp-selected' : undefined}
        onClick={() => actions.onSelect(isSelected ? null : fp, parentHeading)}
        onDoubleClick={() => { actions.onSelect(fp, parentHeading); actions.onInsert(fp, parentHeading) }}
        style={{ cursor: 'pointer' }}
      >
        <FpLabel fp={fp} />
      </li>
    )
  }

  // FP node WITH children
  if (fp && hasChildren) {
    const isSelected = actions.selectedId === fp.id
    return (
      <li>
        <details>
          <summary
            className={isSelected ? 'fp-selected' : undefined}
            onClick={() => actions.onSelect(isSelected ? null : fp, parentHeading)}
            onDoubleClick={(e) => {
              e.preventDefault()
              actions.onSelect(fp, parentHeading)
              actions.onInsert(fp, parentHeading)
            }}
          >
            <FpLabel fp={fp} />
          </summary>
          <ul>
            {node.children!.map((child) => (
              <CatNodeRenderer
                key={child.id}
                node={child}
                parentHeading={childHeading}
                {...actions}
              />
            ))}
          </ul>
        </details>
      </li>
    )
  }

  // FP id the current MPEP no longer has (retired form paragraphs): shown, not selectable
  if (node.fpId && !fp) {
    const label = (
      <span
        className="text-xs text-gray-400 line-through decoration-gray-300"
        title={`Not in the current MPEP (form paragraph chapter last modified ${actions.sourceDate})`}
      >
        {toDisplayNum(node.fpId)}
      </span>
    )
    if (!hasChildren) return <li aria-disabled="true">{label}</li>
    return (
      <li>
        <details>
          <summary aria-disabled="true">{label}</summary>
          <ul>
            {node.children!.map((child) => (
              <CatNodeRenderer key={child.id} node={child} parentHeading={childHeading} {...actions} />
            ))}
          </ul>
        </details>
      </li>
    )
  }

  // Section header with children
  if (hasChildren) {
    return (
      <li>
        <details>
          <summary
            className={isSelectedHeading ? 'fp-selected' : undefined}
            onClick={() => { if (node.isHeading) actions.onSelectHeading(node.id, node.label!) }}
            onDoubleClick={(e) => {
              e.preventDefault()
              if (node.isHeading) actions.onInsertHeading(node.label!)
            }}
          >
            <span className={`text-xs ${node.isHeading ? 'font-medium text-gray-800' : 'text-gray-600'}`}>
              {node.label}
            </span>
          </summary>
          <ul>
            {node.children!.map((child) => (
              <CatNodeRenderer
                key={child.id}
                node={child}
                parentHeading={childHeading}
                {...actions}
              />
            ))}
          </ul>
        </details>
      </li>
    )
  }

  // Leaf section label (no children, no FP)
  return (
    <li
      className={isSelectedHeading ? 'fp-selected' : undefined}
      style={node.isHeading ? { cursor: 'pointer' } : undefined}
      onClick={() => { if (node.isHeading) actions.onSelectHeading(node.id, node.label!) }}
      onDoubleClick={() => { if (node.isHeading) actions.onInsertHeading(node.label!) }}
    >
      <span className={`text-xs ${node.isHeading ? 'font-medium text-gray-800' : 'italic text-gray-400'}`}>
        {node.label}
      </span>
    </li>
  )
}

// ─── FP label ─────────────────────────────────────────────────────────────────

function toDisplayNum(num: string): string {
  const parts = num.split('.')
  if (parts[0].length === 1) parts[0] = '0' + parts[0]
  return parts.join('-')
}

function FpLabel({ fp }: { fp: FormParagraph }) {
  return (
    <span className="text-xs">
      {fp.title}{' '}
      <span className="opacity-60">({toDisplayNum(fp.id)})</span>
    </span>
  )
}

// ─── Preview ──────────────────────────────────────────────────────────────────

/** The paragraph's text as it will be inserted, brackets shown as chips with their FILLIN prompts. */
function FpPreview({ fp }: { fp: FormParagraph }) {
  const prompt = new Map(fp.fields.map((f) => [f.n, f]))
  return (
    <div className="max-h-56 overflow-y-auto border-t border-gray-200 px-3 py-2" data-testid="fp-preview">
      <p className="mb-1 text-xs text-gray-500">
        Preview <span className="opacity-70">(¶ {toDisplayNum(fp.id)})</span>
      </p>
      <div className="space-y-1.5 font-serif text-xs leading-relaxed text-gray-900">
        {fp.blocks.map((b, i) => (
          <p
            key={i}
            className={b.kind === 'quote' ? 'mx-4' : b.kind === 'center' ? 'text-center' : undefined}
            style={b.indentPt ? { marginLeft: `${b.indentPt}pt` } : undefined}
          >
            {b.runs.map((r, j) =>
              isField(r) ? (
                <span
                  key={j}
                  data-testid="fp-field"
                  title={prompt.get(r.field)?.prompt}
                  className={`rounded px-0.5 font-sans font-semibold ${
                    prompt.get(r.field)?.fromNote ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  [{r.field}]
                </span>
              ) : (
                <span
                  key={j}
                  className={[r.italic && 'italic', r.underline && 'underline'].filter(Boolean).join(' ') || undefined}
                >
                  {r.sup ? <sup>{r.text}</sup> : r.text}
                </span>
              ),
            )}
          </p>
        ))}
      </div>
      {fp.fields.length > 0 && (
        <ol className="mt-2 list-none space-y-0.5 text-[11px] text-gray-600">
          {fp.fields.map((f) => (
            <li key={f.n}>
              <strong>[{f.n}]</strong> {f.prompt}
              {!f.fromNote && <span className="text-gray-400"> (no examiner note for this bracket)</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
