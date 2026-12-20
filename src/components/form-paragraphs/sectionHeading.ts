// The section heading the insert card offers with a form paragraph: the one the Categories tab puts it
// under, unless the cursor is already in that section.
import { CATEGORIES, type CatNode } from './categories'
import { CATEGORIES_AIA } from './categories-aia'

/**
 * The heading text the Categories tab would insert for the section `fpId` sits in (its nearest
 * insertable heading), or null. The top level ("DETAILED ACTION") isn't a section heading here.
 */
export function sectionHeadingFor(fpId: string, regime: 'aia' | 'fti'): string | null {
  const tree = regime === 'aia' ? CATEGORIES_AIA : CATEGORIES
  const find = (nodes: CatNode[], heading: string | null, depth: number): string | null | undefined => {
    for (const n of nodes) {
      if (n.fpId === fpId) return heading
      if (n.children) {
        const label = n.isHeading && depth > 0 ? (n.headingLabel ?? n.label ?? null) : null
        const found = find(n.children, label ?? heading, depth + 1)
        if (found !== undefined) return found
      }
    }
    return undefined
  }
  return find(tree, null, 0) ?? null
}

const STOP = new Set(['the', 'of', 'and', 'or', 'to', 'for', 'a', 'an', 'in', 'on', 'usc', 'u', 's', 'c', '35'])

/** The words that identify a heading: lower case, no parentheticals or punctuation, singular, no filler. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
}

/**
 * Whether a section titled `title` is the section `heading` names. Loose on purpose: the tree's
 * "103 rejections" is the template's "Claim Rejections - 35 USC § 103"; every word of the tree's heading
 * appears in the title. A wrong "no" only offers a heading the examiner can remove.
 */
export function isSection(title: string | null, heading: string): boolean {
  if (!title) return false
  const have = new Set(words(title))
  const want = words(heading)
  return want.length > 0 && want.every((w) => have.has(w))
}
