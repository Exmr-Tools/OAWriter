import { useCallback, useEffect, useRef, useState } from 'react'
import { END_OF_PARAGRAPH, type DocEditor } from '@/editor/docEditor'

/** Reads wait this long after the last change, so typing doesn't read the document on every key. */
const SETTLE_MS = 200

type OutlineInfo = Awaited<ReturnType<DocEditor['outlineInfo']>>

/**
 * Reads the document (text, paragraphs, caret) whenever `version` goes up, once changes settle, and builds
 * a panel's view of it with `build`. One read at a time; a change during a read reads again after it.
 * `go(at)` puts the caret at the end of a block and gives the editor the keyboard. The end, so that
 * Insert goes below the heading or rejection clicked (at its start it would go above: planInsert).
 */
export function useDocumentRead<T>(editor: DocEditor | null, version: number, build: (info: OutlineInfo) => T) {
  const [value, setValue] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reading = useRef(false)
  const again = useRef(false)

  const read = useCallback(async () => {
    if (!editor) return
    if (reading.current) {
      again.current = true
      return
    }
    reading.current = true
    try {
      do {
        again.current = false
        setValue(build(await editor.outlineInfo()))
        setError(null)
      } while (again.current)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      reading.current = false
    }
  }, [editor, build])

  // The first read right away, later ones once changes settle.
  const first = useRef(true)
  useEffect(() => {
    const t = setTimeout(() => void read(), first.current ? 0 : SETTLE_MS)
    first.current = false
    return () => clearTimeout(t)
  }, [read, version])

  const go = useCallback(
    async (at: number) => {
      if (!editor) return
      try {
        // First its start, so a long paragraph scrolls into view from its first line.
        const pos = { story: 'body', path: [at], off: 0 }
        await editor.execute('caret.set', { pos })
        await editor.execute('caret.set', { pos: { ...pos, off: END_OF_PARAGRAPH } })
        editor.focus()
        void read()
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [editor, read],
  )

  return { value, error, go }
}
