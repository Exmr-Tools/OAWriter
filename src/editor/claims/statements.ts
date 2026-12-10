// Rejection statements: "Claim(s) 1-3 is/are rejected under 35 U.S.C. 103 as being unpatentable over
// Smith …", and what a statement says: its statute ("§ 103") and its prior art ("Smith").
import { CLAIM_LIST, CLAIM_WORD, IS_ARE, LIST_BEING_TYPED, OPEN_BRACKET, PARAGRAPH_START, pattern, piece } from '@/editor/claims/patterns'
import type { ClaimBlock } from '@/editor/claims/text'
import type { RawGround } from '@/editor/claims/rejections'

/** After "rejected": not its reasoning ("rejected as being dependent …", "by virtue of …"). */
export const NOT_DEPENDENCY = piece`
  (?!\s+(?:
    as\sbeing\s(?:directly\s|indirectly\s|directly\sor\sindirectly\s)?dependent
  | by\svirtue
  | for\s(?:the\s)?same
  | because\sthey\sdepend
  | due\sto\s(?:their\s)?dependency
  | based\son\s(?:their\s)?dependency
  ))`

/** After "rejected": a basis within 120 characters. */
export const NAMES_A_BASIS = piece`
  (?=.{0,120}?(?:
    under\s+(?:pre-AIA\s+)?35                 # "under 35 U.S.C. 103", "under pre-AIA 35 …"
  | under\s+(?:§\s*)?1\d\d\b                  # "under § 103"
  | 35\s+U\.?S\.?C
  | on\sthe\s(?:ground|basis)                 # "on the ground of nonstatutory double patenting"
  | double\spatenting
  | unpatentable | anticipated | obvious
  | \bover\s+[A-Z(]                           # "over Smith"
  | \bby\s+[A-Z(]                             # "by Smith"
  ))`

/**
 * A rejection statement: "Claim(s) 1-3 is/are rejected under 35 U.S.C. 103 …". Also "Claim1", "Claim(s)
 * (1-7, 12-21)", "Claims 1 and dependent claims 2-8", "Claim 4 and alternately claim 3", "Claim 5 in
 * addition to Claims 1-4", "Claim 13 of the instant application", "…, as best as can be understood, are
 * rejected", the typos "reject" / "ejected", and a claim list still being typed.
 */
export const REJECTION_STATEMENT = pattern('i')`
  ${PARAGRAPH_START}
  ${CLAIM_WORD} ${OPEN_BRACKET} ${CLAIM_LIST} ${LIST_BEING_TYPED} [)\]]?           # "Claims 1-3", "Claim(s) (1-7, 12-21)"
  (?:                                                                             # "and dependent claims 2-8"
    \s*,?\s+ (?:and|in\s+addition\s+to) \s+ (?:alternatively\s+|alternately\s+|dependent\s+)?
    ${CLAIM_WORD} \s+ (?<alt>\d(?:[\d\s,\-–−]*\d)?)
  )?
  (?:\s+of\s+the\s+(?:instant|present)\s+application)?
  \s* (?<paren>\((?:[^()]|\([^()]*\))*\)\s*)?                                     # "(and claims 2-12 at least due to dependency)"
  ,?\s*
  (?:                                                                             # "as best as can be understood, "
    (?:insofar\s+as|as\s+best(?:\s+as)?(?:\s+can\s+be)?\s+understood|as\s+far\s+as)[^,]{0,60},\s*
  )?
  ${IS_ARE} (?:\w+\s+){0,2}? (?:rejected|reject|ejected)\b                       # "is/are rejected", "stand rejected"
  ${NOT_DEPENDENCY} ${NAMES_A_BASIS}
`

/** A statement whose claims are still the fill-in, "Claim [ 1 ] is/are rejected under …", or empty ("Claims  is/are …"). */
export const UNFILLED_STATEMENT = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD}
  \s* (?:\[\s+\d+\s+\])?                  # the fill-in's "[ 1 ]"
  \s* (?:\([^)]*\)\s*)?
  ${IS_ARE} (?:\w+\s+){0,2}? rejected\b ${NAMES_A_BASIS}
`

/**
 * A statement that leaves its statute to the heading: "Claim(s) 1-2, 4-10 is/are rejected." Read only
 * under a heading that names one.
 */
export const STATUTELESS_STATEMENT = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD} ${OPEN_BRACKET} ${CLAIM_LIST} [)\]]? \s*,?\s*
  ${IS_ARE} rejected
  (?: [.:](?:\s|$) | \s+as\s+follows | \s+for\s+the\s+following )      # "rejected.", "rejected as follows:"
`

/** An objection or allowance: "Claims 2 and 4 are objected to", "Claim 5 would be allowable". It ends a rejection. */
export const OBJECTION_OR_ALLOWANCE = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD} \s+ ${CLAIM_LIST}
  \s*,?\s+ (?:(?:is\/are|are|is|would\sbe|stand|stands)\s+)?
  (?:objected|allowed|allowable)\b
`

/** The statute or doctrine a statement names: "§ 103", "§ 112(b)", "§ 102/103", "Double patenting". */
export function basisOf(statement: string): string {
  if (/double patenting/i.test(statement)) return 'Double patenting'
  const sections = [...statement.matchAll(/(?:U\.?\s*S\.?\s*C\.?\s*§*|§|\bunder)\s*(\d{3})\s*(\([a-z]\))?/gi)].map((m) => [m[1], (m[2] ?? '').toLowerCase()])
  if (!sections.length) return ''
  const nums = [...new Set(sections.map(([n]) => n))]
  if (nums.includes('102') && nums.includes('103')) return '§ 102/103'
  const [n, sub] = sections[0]
  return n === '112' && sub ? `§ 112${sub}` : `§ ${n}`
}

/** A statement's basis, or its heading's when it names none ("Claims 1-3 are rejected."). */
export function groundBasis(g: RawGround, blocks: ClaimBlock[]): string {
  return basisOf(g.text) || (g.section >= 0 ? basisOf(blocks[g.section].text) : '')
}

/** Two bases that can be the same rejection: "§ 112" and "§ 112(b)", "§ 102/103" and "§ 103", or one unknown. */
export const sameBasis = (a: string, b: string) =>
  !a || !b || a.startsWith(b) || b.startsWith(a) || (a === '§ 102/103' && /^§ 10[23]$/.test(b)) || (b === '§ 102/103' && /^§ 10[23]$/.test(a))

// Words that aren't a reference's name: "US Pat 9371153 issued to Nouri" → "Nouri".
export const NOT_A_NAME = /^(?:u\.?s\.?|us|usp(?:n|ub)?|pg-?pub|pre-?grant|pub(?:lication)?|no|nos|patent|pat|application|appl|app|issued|to|et|al|the|modified|above|combination|published|on|of|and|cited|by|applicant|applicants|npl|wo|ep|cn|jp|kr|de|a\d|b\d|[a-z])\.?$/i

/**
 * The prior art a statement relies on, as reference names: "Smith (US …) in view of Jones et al." →
 * "Smith, Jones". '' for double patenting, or when a name doesn't come out clean.
 */
export function priorArtOf(statement: string): string {
  if (/double patenting/i.test(statement)) return ''
  const m = /\b(?:unpatentable|obvious|anticipated|rejected)\s+(?:over|by)\s*:?\s+(.*)$/i.exec(statement)
  if (!m || /^\[\s*\d+\s*\]/.test(m[1])) return ''
  let s = m[1]
  for (let i = 0; i < 3; i++) s = s.replace(/\([^()]*\)/g, ' ')
  s = s
    .replace(/,?\s*(?:here(?:in)?\s*after|hereinafter|herein|referred\s+(?:to\s+)?as)\b[^,;]*/gi, ' ')
    // "Ma as applied to claims 1, 3-5 above, and further in view of Leabman"
    .replace(/\s+as\s+(?:applied|set\s+forth|discussed)\s+(?:to|in|above)(?:\s+claims?\s+\d+(?:\s*(?:[-–,]|and)\s*\d+)*)?(?:\s+above)?/gi, ' ')
    .replace(/\bet\s+al\.?,?/gi, ' ')
    .replace(/[“”"‘’']/g, '')
  // The sentence ends at ". " (but not "U.S. "), ";", or the evidence and reasons after the art.
  s = s.split(/(?<!\b[A-Z])\.(?:\s|$)|;|\s+as\s+evidenced\b|\s+(?:for|because|since|wherein|which)\s/)[0]
  const names = s
    .split(/,|\s+(?:and\s+)?(?:further\s+)?in\s+(?:further\s+)?view\s+of\s+|\s+and\s+|&|\s+(?:as\s+)?modified\s+(?:by\s+)?|\s+[—–]\s+/i)
    .map((x) =>
      x
        .split(/\s+/)
        .filter((w) => w && !/\d/.test(w) && !NOT_A_NAME.test(w))
        .join(' ')
        .replace(/[.,:]+$/, ''),
    )
    .filter(Boolean)
  // A name is one to three capitalized words ("Gilat-Schmidt", "Von Arx", "Xu WenHao").
  if (!names.length || names.some((n) => !/^[A-Z][\w’'-]*(?:\s+[A-Z][\w’'-]*){0,2}$/.test(n))) return ''
  return [...new Set(names)].join(', ')
}
