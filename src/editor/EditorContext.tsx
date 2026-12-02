import { createContext, useContext } from 'react'
import type { DocEditor } from './docEditor'

/** The mounted document editor, or null while it is mounting. */
export const EditorContext = createContext<DocEditor | null>(null)

export function useDocEditor(): DocEditor | null {
  return useContext(EditorContext)
}
