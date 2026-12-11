import { useCallback, useRef, useState, type ReactNode } from 'react'

export type SideTab = 'fp' | 'outline' | 'claims'

const TABS: { id: SideTab; label: string }[] = [
  { id: 'fp', label: 'Form paragraphs' },
  { id: 'outline', label: 'Outline' },
  { id: 'claims', label: 'Claims' },
]

const MIN_WIDTH = 200
const MAX_WIDTH = 600
/** Wide enough for form paragraph names and the Outline's rejection rows without wrapping much. */
const DEFAULT_WIDTH = 500

interface SidePanelProps {
  /** The tab shown, or null: the panel is closed (it stays mounted, so the form paragraphs keep their state). */
  tab: SideTab | null
  onTab: (tab: SideTab | null) => void
  formParagraphs: ReactNode
  /** Rendered only while its tab is shown. */
  outline: ReactNode
  /** Rendered only while its tab is shown. */
  claims: ReactNode
}

/** The right-hand panel: Form paragraphs, Outline and Claims as tabs, one at a time, resizable from its left edge. */
export function SidePanel({ tab, onTab, formParagraphs, outline, claims }: SidePanelProps) {
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const dragStartX = useRef(0)
  const dragStartWidth = useRef(DEFAULT_WIDTH)

  const onResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartX.current = e.clientX
    dragStartWidth.current = width
  }, [width])

  const onResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return
    const delta = dragStartX.current - e.clientX
    setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, dragStartWidth.current + delta)))
  }, [])

  return (
    <div
      className={`oa-ui relative h-full shrink-0 flex-col border-l border-gray-200 bg-white ${tab ? 'flex' : 'hidden'}`}
      style={{ fontFamily: 'Arial, Helvetica, sans-serif', width }}
      data-testid="side-panel"
    >
      {/* Resize handle: drag the left edge */}
      <div
        className="absolute inset-y-0 left-0 z-10 w-1 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50"
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
      />

      <div className="flex items-stretch border-b border-gray-200" role="tablist" aria-label="Side panel">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`side-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`side-pane-${t.id}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onTab(t.id)}
            className={`px-3 py-2 text-sm transition-colors ${
              tab === t.id ? 'border-b-2 border-blue-600 text-blue-700' : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onTab(null)}
          aria-label="Close side panel"
          title="Close"
          className="ml-auto px-3 text-gray-400 hover:text-gray-700"
        >
          ×
        </button>
      </div>

      <div
        id="side-pane-fp"
        role="tabpanel"
        aria-labelledby="side-tab-fp"
        className={`min-h-0 flex-1 flex-col ${tab === 'fp' ? 'flex' : 'hidden'}`}
      >
        {formParagraphs}
      </div>
      {tab === 'outline' && (
        <div id="side-pane-outline" role="tabpanel" aria-labelledby="side-tab-outline" className="flex min-h-0 flex-1 flex-col">
          {outline}
        </div>
      )}
      {tab === 'claims' && (
        <div id="side-pane-claims" role="tabpanel" aria-labelledby="side-tab-claims" className="flex min-h-0 flex-1 flex-col">
          {claims}
        </div>
      )}
    </div>
  )
}
