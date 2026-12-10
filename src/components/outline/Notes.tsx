// The notices under the panels' rows, one look per kind (src/editor/notices.ts), and the panel's own
// error message. The Outline and Claims tabs share them.
import { NOTICE_NAME, type NoticeKind } from '@/editor/notices'

const LOOK: Record<NoticeKind, string> = {
  mistake: 'text-red-700 hover:bg-red-50',
  contradiction: 'text-amber-800 hover:bg-amber-50',
  todo: 'text-gray-500 hover:bg-gray-50',
}

/** Each kind's symbol, so the kinds differ by more than color. */
function KindSymbol({ kind }: { kind: NoticeKind | 'error' }) {
  const common = { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true, className: 'mt-0.5 shrink-0' } as const
  if (kind === 'contradiction')
    return (
      <svg {...common}>
        <path d="M6 1 11.2 10.5H.8Z" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M6 4.3v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="6" cy="8.8" r=".7" fill="currentColor" />
      </svg>
    )
  if (kind === 'todo')
    return (
      <svg {...common}>
        <circle cx="6" cy="6" r="4.9" fill="none" stroke="currentColor" strokeWidth="1.1" />
        <path d="M6 3.3V6l1.9 1.2" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    )
  // A mistake, and the panel's own error.
  return (
    <svg {...common}>
      <circle cx="6" cy="6" r="5.4" fill="currentColor" />
      <path d="M6 3.2v3.4" stroke="white" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="6" cy="8.6" r=".75" fill="white" />
    </svg>
  )
}

/**
 * A notice about the action: a mistake, a contradiction or a to-do. With onClick it's a button that
 * goes to the paragraph; without, a line of text. Screen readers hear its kind first ("Mistake: …").
 */
export function Notice({
  kind,
  text,
  onClick,
  testId,
  pad = 'pl-8',
}: {
  kind: NoticeKind
  text: string
  onClick?: () => void
  testId: string
  /** Its left padding: indented under the Outline's rows by default. */
  pad?: string
}) {
  const body = (
    <>
      <KindSymbol kind={kind} />
      <span className="sr-only">{NOTICE_NAME[kind]}: </span>
      <span data-notice-text="">{text}</span>
    </>
  )
  const className = `flex w-full items-start gap-1 py-0.5 pr-3 text-left text-xs ${pad}`
  return onClick ? (
    <button
      type="button"
      data-testid={testId}
      data-kind={kind}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={text}
      className={`${className} ${LOOK[kind]}`}
    >
      {body}
    </button>
  ) : (
    <p data-testid={testId} data-kind={kind} className={`${className} ${LOOK[kind].replace(/\s*hover:\S+/, '')}`}>
      {body}
    </p>
  )
}

/** The panel couldn't do its job ("Could not read the outline: …"): not a notice about the action. */
export function PanelError({ text }: { text: string }) {
  return (
    <div role="alert" className="mx-3 my-3 flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-sm text-red-800">
      <KindSymbol kind="error" />
      <span>{text}</span>
    </div>
  )
}
