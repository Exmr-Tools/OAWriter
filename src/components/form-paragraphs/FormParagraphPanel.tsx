import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import type { FormParagraph } from '@/types/formParagraph'
import type { InsertItem } from '@/editor/fpDocx'
import { FpText } from './FpText'
import { toDisplayNum } from './fpNumber'
import { RequirementsCard } from './RequirementsCard'
import { GENERAL_SCOPE, hasRequirementsInScope, planRequirements } from './requirementsPlan'
import { isSection, sectionHeadingFor } from './sectionHeading'
import type { DocState } from './docState'
import { useFormParagraphs } from './useFormParagraphs'
import { CATEGORIES, type CatNode } from './categories'
import { CATEGORIES_AIA } from './categories-aia'
import { ALPHABETICAL } from './alphabetical'
import { SUBJECT } from './subject'

// ─── Panel root ───────────────────────────────────────────────────────────────

/**
 * What the panel needs from the document editor to insert form paragraphs. Insert puts the items in at
 * the caret, in order, as one undo step, and leaves the cursor on the first fill-in of items[focus].
 * Read says which form paragraphs the document holds and which section the cursor is in (for "Insert
 * with required paragraphs": RequirementsCard).
 */
export interface FpInserter {
  insert(items: InsertItem[], focus?: number): Promise<void>
  read(): Promise<DocState>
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
  const [selectedHeading, setSelectedHeading] = useState<{ id: string; label: string } | null>(null)

  const [busy, setBusy] = useState(false)
  // Completed inserts (exposed as data-inserts, so tests can wait for one to finish).
  const [inserts, setInserts] = useState(0)

  // The document as last read (form paragraphs in it, the cursor's section), for in-scope paragraphs.
  const [doc, setDoc] = useState<DocState | null>(null)
  const refresh = useCallback(async () => {
    if (!inserter) return null
    try {
      const d = await inserter.read()
      setDoc(d)
      return d
    } catch {
      return null
    }
  }, [inserter])
  const [card, setCard] = useState<FormParagraph | null>(null)

  const run = async (items: InsertItem[], focus = 0) => {
    if (!inserter || busy) return
    setBusy(true)
    try {
      await inserter.insert(items, focus)
    } finally {
      setBusy(false)
      setInserts((n) => n + 1)
      setCard(null)
      void refresh()
    }
  }

  const handleInsert = (paragraph: FormParagraph) => run([{ kind: 'fp', paragraph }])
  const handleInsertHeading = (label: string) => run([{ kind: 'heading', label }])

  // "Insert with required paragraphs" is offered when something would go in by default with the
  // selected paragraph: a required paragraph, or its section heading (the cursor isn't in that section).
  // In scope: a General Office Action paragraph with requirements, or one under a section heading (7.29.01
  // under "Claim objections"), which the card can put in with it.
  const inScope =
    !!selectedParagraph &&
    (hasRequirementsInScope(selectedParagraph) || (GENERAL_SCOPE.has(selectedParagraph.id) && sectionHeadingFor(selectedParagraph.id, regime) !== null))
  useEffect(() => {
    setCard(null)
    if (inScope) void refresh()
  }, [selectedParagraph, inScope, refresh])
  const headingFor = useCallback(
    (p: FormParagraph, d: DocState) => {
      const h = sectionHeadingFor(p.id, regime)
      return h && !isSection(d.section, h) ? h : null
    },
    [regime],
  )
  // What the left button puts in besides the paragraph: required paragraphs (and maybe the heading), or
  // only the heading; null when nothing (one Insert button).
  const withRequired = useMemo((): 'required' | 'heading' | null => {
    if (!inScope || !doc || !index || !selectedParagraph) return null
    const plan = planRequirements({ paragraph: selectedParagraph, byId: index.byId, has: (id) => doc.fps.has(id) })
    if (plan.insert.length > 1) return 'required'
    return headingFor(selectedParagraph, doc) ? 'heading' : null
  }, [inScope, doc, index, selectedParagraph, headingFor])
  const openCard = async () => {
    if (!selectedParagraph) return
    await refresh()
    setCard(selectedParagraph)
  }

  const actions: NodeActions = {
    selectedId: selectedParagraph?.id ?? null,
    selectedHeadingId: selectedHeading?.id ?? null,
    onSelect: (p) => {
      setSelectedParagraph(p)
      if (p) setSelectedHeading(null)
    },
    onSelectHeading: (id, label) => {
      setSelectedHeading({ id, label })
      setSelectedParagraph(null)
    },
    onInsert: (p) => void handleInsert(p),
    onInsertHeading: (label) => void handleInsertHeading(label),
    byId: index?.byId ?? new Map(),
    sourceDate: index?.source.lastModified.split(' ')[0] ?? '',
  }

  return (
    <>
      {/* In the side panel (SidePanel), which has the title and the resize handle. */}
      <div
        className="flex h-full min-h-0 flex-col"
        data-testid="fp-panel"
        data-inserts={inserts}
        // Keep the document's selection when clicking in the panel.
        onMouseDown={(e) => e.preventDefault()}
        // Coming back from the document: read it again (it may have changed), for the insert buttons.
        onPointerEnter={() => {
          if (inScope && !card) void refresh()
        }}
        style={{ position: 'relative' }}
      >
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

        {/* Bottom insert button(s) */}
        <div className="border-t border-gray-200 px-3 py-2">
          {withRequired && selectedParagraph && inserter ? (
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="fp-insert-with"
                disabled={busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void openCard()}
                className="min-w-0 flex-1 truncate rounded bg-blue-600 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
              >
                {withRequired === 'required' ? 'Insert with required paragraphs' : `Insert heading and ¶ ${toDisplayNum(selectedParagraph.id)}`}
              </button>
              <button
                type="button"
                data-testid="fp-insert-only"
                disabled={busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleInsert(selectedParagraph)}
                className="min-w-0 flex-1 truncate rounded border border-gray-300 bg-white py-1.5 text-xs text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400"
              >
                {busy ? 'Inserting…' : `Insert ¶ ${toDisplayNum(selectedParagraph.id)} only`}
              </button>
            </div>
          ) : (
          <button
            type="button"
            disabled={!inserter || busy || (!selectedParagraph && !selectedHeading)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (selectedParagraph) void handleInsert(selectedParagraph)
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
          )}
        </div>

        {card && index && doc && (
          <RequirementsCard
            key={card.id}
            paragraph={card}
            byId={index.byId}
            doc={doc}
            heading={headingFor(card, doc)}
            busy={busy}
            onInsert={(items, focus) => void run(items, focus)}
            onCancel={() => setCard(null)}
          />
        )}
      </div>

    </>
  )
}

// ─── Shared types ─────────────────────────────────────────────────────────────

interface NodeActions {
  selectedId: string | null
  selectedHeadingId: string | null
  onSelect: (p: FormParagraph | null) => void
  onSelectHeading: (id: string, label: string) => void
  onInsert: (p: FormParagraph) => void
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
  ...actions
}: { node: CatNode } & NodeActions) {
  const hasChildren = (node.children?.length ?? 0) > 0
  const fp = node.fpId ? actions.byId.get(node.fpId) : undefined
  const isSelectedHeading = node.isHeading && actions.selectedHeadingId === node.id

  // FP leaf (no children)
  if (fp && !hasChildren) {
    const isSelected = actions.selectedId === fp.id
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

  // FP node WITH children
  if (fp && hasChildren) {
    const isSelected = actions.selectedId === fp.id
    return (
      <li>
        <details>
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
            {node.children!.map((child) => (
              <CatNodeRenderer
                key={child.id}
                node={child}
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
              <CatNodeRenderer key={child.id} node={child} {...actions} />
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
  return (
    <div className="max-h-56 overflow-y-auto border-t border-gray-200 px-3 py-2" data-testid="fp-preview">
      <p className="mb-1 text-xs text-gray-500">
        Preview <span className="opacity-70">(¶ {toDisplayNum(fp.id)})</span>
      </p>
      <FpText fp={fp} />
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
