import { useEffect, useRef } from 'react'
import { mountDocEditor, type DocEditor, type DocEditorOptions } from './docEditor'

interface DocxEditorHostProps extends DocEditorOptions {
  /** Called once the editor iframe is mounted (and with null on unmount). */
  onReady: (editor: DocEditor | null) => void
  className?: string
}

/**
 * Mounts the .docx editor (WordCraft in an iframe) into a div, once. Callbacks are read through a ref,
 * so changing them doesn't remount the editor (which would lose the document and undo history).
 */
export function DocxEditorHost({ onReady, className, ...options }: DocxEditorHostProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const optsRef = useRef(options)
  const readyRef = useRef(onReady)
  useEffect(() => {
    optsRef.current = options
    readyRef.current = onReady
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const editor = mountDocEditor(el, {
      author: optsRef.current.author,
      onDirty: (d) => optsRef.current.onDirty?.(d),
      onSaved: (bytes, name) => optsRef.current.onSaved?.(bytes, name),
      onDownload: (bytes, name) => optsRef.current.onDownload?.(bytes, name),
      onError: (e) => optsRef.current.onError?.(e),
      onF9: (back) => optsRef.current.onF9?.(back),
      onActivity: () => optsRef.current.onActivity?.(),
      onProgress: (p) => optsRef.current.onProgress?.(p),
    })
    readyRef.current(editor)
    return () => {
      readyRef.current(null)
      editor.destroy()
    }
  }, [])

  return <div ref={containerRef} className={className} data-testid="docx-editor" />
}
