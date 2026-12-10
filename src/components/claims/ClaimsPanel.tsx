import { useCallback, useMemo } from 'react'
import type { DocEditor } from '@/editor/docEditor'
import { buildClaimList } from '@/editor/claimList'
import { PENDING_UNSTATED_NOTICE, UNDISPOSED_NOTICE, statusLine } from '@/editor/claims'
import { claimBlocksOf, headingLabels } from '@/editor/outline'
import { CATEGORIES } from '@/components/form-paragraphs/categories'
import { CATEGORIES_AIA } from '@/components/form-paragraphs/categories-aia'
import { Notice, PanelError } from '@/components/outline/Notes'
import { NOTICE_KIND } from '@/editor/notices'
import { useDocumentRead } from '@/components/outline/useDocumentRead'

interface ClaimsPanelProps {
  editor: DocEditor | null
  /** Goes up whenever the document or the caret may have changed. */
  version: number
}

/**
 * Every claim in order, with what the action does with it (rules in src/editor/claimList.ts). Click a
 * status to go to the paragraph that says it. A status that contradicts another is a warning.
 */
export function ClaimsPanel({ editor, version }: ClaimsPanelProps) {
  const labels = useMemo(() => headingLabels(CATEGORIES, CATEGORIES_AIA), [])
  const build = useCallback(
    (info: Awaited<ReturnType<DocEditor['outlineInfo']>>) =>
      buildClaimList(claimBlocksOf(info.texts.map((text) => ({ text })), info.paragraphs, labels), info.caret),
    [labels],
  )
  const { value: list, error, go } = useDocumentRead(editor, version, build)
  const status = list ? statusLine(list.status) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="claims-panel">
      <div className="flex-1 overflow-y-auto py-1">
        {error ? (
          <PanelError text={`Could not read the claims: ${error}`} />
        ) : list === null ? (
          <p className="px-3 py-4 text-sm text-gray-500" role="status">
            Reading the document…
          </p>
        ) : (
          <>
            {status && list.status.pendingAt !== null ? (
              <button
                type="button"
                data-testid="claims-status"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void go(list.status.pendingAt!)}
                className="block w-full px-3 py-1.5 text-left text-sm font-medium text-gray-800 hover:bg-gray-50"
              >
                {status}
              </button>
            ) : (
              <Notice
                kind={NOTICE_KIND.pendingUnstated}
                testId="claims-status"
                pad="px-3"
                text={PENDING_UNSTATED_NOTICE}
              />
            )}
            {list.claims.length === 0 ? (
              <p className="px-3 py-4 text-sm text-gray-500">No claims mentioned yet.</p>
            ) : (
              <ul aria-label="Claims">
                {list.claims.map((c) => (
                  <li key={c.claim} data-testid="claims-row" data-claim={c.claim} className="flex gap-2 border-t border-gray-100 py-1 pl-3">
                    <span className="w-7 shrink-0 pt-0.5 text-right text-sm font-medium text-gray-800">{c.claim}</span>
                    <div className="min-w-0 flex-1">
                      {c.undisposed && (
                        <Notice kind={NOTICE_KIND.undisposed} testId="claims-undisposed" pad="" text={UNDISPOSED_NOTICE} />
                      )}
                      {c.dispositions.map((d, k) =>
                        d.mistakes.length ? (
                          <Notice
                            key={`${d.at} ${k}`}
                            kind={NOTICE_KIND.unlisted}
                            testId="claims-warning"
                            text={`${d.label}, ${d.mistakes.join('; ')}`}
                            onClick={() => void go(d.at)}
                            pad=""
                          />
                        ) : d.warnings.length ? (
                          <Notice
                            key={`${d.at} ${k}`}
                            kind={d.kind === 'canceled' || d.kind === 'withdrawn' ? NOTICE_KIND.actedOnAfterAll : NOTICE_KIND.conflict}
                            testId="claims-warning"
                            text={`${d.label}, ${d.warnings.join('; ')}`}
                            onClick={() => void go(d.at)}
                            pad=""
                          />
                        ) : (
                          <button
                            key={`${d.at} ${k}`}
                            type="button"
                            data-testid="claims-disposition"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => void go(d.at)}
                            title={d.label}
                            className={`block w-full truncate py-0.5 pr-3 text-left text-xs hover:bg-gray-50 ${
                              d.kind === 'canceled' || d.kind === 'withdrawn' ? 'text-gray-400' : 'text-gray-700'
                            }`}
                          >
                            {d.label}
                          </button>
                        ),
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  )
}
