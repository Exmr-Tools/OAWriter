import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

/**
 * The welcome dialog's colors: the first piece of OAWriter's planned purple look, kept here to reuse.
 * Applied as CSS variables on the dialog's root (`--wd-…`), which its Tailwind classes read.
 */
const WELCOME_COLORS = {
  /** Borders and the OA mark. */
  brand: '#3F2A73',
  /** Icons and the Get started button. */
  accent: '#4B2E8F',
  /** The title and the feature lines. */
  ink: '#2E1A63',
  /** The close button, the loading text and the version line (5.5:1 on white). */
  muted: '#6B6680',
  /** Rules between the feature lines, the loading bar's track, and Get started while it waits. */
  rule: '#E1DEEA',
  /** The loading bar as it grows, and "ready". */
  ready: '#2D6A3E',
  /** Loading failed: the bar and the message. */
  error: '#A3261A',
  backdrop: 'rgba(25,18,45,0.32)',
  shadow: 'rgba(20,10,40,0.35)',
} as const

const COLOR_VARS = Object.fromEntries(
  Object.entries(WELCOME_COLORS).map(([k, v]) => [`--wd-${k}`, v]),
) as CSSProperties

/** The features the dialog advertises, in order. Change the wording here. */
const WELCOME_FEATURES: { text: string; icon: ReactNode }[] = [
  {
    text: 'Native .docx editing in the browser',
    icon: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M15 3v4h4" />
        <path d="M9 12l1.2 5 1.8-4 1.8 4 1.2-5" />
      </>
    ),
  },
  {
    text: 'Full backwards compatibility with OC and OACS',
    icon: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  },
  {
    text: 'Numbering that just works',
    icon: (
      <>
        <path d="M4 6h1.5v5M4 11h3" />
        <path d="M4 15.5c0-1 .8-1.5 1.6-1.5s1.5.5 1.5 1.3c0 1.4-3.1 2.2-3.1 3.7h3.2" />
        <path d="M11 7h9M11 12h9M11 17h9" />
      </>
    ),
  },
  {
    text: '1-click undo / redo',
    icon: (
      <>
        <path d="M9 14L4 9l5-5" />
        <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
      </>
    ),
  },
  {
    text: 'Form Paragraph inserter',
    icon: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M12 10v6M9 13h6" />
      </>
    ),
  },
  {
    text: 'Action Outline and Claim Disposition Validators',
    icon: (
      <>
        <path d="M4 6h9M4 12h7M4 18h9" />
        <path d="M15 12l2.5 2.5L22 9" />
      </>
    ),
  },
]

const LOADING = 'Loading…'

interface WelcomeDialogProps {
  open: boolean
  /** OAEditor's status: 'Loading…' while the document opens, null once it's open, else an error. */
  status: string | null
  /** The editor's download so far (oa-host.js), or null before it starts. `total` 0: size unknown. */
  download: { loaded: number; total: number } | null
  onClose: () => void
}

/**
 * Shown over the editor on the first visit: what OAWriter does, and how far loading has got. The editor
 * loads behind it as usual. It can be closed (✕, Get started or Escape) once the editor is ready, or
 * loading failed; never on its own. On a failure it says so, with the details and a Reload button.
 */
export function WelcomeDialog({ open, status, download, onClose }: WelcomeDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)

  // Focus Get started on opening; give focus back to whatever had it on closing.
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    const dialog = dialogRef.current!
    startRef.current?.focus()
    // The keyboard stays in the dialog while it's open: the editor's iframe focuses itself once
    // WordCraft starts, and would otherwise take the keys (and Escape) from it.
    // Focus goes back to the control that last had it.
    let last: HTMLElement | null = startRef.current
    let timer = 0
    const onFocusIn = (e: FocusEvent) => {
      last = e.target as HTMLElement
    }
    const onFocusOut = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (dialog.isConnected && !dialog.contains(document.activeElement)) (last ?? dialog).focus()
      })
    }
    dialog.addEventListener('focusin', onFocusIn)
    dialog.addEventListener('focusout', onFocusOut)
    return () => {
      dialog.removeEventListener('focusin', onFocusIn)
      dialog.removeEventListener('focusout', onFocusOut)
      clearTimeout(timer)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [open])

  if (!open) return null

  const state = status === LOADING ? 'loading' : status === null ? 'ready' : 'error'
  const canClose = state !== 'loading'

  // While loading: the download's percentage, then "Starting" (fonts, the document) until it's open.
  const percent =
    download && download.total > 0 ? Math.min(100, Math.floor((download.loaded * 100) / download.total)) : null
  const starting = percent === 100
  const loadingText = starting ? 'Starting the editor…' : 'Loading editor…'
  const loadingAmount =
    starting || !download ? '' : percent !== null ? `${percent}%` : `${Math.round(download.loaded / 1048576)} MB`
  const barWidth = state !== 'loading' ? 100 : (percent ?? 0)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (canClose) onClose()
      return
    }
    if (e.key !== 'Tab') return
    // Tab and Shift+Tab cycle through the dialog's controls. Done here for every press, since Safari
    // by default skips buttons on Tab and would leave the dialog. (Focus may be on the dialog itself.)
    e.preventDefault()
    const focusable = [...dialogRef.current!.querySelectorAll<HTMLElement>('button, input, [tabindex]:not([tabindex="-1"])')]
    const i = focusable.indexOf(document.activeElement as HTMLElement)
    const n = focusable.length
    const next = e.shiftKey ? (i <= 0 ? n - 1 : i - 1) : (i + 1) % n
    focusable[next].focus()
  }

  return (
    <div
      className="oa-ui fixed inset-0 z-50 flex items-center justify-center bg-(--wd-backdrop)"
      style={COLOR_VARS}
      // A click on the backdrop neither closes the dialog nor takes focus out of it.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault()
      }}
      data-testid="welcome-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="relative outline-none max-h-[calc(100vh-32px)] w-[600px] max-w-[calc(100vw-32px)] overflow-y-auto border border-t-4 border-(--wd-brand) bg-white font-sans shadow-[0_20px_50px_var(--wd-shadow)]"
      >
        {canClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-[10px] right-[10px] flex size-[30px] items-center justify-center text-(--wd-muted) hover:bg-(--wd-rule) focus-visible:outline-2 focus-visible:outline-(--wd-accent)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </button>
        )}

        <div className="flex flex-col items-center gap-3 px-[44px] pt-[34px] pb-2">
          <div
            className="flex size-[60px] items-center justify-center rounded-[5px] bg-(--wd-brand) text-[23px] leading-none font-bold text-white"
            aria-hidden="true"
          >
            OA
          </div>
          <h2 id="welcome-title" className="text-[28px] leading-tight font-bold text-(--wd-ink)">
            OA Writer
          </h2>
        </div>

        <ul className="mx-[44px] mt-[18px] list-none border-b border-(--wd-rule)">
          {WELCOME_FEATURES.map((f) => (
            <li key={f.text} className="flex items-center gap-[14px] border-t border-(--wd-rule) py-[11px]">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0 text-(--wd-accent)"
                aria-hidden="true"
              >
                {f.icon}
              </svg>
              <span className="text-[16px] font-bold whitespace-nowrap text-(--wd-ink)">{f.text}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-[7px] px-[44px] pt-[18px] pb-2">
          <div
            role="progressbar"
            aria-label="Loading OA Writer"
            aria-valuemin={0}
            aria-valuemax={100}
            // No number while the size is unknown (megabytes): an indeterminate bar.
            aria-valuenow={state === 'loading' && download && percent === null ? undefined : barWidth}
            aria-valuetext={state === 'loading' ? `${loadingText} ${loadingAmount}`.trim() : undefined}
            className="relative h-[3px] overflow-hidden bg-(--wd-rule)"
          >
            {state === 'loading' && download && percent === null ? (
              <div className="oa-indeterminate absolute inset-y-0 left-0 w-1/4 bg-(--wd-ready)" />
            ) : (
              <div
                className={`absolute inset-y-0 left-0 transition-[width] duration-200 ${state === 'error' ? 'bg-(--wd-error)' : 'bg-(--wd-ready)'}`}
                style={{ width: `${barWidth}%` }}
              />
            )}
          </div>
          {state === 'error' ? (
            <div role="alert" data-testid="welcome-status" className="flex gap-2 text-(--wd-error)">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-px shrink-0" aria-hidden="true">
                <path d="M12 3l10 18H2z" />
                <path d="M12 10v5M12 18v.01" />
              </svg>
              <div className="flex flex-col gap-0.5">
                <p className="text-[13px] font-bold">OA Writer couldn't finish loading.</p>
                <p className="text-[12px]">{status}</p>
              </div>
            </div>
          ) : (
            // Only the words are announced, not every percent.
            <p
              data-testid="welcome-status"
              className={`text-[12px] ${state === 'loading' ? 'text-(--wd-muted)' : 'text-(--wd-ready)'}`}
            >
              <span aria-live="polite">{state === 'loading' ? loadingText : '✓ OA Writer is ready'}</span>
              {state === 'loading' && loadingAmount && <span> {loadingAmount}</span>}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-[44px] pt-[14px] pb-[26px]">
          {state === 'error' && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-[13.5px] text-(--wd-accent) underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-(--wd-accent)"
            >
              Close
            </button>
          )}
          {/* One button throughout (it keeps the focus): waits while loading, Reload page on a failure. */}
          <button
            ref={startRef}
            type="button"
            aria-disabled={state === 'loading' || undefined}
            onClick={() => {
              if (state === 'ready') onClose()
              else if (state === 'error') window.location.reload()
            }}
            className={`border px-5 py-2 text-[13.5px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wd-accent) ${
              state === 'loading'
                ? 'cursor-default border-(--wd-rule) bg-(--wd-rule) text-(--wd-muted)'
                : 'border-(--wd-accent) bg-(--wd-accent) text-white hover:bg-(--wd-brand)'
            }`}
          >
            {state === 'error' ? 'Reload page' : 'Get started'}
          </button>
        </div>

        <p className="px-[44px] pb-4 text-[11.5px] text-(--wd-muted)">
          Version {__APP_VERSION__}
          {__WORDCRAFT_VERSION__ && ` · Editor: WordCraft ${__WORDCRAFT_VERSION__} (modified)`}
        </p>
      </div>
    </div>
  )
}
