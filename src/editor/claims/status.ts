// The claims' status, as the action states it: "Claims 1-20 are pending", "Claim 6 has been canceled",
// "Claims 11-20 are withdrawn from further consideration".
import { expand, sorted } from '@/editor/claims/numbers'
import { CLAIM_LIST, CLAIM_WORD, pattern, piece } from '@/editor/claims/patterns'
import { clean, type ClaimBlock } from '@/editor/claims/text'

/** What the action says of the claims' status. */
export interface ClaimStatus {
  /** The claims it calls pending (or presented for, or under, examination); null when it says none. */
  pending: number[] | null
  /** The paragraph that says so. */
  pendingAt: number | null
  /** Canceled claims, and the paragraph that says so. */
  canceled: Map<number, number>
  /** Withdrawn claims (from consideration, or pending but not examined), and the paragraph that says so. */
  withdrawn: Map<number, number>
}

/** "claims", "new claim", "independent claims". */
export const STATUS_CLAIM_WORD = piece`(?:(?:new|independent|dependent|original)\s+)? ${CLAIM_WORD} \s*`
/** The list, maybe in brackets: "Claims (1-14) are presented for examination". */
export const STATUS_LIST = piece`\(? ${CLAIM_LIST} \)? \s*,?\s*`
/** The list right before its verb: not "amended claims 1-5 and 9, canceled claim 6" (claims 1-5 aren't canceled). */
export const LIST_BEFORE_VERB = piece`\(? ${CLAIM_LIST} \)? \s+`

/** "Claims 1-20 are pending", "… remain pending", "… are currently pending", "… are presented for examination". */
export const PENDING = pattern('i')`
  ${STATUS_CLAIM_WORD} ${STATUS_LIST}
  (?:is|are|is\/are|remain|remains)? \s* (?:currently\s+|now\s+|still\s+)?
  (?:pending|presented\s+for\s+examination)\b
`
/** "Claims 1-14 are under examination", "… being examined", "… examined on the merits". */
export const EXAMINED = pattern('i')`
  ${STATUS_CLAIM_WORD} ${STATUS_LIST}
  (?:(?:is|are|have\s+been|has\s+been|will\s+be)\s+)? (?:currently\s+)?
  (?:under\s+examination|being\s+examined|examined\s+on\s+the\s+merits|under\s+consideration)\b
`
/** "Claims 2 and 3 have been canceled", "Claim 6 is cancelled", "canceled claims 2 and 3", "cancellation of claim 4". */
export const CANCELED = [
  pattern('gi')`
    ${STATUS_CLAIM_WORD} ${LIST_BEFORE_VERB}
    (?:(?:is|are|have\s+been|has\s+been|was|were|had\s+been)\s+)? (?:previously\s+|now\s+)? cancell?ed\b
  `,
  pattern('gi')`
    \bcancell?(?:ed|ing|ation\s+of)\s+ ${STATUS_CLAIM_WORD} ${STATUS_LIST}
  `,
]
/**
 * "Claims 11-20 are withdrawn from further consideration", "Claims 1-20 are pending, with claims 1-15
 * (being previously) withdrawn", "Group II: claims 11, 13-18 and 21, drawn to … is withdrawn". Not "Claims
 * 28-46, previously withdrawn …, require all the limitations of an allowable claim" (rejoined: the comma).
 */
export const WITHDRAWN = [
  pattern('gi')`
    ${STATUS_CLAIM_WORD} ${LIST_BEFORE_VERB}
    (?:(?:is|are|remain|remains|have\s+been|has\s+been|stand|stands)\s+)? (?:currently\s+|now\s+|previously\s+)? withdrawn\b
  `,
  pattern('gi')`
    \bwith\s+ ${STATUS_CLAIM_WORD} ${LIST_BEFORE_VERB}
    (?:being\s+)? (?:currently\s+|now\s+|previously\s+)? withdrawn\b
  `,
  pattern('gi')`
    \bgroup\s+[IVX\d]+ \s*[:,(]?\s*\(? ${STATUS_CLAIM_WORD} ${STATUS_LIST} \)?     # "Group II: claims 11, 13-18 and 21"
    [^.]*? \b(?:is|are)\s+withdrawn\b
  `,
]
/**
 * Before a cancellation or withdrawal: it's of a rejection, objection or allowability, not the claims.
 * "The rejection of claims 1-3 is withdrawn", "The 35 USC 112(b) of claim 20 has been withdrawn", "The
 * previously indicated allowable subject matter (i.e. claims 3, 10 and 17) has been withdrawn", "The
 * indicated allowability of claim 18 … is withdrawn".
 */
export const ABOUT_A_GROUND = pattern('i')`
    \b(?: rejections? | objections? | allowab\w* | U\.?\s*S\.?\s*C\.? | § )
  | \b(?:10[123]|112)\b
`

const claimsOf = (list: string) => sorted(expand(list.replace(/;/g, ',')))

/** The claims' status, from the first sentence that says which are pending, and every cancellation and withdrawal. */
export function findClaimStatus(blocks: ClaimBlock[]): ClaimStatus {
  const status: ClaimStatus = { pending: null, pendingAt: null, canceled: new Map(), withdrawn: new Map() }
  const seen: { examined: number[] | null } = { examined: null }
  blocks.forEach((b, at) => {
    const t = clean(b.text)
    if (!t) return
    // "Claims 19, 21 and new claim 48 are pending": one list.
    for (const part of t.split(/(?<=[.;])\s+(?=[A-Z])/)) {
      const sentence = part.replace(/(,|\band)\s+(?:new(?:ly\s+added)?\s+)claims?\s+(?=\d)/gi, '$1 ')
      if (!status.pending && !/\b(?:were|previously)\s+pending\b/i.test(sentence)) {
        const m = PENDING.exec(sentence)
        if (m) {
          status.pending = claimsOf(m.groups!.list)
          status.pendingAt = at
        }
      }
      if (!seen.examined) {
        const m = EXAMINED.exec(sentence)
        if (m) seen.examined = claimsOf(m.groups!.list)
      }
      const mark = (res: RegExp[], into: Map<number, number>) => {
        for (const re of res) {
          for (const m of sentence.matchAll(re)) {
            if (ABOUT_A_GROUND.test(sentence.slice(0, m.index))) continue
            for (const c of claimsOf(m.groups!.list)) if (!into.has(c)) into.set(c, at)
          }
        }
      }
      mark(CANCELED, status.canceled)
      mark(WITHDRAWN, status.withdrawn)
    }
  })
  // Pending but not under examination: withdrawn ("Claims 1-22 are pending and claims 1-14 are under examination").
  const examined = seen.examined
  if (status.pending && examined && status.pendingAt !== null) {
    for (const c of status.pending) if (!examined.includes(c) && !status.canceled.has(c) && !status.withdrawn.has(c)) status.withdrawn.set(c, status.pendingAt)
  }
  if (!status.pending && examined) status.pending = examined
  return status
}
