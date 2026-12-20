// What the insert card needs to know about the document: the form paragraphs in it and the section the
// cursor is in. Read fresh for each decision; nothing is kept between reads.
import type { OutlineInfo } from '@/editor/docEditor'
import { fpsInDocument } from '@/editor/fpBookmarks'
import { withHeadingFps } from '@/editor/headingFps'
import { claimBlocksOf, headingLabels } from '@/editor/outline'
import { CATEGORIES } from './categories'
import { CATEGORIES_AIA } from './categories-aia'

export interface DocState {
  /** Form paragraphs in the document (an FP_ bookmark with text, or a heading standing in for one: HEADING_FPS). */
  fps: ReadonlySet<string>
  /** The title of the section the cursor is in (the nearest heading at or above it), or null. */
  section: string | null
}

let labels: Set<string> | null = null

export function docStateOf(info: Pick<OutlineInfo, 'texts' | 'bookmarks' | 'paragraphs' | 'caret'>, index: Map<string, string>): DocState {
  labels ??= headingLabels(CATEGORIES, CATEGORIES_AIA)
  const blocks = claimBlocksOf(info.texts.map((text) => ({ text })), info.paragraphs, labels)
  const fps = new Set(withHeadingFps(fpsInDocument(info.bookmarks, info.texts, index), blocks).keys())
  let section: string | null = null
  if (info.caret !== null) {
    for (let i = Math.min(info.caret, blocks.length - 1); i >= 0; i--) {
      if (blocks[i].heading) {
        section = blocks[i].text.trim()
        break
      }
    }
  }
  return { fps, section }
}
