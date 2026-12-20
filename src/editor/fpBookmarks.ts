// Which form paragraphs a document holds, from the FP_ bookmarks OACS (and OAWriter) wrap them in.
import { bookmarkName } from '@/types/formParagraph'

/** Bookmark name → form paragraph id, for these ids. */
export function bookmarkIndex(ids: Iterable<string>): Map<string, string> {
  return new Map([...ids].map((id) => [bookmarkName(id), id]))
}

/**
 * The form paragraph an FP_ bookmark marks, or null. Word's copies get "_2", "_3" … ("FP_07_03_AIA_2");
 * those are tried shorter until a name matches (a real id can end in a number: FP_07_20_01).
 */
export function fpIdOfBookmark(name: string, index: Map<string, string>): string | null {
  let n = name.toUpperCase()
  if (!n.startsWith('FP_')) return null
  for (;;) {
    const id = index.get(n)
    if (id) return id
    const shorter = n.replace(/_\d+$/, '')
    if (shorter === n) return null
    n = shorter
  }
}

/**
 * Where each form paragraph is in the document: id → the blocks its FP_ bookmarks start in. A bookmark
 * left on an empty line (the paragraph's text deleted) doesn't count.
 */
export function fpsInDocument(bookmarks: string[][], texts: string[], index: Map<string, string>): Map<string, number[]> {
  const out = new Map<string, number[]>()
  bookmarks.forEach((names, i) => {
    if (!(texts[i] ?? '').trim()) return
    for (const name of names) {
      const id = fpIdOfBookmark(name, index)
      if (!id) continue
      const at = out.get(id) ?? []
      if (!at.includes(i)) at.push(i)
      out.set(id, at)
    }
  })
  return out
}
