// A rejection's discussion: which claims a paragraph after the statement treats. "Regarding claim 4, …",
// "Claims 11 and 21 recite …", "14. The method of claim 8, …" (claim 14), "Dependent claims 2-15 are also
// rejected …". And, for a rejection written with no statement, the statute its wording speaks to.
import { addAll, expand } from '@/editor/claims/numbers'
import { CLAIM_LIST, CLAIM_WORD, PARAGRAPH_START, pattern, piece } from '@/editor/claims/patterns'
import { CLAIM_SUBHEADING } from '@/editor/claims/text'

// ─── The statute a statement-less rejection speaks to ─────────────────────────────────────────────

/**
 * A statute's own wording in a rejection's discussion, for a rejection written with no statement. The
 * first that fits wins (7.34.23 speaks of the written description, but rejects as indefinite).
 */
export const STATUTE_WORDING: [RegExp, string][] = [
  [
    // 7.34.03–7.34.12, 7.34.23
    pattern('i')`
        \bantecedent\s+basis\b | \bindefinite(?:ness)?\b | \brelative\s+term\b
      | \btrade\s*mark\b | \btrade\s+name\b | \bbroad\s+recitation\b
    `,
    '§ 112(b)',
  ],
  [
    pattern('i')`
      \bwritten\s+description\b | \benablement\b | \bnot\s+enabl | \bnew\s+matter\b | \bundue\s+experimentation\b
    `,
    '§ 112(a)',
  ],
  [
    pattern('i')`
      \bfurther\s+limit | \bimproper\s+dependent\b | \binclude\s+all\s+(?:of\s+)?the\s+limitations\b
    `,
    '§ 112(d)',
  ],
  [
    pattern('i')`
        \babstract\s+idea | \bjudicial(?:ly)?[-\s]+(?:recognized\s+)?exception | \blaws?\s+of\s+nature\b
      | \bnatural\s+phenomen | \bproducts?\s+of\s+nature\b | \bmental\s+process
      | \bpatent[-\s]+ineligible\b | \bnot\s+patent[-\s]+eligible\b | \bsignificantly\s+more\b
      | \bnon-?\s*statutory\b | \bpractical\s+application\b
    `,
    '§ 101',
  ],
]

/** The art's wording: only under a § 102 or § 103 heading, whose basis it takes. */
export const ART_WORDING = pattern('i')`
    \bdiscloses?\b | \bdisclosed\b | \bteach(?:es|ing)?\b | \btaught\b
  | \banticipat | \bobvious(?:ness)?\b | \bmodif(?:y|ied|ying)\b
`

/** The basis a paragraph's wording gives, under a heading with this basis ('' for none). */
export function wordingBasis(t: string, heading: string): string | null {
  for (const [re, basis] of STATUTE_WORDING) if ((!heading || basis.startsWith(heading)) && re.test(t)) return basis
  if (/^§ 10[23]/.test(heading) && ART_WORDING.test(t)) return heading
  return null
}

/** Every claim a paragraph names, but not as a parent: not "of claim 1", "depends from claim 1", "antecedent basis in claim 1". */
export const NAMED_CLAIMS = pattern('gi')`
  (?<! \b(?:of|from|on|upon|to)\s+ | \bbasis\s+in\s+ )
  ${CLAIM_WORD} \s+ ${CLAIM_LIST}
`

/** Every claim a paragraph names but a parent ("of claim 1", "depends from claim 1", "antecedent basis in claim 1"). */
export function namedClaims(t: string): Set<number> {
  const claims = new Set<number>()
  for (const m of t.matchAll(NAMED_CLAIMS)) addAll(claims, expand(m.groups!.list))
  return claims
}

// ─── The claims a paragraph treats ────────────────────────────────────────────────────────────────

/** A lead-in: "Regarding claim 4,", "With respect to independent claims 1 and 12", "As per claim 3". */
export const LEAD_IN_CLAIMS = pattern('i')`
  ${PARAGRAPH_START}
  (?:
    regarding | with\s+(?:respect|regards?)\s+to | in\s+regards?\s+to | as\s+(?:to|per|for|of|in) | per
  | referring\s+to | for | re:? | concerning | considering | turning\s+to | looking\s+at | in
  )\s+
  (?:the\s+)?
  (?:(?:independent|dependent|instant|system|method|product|apparatus|device|medium|process|composition)\s+){0,2}
  ${CLAIM_WORD} \s+ ${CLAIM_LIST}
`
/** After a lead-in's claims: "… and Claims 9 and 20 (each dependent)". */
export const AND_MORE_CLAIMS = pattern('i')`
  ^\s* (?:\([^)]*\))? \s*,?\s* and\s+ (?:independent\s+|dependent\s+)? ${CLAIM_WORD} \s+ ${CLAIM_LIST}
`
/** After a lead-in's claims: "(similarly claim 10 and 23)". */
export const SIMILARLY_CLAIMS = pattern('i')`
  ^\s*\( (?:and\s+|similarly\s+|also\s+|as\s+well\s+as\s+|likewise\s+) ${CLAIM_WORD} \s+ ${CLAIM_LIST} \)
`

/** A paragraph that starts with its claims: "Claims 11 and 21 recite", "Dependent claim 4:". */
export const CLAIMS_AS_SUBJECT_START = piece`
  ${PARAGRAPH_START} (?:Independent\s+|Dependent\s+)? (?:Claims?|Claim\(s\)|CLAIMS?)\s+ ${CLAIM_LIST}
`
const SUBJECT_START = pattern('i')`${CLAIMS_AS_SUBJECT_START}`
export const CLAIMS_AS_SUBJECT = pattern('i')`
  ${CLAIMS_AS_SUBJECT_START}
  \s*
  (?:
    [:;,.]
  | \s+(?:
      recites? | is | are | was | were | depends? | further | requires? | defines? | includes? | has | have
    | differs? | similarly | also | claims? | contains?
    | of\s+the\s+(?:instant|present|current|subject) | in\s+the\s+(?:instant|present)
    )\b
  | $
  )
`
/** A double patenting chart's line: "Claim 2:", the other patent's claim. */
export const CHART_CLAIM = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD} \s+ ${CLAIM_LIST} \s*:
`

/** A claim pasted into the discussion: "14. The method of claim 8, …", "1. A widget comprising …". */
export const PASTED_CLAIM = pattern('i')`
  ^\s* (?<n>\d{1,3}) \s*\.\s*                                                  # "14."
  (?:
    (?:The|An?)\s+ [^.]{0,80}? \b                                              # a dependent claim: "The method of claim 8"
    (?: of | according\s+to | as\s+(?:recited|claimed|defined|set\s+forth)\s+in | as\s+in )
    \s+ claim \s+ (?<parent>\d+)
  | (?:An?|The)\s+ [^.]{0,120}? \b(?:comprising|consisting|including|wherein)\b   # an independent claim: "A widget comprising"
  )
`
/** A claim's number on a line of its own ("40."), its text in the next paragraph. */
export const LONE_CLAIM_NUMBER = /^\s*(?<n>\d{1,3})\s*[.)]?\s*$/

/** A verdict on claims: "Claims 2-4 are therefore unpatentable", "Smith anticipates claim 5". */
export const VERDICTS = [
  pattern('gi')`
    ${CLAIM_WORD} \s+ ${CLAIM_LIST}
    \s+ (?:is|are|is\/are) \s+ (?:therefore\s+|thus\s+|also\s+)? (?:considered\s+|deemed\s+|held\s+)?
    (?: anticipated | obvious | unpatentable | indefinite | subject\s+to\s+(?:the\s+)?(?:same\s+)?rejections? )\b
  `,
  pattern('gi')`
    \b(?:render(?:s|ed)?\s+obvious|anticipates?) \s+ (?:the\s+)?(?:instant\s+|present\s+)? ${CLAIM_WORD} \s+ ${CLAIM_LIST}
  `,
]
/** "Claims 2-15 are also rejected", "Claim 6 is similarly rejected". */
export const ALSO_REJECTED = pattern('gi')`
  ${CLAIM_WORD} \s+ ${CLAIM_LIST}
  \s+ (?:(?:is|are|stand|stands)\s+)? (?:also\s+|similarly\s+|likewise\s+|therefore\s+|thus\s+)? rejected\b
`
/** "Claim 1 is taught as above.": a pointer back to the parent claim, not a treatment of it. */
export const POINTER_BACK = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD} \s+ ${CLAIM_LIST}
  \s+ (?:is|are|was|were|has\sbeen|have\sbeen)
  \s+ (?:taught|met|addressed|discussed|shown|disclosed|rejected)
  \s+ (?:as\s+)? (?:above|previously|supra)
`

/** A pasted claim's number: "14. The method of claim 8, …" is 14 (a parent is a lower number). */
export function pastedClaim(text: string): number | null {
  const m = PASTED_CLAIM.exec(text)
  if (!m || (m.groups!.parent && Number(m.groups!.parent) >= Number(m.groups!.n))) return null
  return Number(m.groups!.n)
}

/** The claims a discussion paragraph treats. `dp`: the rejection is double patenting. */
export function treated(t: string, dp: boolean, pendingLone: number | null): Set<number> {
  const got = new Set<number>()
  const sub = CLAIM_SUBHEADING.exec(t)
  // Double patenting charts paste the other patent's claims too ("Claim 2: wherein …", "1. A …").
  if (sub && !dp) addAll(got, expand(sub.groups!.list))
  const back = POINTER_BACK.test(t)
  // A paragraph that starts lowercase continues a sentence split across paragraphs.
  const split = /^\s*[a-z]/.test(t)
  if (!back && !split) {
    const lead = LEAD_IN_CLAIMS.exec(t)
    if (lead) {
      const rest = t.slice(lead[0].length)
      // "Regarding Claims 1, 12, and 23 (each independent) and Claims 9 and 20 (each dependent)"
      const more = AND_MORE_CLAIMS.exec(rest)
      if (more) addAll(got, expand(more.groups!.list))
      // "Regarding claim 1 (similarly claim 10 and 23)"
      const par = SIMILARLY_CLAIMS.exec(rest)
      if (par) addAll(got, expand(par.groups!.list))
      addAll(got, expand(lead.groups!.list))
    } else {
      const subject = CLAIMS_AS_SUBJECT.exec(t)
      const head = subject && SUBJECT_START.exec(t)
      // Not "Claim 2, upon which claim 6 depends, …"; not a chart's "Claim 2:" in double patenting.
      const which = head && /^\s*,?\s*(?:upon|on|from)\s+which/i.test(t.slice(head[0].length))
      const chart = dp && CHART_CLAIM.test(t)
      if (subject && !which && !chart) addAll(got, expand(subject.groups!.list))
    }
  }
  if (!dp) {
    // "12/13. The fiber trough of claim 8, …"
    const slash = /^\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*\.\s*(?:The|An?)\s/.exec(t)
    if (slash) addAll(got, [Number(slash[1]), Number(slash[2])])
    // "14. The method of claim 8, …": claim 14 (a parent is a lower number).
    const pasted = pastedClaim(t)
    if (pasted !== null) got.add(pasted)
    // "40." on a line of its own, then the claim's text.
    if (pendingLone !== null && /^(?:The|An?)\s/.test(t)) got.add(pendingLone)
  }
  for (const rx of dp ? [ALSO_REJECTED] : [ALSO_REJECTED, ...VERDICTS]) for (const m of t.matchAll(rx)) addAll(got, expand(m.groups!.list))
  // "Regarding Claim 12-15 and 20 Canceled"
  if (/\b(?:cancell?ed|withdrawn)\b/i.test(t.slice(0, 120)) && t.length < 160) got.clear()
  return got
}
