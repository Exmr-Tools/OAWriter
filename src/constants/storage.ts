/** localStorage keys used by the application. (The document itself lives in IndexedDB: src/editor/persist.ts.) */
export const StorageKey = {
  /** Name recorded on tracked changes and comments. */
  ExaminerName: 'oa-examiner-name',
  /** The side panel's tab ('fp', 'outline' or 'claims'), or 'none' when it's closed. */
  SidePanel: 'oa-side-panel',
  /** '1' once the welcome dialog has been closed: it shows only on the first visit. */
  WelcomeHidden: 'oa-welcome-hidden',
} as const

/** Whether the welcome dialog was already seen. Blocked storage reads as not seen: the dialog shows. */
export function readWelcomeHidden(): boolean {
  try {
    return localStorage.getItem(StorageKey.WelcomeHidden) === '1'
  } catch {
    return false
  }
}

/** Remember that the welcome dialog was seen (nothing happens if storage is blocked). */
export function writeWelcomeHidden(): void {
  try {
    localStorage.setItem(StorageKey.WelcomeHidden, '1')
  } catch { /* storage blocked */ }
}

/** Keys from the Plate-based editor, removed on first load of the .docx editor. */
export const LEGACY_STORAGE_KEYS = ['oa-editor-content', 'oa-editor-metadata', 'oa-default-line-height'] as const
