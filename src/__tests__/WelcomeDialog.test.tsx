import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { WelcomeDialog } from '@/components/ui/WelcomeDialog'

const FEATURES = [
  'Native .docx editing in the browser',
  'Full backwards compatibility with OC and OACS',
  'Numbering that just works',
  '1-click undo / redo',
  'Form Paragraph inserter',
  'Action Outline and Claim Disposition Validators',
]

type Download = { loaded: number; total: number } | null

function renderDialog(status: string | null = 'Loading…', download: Download = null, open = true) {
  const onClose = vi.fn()
  const view = render(<WelcomeDialog open={open} status={status} download={download} onClose={onClose} />)
  return { onClose, ...view }
}

const statusText = () => screen.getByTestId('welcome-status').textContent
const bar = () => screen.getByRole('progressbar')
const start = () => screen.getByRole('button', { name: /Get started|Reload page/ })

describe('WelcomeDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog('Loading…', null, false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is a modal dialog named by its title, listing the six features in order', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: 'OA Writer' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(FEATURES)
    expect(dialog).toHaveTextContent(/Version \d+\.\d+\.\d+ · Editor: WordCraft \d+\.\d+\.\d+ \(modified\)$/)
  })

  it('focuses Get started on opening', () => {
    renderDialog()
    expect(start()).toHaveFocus()
  })

  describe('while loading', () => {
    it('starts with an empty bar', () => {
      renderDialog('Loading…', null)
      expect(statusText()).toBe('Loading editor…')
      expect(bar()).toHaveAttribute('aria-valuenow', '0')
    })

    it('grows the bar with the download', () => {
      const { rerender, onClose } = renderDialog('Loading…', { loaded: 47, total: 100 })
      expect(statusText()).toBe('Loading editor… 47%')
      expect(bar()).toHaveAttribute('aria-valuenow', '47')
      rerender(<WelcomeDialog open status="Loading…" download={{ loaded: 82, total: 100 }} onClose={onClose} />)
      expect(statusText()).toBe('Loading editor… 82%')
      expect(bar()).toHaveAttribute('aria-valuenow', '82')
    })

    it('shows megabytes, and a sliding bar, when the size is unknown', () => {
      renderDialog('Loading…', { loaded: 12 * 1048576, total: 0 })
      expect(statusText()).toBe('Loading editor… 12 MB')
      expect(bar()).not.toHaveAttribute('aria-valuenow')
    })

    it('says the editor is starting once the download is done', () => {
      renderDialog('Loading…', { loaded: 100, total: 100 })
      expect(statusText()).toBe('Starting the editor…')
      expect(bar()).toHaveAttribute('aria-valuenow', '100')
    })

    it('cannot be closed: no ✕, Get started waits, Escape does nothing', () => {
      const { onClose } = renderDialog('Loading…', { loaded: 10, total: 100 })
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
      expect(start()).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(start())
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('when ready', () => {
    it('shows a full green bar', () => {
      renderDialog(null, { loaded: 100, total: 100 })
      expect(bar()).toHaveAttribute('aria-valuenow', '100')
      expect(statusText()).toBe('✓ OA Writer is ready')
      expect(start()).not.toHaveAttribute('aria-disabled')
    })

    it('closes by Get started, ✕ or Escape', () => {
      const { onClose } = renderDialog(null)
      fireEvent.click(start())
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(3)
    })

    it('does not close on a backdrop click', () => {
      const { onClose } = renderDialog(null)
      const backdrop = screen.getByTestId('welcome-backdrop')
      fireEvent.mouseDown(backdrop)
      fireEvent.click(backdrop)
      expect(onClose).not.toHaveBeenCalled()
    })

    it('keeps Tab inside the dialog', () => {
      renderDialog(null)
      const close = screen.getByRole('button', { name: 'Close' })
      fireEvent.keyDown(start(), { key: 'Tab' })
      expect(close).toHaveFocus()
      fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
      expect(start()).toHaveFocus()
    })
  })

  describe('when loading failed', () => {
    const ERROR = 'The editor could not load (wordcraft-web_bg.wasm: HTTP 404).'

    it('says so, with the details, in red', () => {
      renderDialog(ERROR, { loaded: 10, total: 100 })
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent("OA Writer couldn't finish loading.")
      expect(alert).toHaveTextContent(ERROR)
      expect(bar()).toHaveAttribute('aria-valuenow', '100')
    })

    it('offers Reload page in place of Get started, and can be closed', () => {
      const { onClose } = renderDialog(ERROR)
      expect(start()).toHaveTextContent('Reload page')
      expect(start()).toHaveFocus()
      // The ✕ and the Close button.
      const closers = screen.getAllByRole('button', { name: 'Close' })
      expect(closers).toHaveLength(2)
      for (const b of closers) fireEvent.click(b)
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(3)
    })
  })

  it('gives focus back on closing', () => {
    const before = document.createElement('button')
    document.body.appendChild(before)
    before.focus()
    const { rerender, onClose } = renderDialog(null)
    expect(before).not.toHaveFocus()
    rerender(<WelcomeDialog open={false} status={null} download={null} onClose={onClose} />)
    expect(before).toHaveFocus()
    before.remove()
  })
})
