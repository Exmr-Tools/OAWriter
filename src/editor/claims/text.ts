// The document as the claim readers see it: paragraphs of text, some of them section headings.
import { CLAIM_LIST, CLAIM_WORD, pattern } from '@/editor/claims/patterns'

/** A body paragraph: its text, and whether the Outline lists it as a section heading. */
export interface ClaimBlock {
  text: string
  heading: boolean
}

/** A paragraph on one line, spaces collapsed. */
export const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** A claim's sub-heading, a line of its own: "Claim 4", "Independent Claim 1:". */
export const CLAIM_SUBHEADING = pattern('i')`
  ^ (?:independent\s+|dependent\s+)? ${CLAIM_WORD} \s+ ${CLAIM_LIST} \s*:? $
`
/** A figure caption, often centered: "Figure 3", "Fig. 2", "Table 1". Not a section heading. */
export const FIGURE_CAPTION = /^(?:fig(?:ure|\.)?|diagram|table|image|drawing)\s*\d/i

/** Whether a paragraph (its cleaned text `t`) starts a section: a heading, but not a claim's sub-heading or a figure caption. */
export const startsSection = (b: ClaimBlock, t: string) => b.heading && !CLAIM_SUBHEADING.test(t) && !FIGURE_CAPTION.test(t)
