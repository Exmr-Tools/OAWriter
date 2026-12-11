// Objections and allowable subject matter (Phase 3a): "Claims 2, 4-6 are objected to …", 7.43's
// "… would be allowable if rewritten in independent form …", "Claims 6-9 are allowed."
import { expand, sorted } from '@/editor/claims/numbers'
import { CLAIM_LIST, CLAIM_WORD, IS_ARE, LIST_BEING_TYPED, PARAGRAPH_START, REPLY_TO_APPLICANT, pattern, piece } from '@/editor/claims/patterns'
import { clean, startsSection, type ClaimBlock } from '@/editor/claims/text'

/** What a paragraph says about its claims, other than rejecting them. */
export interface Disposition {
  /**
   * objected: "Claims 2, 4-6 are objected to because of the following informalities: …"
   * allowable: 7.43, "… objected to as being dependent upon a rejected base claim, but would be allowable if
   * rewritten in independent form …"
   * allowable-if: "Claims 1-11 would be allowable if rewritten or amended to overcome the rejection(s) under
   * 35 U.S.C. 112(b) …"
   * allowed: "Claims 6-9 are allowed."
   */
  kind: 'objected' | 'allowable' | 'allowable-if' | 'allowed'
  /** The section heading's block index; -1 when there is none above. */
  section: number
  /** The paragraph's block index. */
  at: number
  /** The paragraph, one line. */
  text: string
  /** The claims it names; null while they are still a fill-in's "[ 1 ]". */
  claims: number[] | null
  /** allowable-if: the statutes of the rejections to overcome, "§ 112(b)" or "§ 101, § 112(b)" ('' when none is named). */
  overcome: string
  /** allowed: "allowed over the prior art" (the claims may still be rejected on other grounds). */
  overArt: boolean
  /**
   * allowed: the word the paragraph uses, "allowed" or "allowable" ("Claims 16-18 are allowable.");
   * allowable-if: 'subject matter' for "Claims 1, 9 contain allowable subject matter".
   */
  said: 'allowed' | 'allowable' | 'subject matter' | ''
}

/** A sentence's opening words, before its claims: "However, ", "Regarding ", "Dependent ". */
export const SENTENCE_OPENER = piece`
  (?:
    (?: however | moreover | further(?:more)? | also | additionally | accordingly | thus | therefore
      | regarding | as\s+to | with\s+respect\s+to )
    \s*,?\s*
  )?
  (?:(?:dependent|independent)\s+)?`

/**
 * A disposition's claims, after the word "claim": a list (as typed so far, maybe in Word's brackets) or
 * the fill-in's "[ 1 ]" (the `fill` group), then "it is", "are being", ….
 */
export const DISPOSITION_CLAIMS = piece`
  \s*
  (?:
    (?<fill>\[\s+\d+\s+\])                                            # the fill-in's "[ 1 ]"
  | [(\[]? ${CLAIM_LIST} ${LIST_BEING_TYPED} [)\]]?
  )
  \s*,?\s*
  (?:\((?:[^()]|\([^()]*\))*\)\s*,?\s*)?                              # "(each dependent)"
  (?:as\s+best\s+(?:as\s+)?(?:can\s+be\s+)?understood\s*,\s*)?
  (?:(?:it|they|the\s+claims?(?:\s+\d+)?)\s+)?                        # "it is", "the claims are"
  ${IS_ARE}
  (?:being\s+|similarly\s+)?`

/** A disposition's start: "However, dependent claims 4-6 are being ". */
export const DISPOSITION_START = piece`${PARAGRAPH_START} ${SENTENCE_OPENER} ${CLAIM_WORD} ${DISPOSITION_CLAIMS}`

/** What a sentence after a disposition's start says: the first that fits wins. */
export const DISPOSITIONS: [Disposition['kind'], RegExp][] = [
  [
    'allowable', // 7.43
    pattern('i')`
      ${DISPOSITION_START} objected\s+to\s+as\s+being\s+dependent\s+(?:up)?on\s+(?:a\s+)?rejected\s+base\s+claim
    `,
  ],
  [
    'objected',
    pattern('i')`
      ${DISPOSITION_START} objected\s+to\b
    `,
  ],
  [
    'allowable-if', // "would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b)"
    pattern('i')`
      ${DISPOSITION_START}
      (?:(?:would|may|will)\s+be\s+)? (?:potentially\s+|considered\s+)? (?:allowable|allowed)
      (?:\s+over\s+(?:the\s+)?prior[-\s]+arts?(?:\s+of\s+record)?)?
      \s*,?\s*\(?\s*
      (?: if | upon | once | when | with | provided | but\s+for | subject\s+to | pending )\b
    `,
  ],
  [
    'allowed', // "are allowed", "are allowable" (the `said` group): not followed by a condition
    pattern('i')`
      ${DISPOSITION_START}
      (?:(?:would|may|will)\s+be\s+)? (?<said>allowed|allowable)\b
      (?! \s*,?\s*\(?\s* (?: if | upon | once | when | provided | but\s+for | subject\s+to | pending )\b )
    `,
  ],
  [
    'allowable-if', // "Claims 1, 9, and 17 contain allowable subject matter.": allowable over the art, other rejections aside
    pattern('i')`
      ${DISPOSITION_START} (?:contains?|includes?|recites?) \s+ (?<matter>allowable\s+subject\s+matter)
    `,
  ],
]

/**
 * Reasoning, not a disposition: "Claim 5 is allowable as it depends from allowed claim 4", "Claims 2-15
 * would be allowable because they depend on claim 1". (7.43's "dependent upon a rejected base claim" is
 * not this.)
 */
export const DEPENDENCY_REASONING = pattern('i')`
    \b(?:because|since|as) \s+ (?:it|they|each|the\s+claims?) \s+ (?:is\s+|are\s+)? (?:depends?|dependent|depending)\b
  | \bbased\s+on\s+(?:their|its)\s+dependen
  | \bby\s+virtue\s+of\s+(?:their|its)?\s*dependen
  | \bdue\s+to\s+(?:their|its)\s+dependen
  | \b(?:as\s+being\s+)?dependent\s+(?:on|from|upon)\s+(?:an?\s+|the\s+)?allow(?:ed|able)\b      # "dependent on an allowed claim"
  | \bdepends?\s+(?:on|from|upon)\s+(?:an?\s+|the\s+)?allow(?:ed|able)\b
  | \bat\s+least\s+(?:because|as)\b
  | \bfor\s+(?:at\s+least\s+)?(?:the\s+)?same\s+reasons?\b
`

/**
 * About an earlier action ("The objection to claim 7 is withdrawn", "Claim 9 was objected to"): not this
 * action's disposition. A heading doesn't decide it: a 7.43 statement may stand under Response to
 * Arguments. Not "depends from a withdrawn claim".
 */
export const ABOUT_AN_EARLIER_ACTION = pattern('i')`
    \bobjections?\b [^.]* \bwithdrawn\b                                                    # "The objection to claim 7 is withdrawn"
  | \bwithdr[ae]w(?:s|ing)?\s+ (?:the\s+|its\s+|all\s+|said\s+)? (?:(?:previous|prior)\s+)? (?:claim\s+)? objections?\b
  | \bwas\s+objected\b
  | \bpreviously\s+objected\b
`

/** The statutes a paragraph names, in order: "§ 101, § 112(b)". */
function statutes(text: string): string {
  // Not the art the claims are allowable over ("with regards to 35 U.S.C. 102 and 103"), nor
  // "interpretation of USC 112".
  const t = text.replace(/\b(?:with\s+)?regards?\s+to\b[^,;]*/gi, '').replace(/\binterpretation\s+(?:of|under)\s+(?:35\s*-?\s*)?(?:U\.?\s*S\.?\s*C\.?\s*)?§?\s*\d{3}(?:\s*\([a-f]\))?/gi, '')
  const out: string[] = []
  // "35 USC 101 and 112b": a statute also after "and", "or" or a comma, once one has been named.
  for (const m of t.matchAll(/(?:U\.?\s*S\.?\s*C\.?\s*§*|§|\bunder|\bof|\band|\bor|,)\s*(\d{3})\s*(\([a-z]\)|[a-f]\b)?/gi)) {
    if (!out.length && /^(?:and|or|,)/i.test(m[0])) continue
    const sub = (m[2] ?? '').replace(/[()]/g, '').toLowerCase()
    const s = m[1] === '112' && sub ? `§ 112(${sub})` : `§ ${m[1]}`
    if (/^§ 1(?:0[123]|12)/.test(s) && !out.includes(s)) out.push(s)
  }
  // "the 112 rejection", "102 rejection", "double patenting rejections"
  for (const m of t.matchAll(/\b(10[123]|112)\s*(\([a-f]\))?\s+rejections?\b/gi)) {
    const s = m[1] === '112' && m[2] ? `§ 112${m[2].toLowerCase()}` : `§ ${m[1]}`
    if (!out.includes(s)) out.push(s)
  }
  if (/double\s+patenting|terminal\s+disclaimer/i.test(t)) out.push('double patenting')
  // "112(b) or 35 U.S.C. 112 (pre-AIA)": the same rejection.
  return out.filter((s) => s !== '§ 112' || !out.some((o) => o.startsWith('§ 112('))).join(', ')
}

/**
 * Objections and allowable subject matter, read from the document's text wherever they are, sentence
 * by sentence. A paragraph is read as typed (the caret's too): it raises no warning.
 */
export function findDispositions(blocks: ClaimBlock[]): Disposition[] {
  const out: Disposition[] = []
  let section = -1
  blocks.forEach((b, at) => {
    const t = clean(b.text)
    if (!t) return
    if (startsSection(b, t)) {
      section = at
      return
    }
    // Sentence by sentence: "No claims are allowed. However, claims 9 and 16 are objected to as …"
    // "Regarding claim 14; claim 14 is allowable …"
    // but not "Claims 16-29; and 30-32 are allowed."
    for (const part of t.split(/(?<=\.)\s+(?=[A-Z])|(?<=;)\s*(?=(?:claims?|it)\b)/i)) {
      const sentence = part.replace(/(\d)\s*;\s*(?=(?:and\s+)?\d)/g, '$1, ')
      if (ABOUT_AN_EARLIER_ACTION.test(sentence) || REPLY_TO_APPLICANT.test(sentence)) continue
      for (const [kind, re] of DISPOSITIONS) {
        const m = re.exec(sentence)
        if (!m) continue
        const claims = m.groups!.fill ? null : sorted(expand(m.groups!.list ?? ''))
        if (claims && !claims.length) break
        if (kind !== 'allowable' && kind !== 'objected' && DEPENDENCY_REASONING.test(sentence)) break
        out.push({
          kind,
          section,
          at,
          text: t,
          claims,
          overcome: kind === 'allowable-if' ? statutes(sentence.slice(m.index + m[0].length)) : '',
          overArt: kind === 'allowed' && /\b(?:over|in\s+view\s+of)\s+(?:the\s+)?prior[-\s]+arts?\b/i.test(sentence),
          said: kind === 'allowed' ? (m.groups!.said!.toLowerCase() as 'allowed' | 'allowable') : m.groups!.matter ? 'subject matter' : '',
        })
        break
      }
    }
  })
  return out
}
