// Reading the claims out of an office action's text: what the Outline and Claims tabs show. Design and
// checks: docs/outline-claims.md. Each part in its own file:
//
//   text.ts          the document as the readers see it: paragraphs, section headings
//   numbers.ts       claim lists: "1-3, 5 and 7" → 1, 2, 3, 5, 7 → "1–3, 5, 7"
//   patterns.ts      the pattern pieces the readers share ("claim(s)", a claim list, "is/are")
//   statements.ts    rejection statements, their statute and prior art
//   discussion.ts    the claims a rejection's discussion treats
//   rejections.ts    each rejection: its statement and discussion (findClaims)
//   dispositions.ts  objections, allowable and allowed claims (findDispositions)
//   status.ts        pending, canceled and withdrawn claims (findClaimStatus)
//   findings.ts      the checks behind the notices, by kind: mistakes, contradictions, to-dos
//   wording.ts       every sentence the tabs show
//
// The Outline (src/editor/outline.ts) and the Claims tab (src/editor/claimList.ts) put them together.

export { clean, FIGURE_CAPTION, type ClaimBlock } from '@/editor/claims/text'
export { expand, formatClaims } from '@/editor/claims/numbers'
export { basisOf, priorArtOf } from '@/editor/claims/statements'
export { findClaims, type Claims, type Ground, type Unstated } from '@/editor/claims/rejections'
export { findDispositions, type Disposition } from '@/editor/claims/dispositions'
export { findClaimStatus, type ClaimStatus } from '@/editor/claims/status'
export { dispositionConflicts, dispositionWarnings, type Conflict } from '@/editor/claims/findings'
export * from '@/editor/claims/wording'
