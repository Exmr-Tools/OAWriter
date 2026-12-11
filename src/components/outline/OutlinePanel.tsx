import { useCallback, useMemo } from 'react'
import type { DocEditor } from '@/editor/docEditor'
import { buildOutline, headingLabels } from '@/editor/outline'
import { dispositionRow, rejectionRow, statementlessRow, unlistedNotice, unstatedNotice, unwrittenNotice } from '@/editor/claims'
import { Notice, PanelError } from '@/components/outline/Notes'
import { NOTICE_KIND } from '@/editor/notices'
import { useDocumentRead } from '@/components/outline/useDocumentRead'
import { CATEGORIES } from '@/components/form-paragraphs/categories'
import { CATEGORIES_AIA } from '@/components/form-paragraphs/categories-aia'

interface OutlinePanelProps {
  editor: DocEditor | null
  /** Goes up whenever the document or the caret may have changed. */
  version: number
}

/** The document's sections (headings) and their rejections; click one to go there. */
export function OutlinePanel({ editor, version }: OutlinePanelProps) {
  const labels = useMemo(() => headingLabels(CATEGORIES, CATEGORIES_AIA), [])
  const build = useCallback(
    (info: Awaited<ReturnType<DocEditor['outlineInfo']>>) => buildOutline(info.texts.map((text) => ({ text })), info.paragraphs, info.caret, labels),
    [labels],
  )
  const { value: sections, error, go } = useDocumentRead(editor, version, build)

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="outline-panel">
      <div className="flex-1 overflow-y-auto py-1">
        {error ? (
          <PanelError text={`Could not read the outline: ${error}`} />
        ) : sections === null ? (
          <p className="px-3 py-4 text-sm text-gray-500" role="status">
            Reading the document…
          </p>
        ) : sections.length === 0 ? (
          <p className="px-3 py-4 text-sm text-gray-500">
            No headings yet. Insert one from Form paragraphs (a category&rsquo;s heading), or center a line.
          </p>
        ) : (
          <ul aria-label="Sections" className="list-none" role="list">
            {sections.map((s) => (
              <li key={`${s.index}:${s.title}`}>
                <button
                  type="button"
                  data-testid="outline-row"
                  aria-current={s.current ? 'location' : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void go(s.at)}
                  title={s.title}
                  className={`block w-full truncate px-3 py-1.5 text-left text-sm ${
                    s.current ? 'bg-blue-50 font-medium text-blue-900' : 'text-gray-800 hover:bg-gray-50'
                  } ${s.index < 0 ? 'italic text-gray-500' : ''}`}
                >
                  {s.title}
                </button>
                {s.unstated.map((u) => (
                  // A rejection the discussion makes with no statement above it: its row, then the warning.
                  <div key={`${u.basis} ${u.at}`}>
                    <button
                      type="button"
                      data-testid="outline-rejection"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void go(u.at)}
                      className="block w-full truncate py-1 pl-6 pr-3 text-left text-xs text-gray-600 hover:bg-gray-50"
                    >
                      {statementlessRow(u)}
                    </button>
                    <Notice kind={NOTICE_KIND.unstated} testId="outline-warning" text={unstatedNotice(u.claims)} onClick={() => void go(u.at)} />
                  </div>
                ))}
                {s.dispositions.length > 0 && (
                  <ul aria-label={`Objections and allowable claims under ${s.title}`} className="list-none" role="list">
                    {s.dispositions.map((d, k) => (
                      <li key={`${d.at} ${k}`}>
                        <button
                          type="button"
                          data-testid="outline-disposition"
                          aria-current={d.current ? 'location' : undefined}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void go(d.at)}
                          title={d.text}
                          className={`block w-full truncate py-1 pl-6 pr-3 text-left text-xs ${
                            d.current ? 'bg-blue-50 text-blue-900' : 'text-gray-600 hover:bg-gray-50'
                          } ${d.claims === null ? 'italic' : ''}`}
                        >
                          {dispositionRow(d)}
                        </button>
                        {d.warnings.map((w) => (
                          <Notice key={w} kind={NOTICE_KIND.conflict} testId="outline-warning" text={w} onClick={() => void go(d.at)} />
                        ))}
                      </li>
                    ))}
                  </ul>
                )}
                {s.rejections.length > 0 && (
                  <ul aria-label={`Rejections under ${s.title}`} className="list-none" role="list">
                    {s.rejections.map((r) => (
                      <li key={r.statement}>
                        <button
                          type="button"
                          data-testid="outline-rejection"
                          aria-current={r.current ? 'location' : undefined}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void go(r.statement)}
                          title={r.text}
                          className={`block w-full truncate py-1 pl-6 pr-3 text-left text-xs ${
                            r.current ? 'bg-blue-50 text-blue-900' : 'text-gray-600 hover:bg-gray-50'
                          } ${r.summary === null ? 'italic' : ''}`}
                        >
                          {rejectionRow(r)}
                        </button>
                        {r.unlisted.length > 0 && (
                          <Notice kind={NOTICE_KIND.unlisted} testId="outline-warning" text={unlistedNotice(r.unlisted)} onClick={() => void go(r.statement)} />
                        )}
                        {r.unwritten.length > 0 && (
                          <Notice kind={NOTICE_KIND.unwritten} testId="outline-pending" text={unwrittenNotice(r.unwritten)} onClick={() => void go(r.unwrittenAt)} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
