/** localStorage keys used by the application. (The document itself lives in IndexedDB: src/editor/persist.ts.) */
export const StorageKey = {
  /** Name recorded on tracked changes and comments. */
  ExaminerName: 'oa-examiner-name',
  /** The side panel's tab ('fp', 'outline' or 'claims'), or 'none' when it's closed. */
  SidePanel: 'oa-side-panel',
} as const

/** Keys from the Plate-based editor, removed on first load of the .docx editor. */
export const LEGACY_STORAGE_KEYS = ['oa-editor-content', 'oa-editor-metadata', 'oa-default-line-height'] as const
