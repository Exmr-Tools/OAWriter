import { useCallback, useEffect, useRef, useState } from 'react'
import type { DocEditor } from '@/editor/docEditor'
import { saveCurrentDoc } from '@/editor/persist'

const DEBOUNCE_MS = 1000

/**
 * Debounced save of the open .docx to IndexedDB. `schedule` after the editor reports unsaved changes;
 * `store` keeps bytes the editor handed over itself (the examiner's Ctrl+S). `onStored` sees every
 * stored document (the title bar reads its header values from it).
 */
export function useAutoSave(editor: DocEditor | null, onStored?: (bytes: Uint8Array) => void) {
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onStoredRef = useRef(onStored)
  useEffect(() => {
    onStoredRef.current = onStored
  })

  const store = useCallback(async (bytes: Uint8Array, name: string) => {
    try {
      await saveCurrentDoc({ bytes, name, savedAt: Date.now() })
      setLastSaved(new Date())
      setError(null)
      onStoredRef.current?.(bytes)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  const saveNow = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    if (!editor) return
    try {
      const bytes = await editor.save()
      await store(bytes, editor.fileName)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [editor, store])

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void saveNow(), DEBOUNCE_MS)
  }, [saveNow])

  // Don't lose the last second of typing. Saving goes through the editor and is asynchronous, so it
  // runs when the tab is hidden, and closing the tab with unsaved changes asks first (the save
  // started here usually finishes while the browser's prompt is up).
  useEffect(() => {
    const unsaved = () => timerRef.current !== null || editor?.dirty === true
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && unsaved()) void saveNow()
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!unsaved()) return
      void saveNow()
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [editor, saveNow])

  return { schedule, saveNow, store, lastSaved, error }
}
