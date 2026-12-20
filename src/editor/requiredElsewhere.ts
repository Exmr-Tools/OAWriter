// Required form paragraphs that belong somewhere else in the action, not next to the paragraph that
// needs them. The insert card doesn't insert these (decision 2026-12-19, option C in
// docs/design/fp-elsewhere-designs.html); the Outline lists them while they're missing.
//
// A short explicit list, not worked out from the Categories trees: the trees flag 103 requirements as
// "under other headings", but in 15,006 real actions only these sit away from the paragraph that needs
// them (everything else shares its heading 79–99% of the time).

export interface Elsewhere {
  /** The required form paragraph. */
  id: string
  /** Only when this form paragraph needs it (absent: whoever needs it). */
  for?: string
  /** Where it goes, for the Outline notice ("AIA status"). */
  where: string
  /** Why it's on the list. */
  why: string
}

export const REQUIRED_ELSEWHERE: readonly Elsewhere[] = [
  {
    id: '7.03.aia',
    where: 'AIA status',
    why: 'The status section at the top (under "Notice of Pre-AIA or AIA Status"): the first form paragraph in 94% of real actions, under the same heading as 7.21.aia in 2%. 24 AIA form paragraphs require it.',
  },
  ...['7.30.03.h', '7.30.03', '7.30.05', '7.30.06'].map((id) => ({
    id,
    for: '7.34.23',
    where: 'Claim Interpretation',
    why: '7.34.23 (112(b) for a 112(f) limitation) needs the claim interpretation set out first, in the Claim Interpretation section, not the 112 one.',
  })),
]

/** Whether `id`, required by `by`, goes somewhere else (and isn't inserted with `by`). */
export function requiredElsewhere(id: string, by: string): Elsewhere | undefined {
  return REQUIRED_ELSEWHERE.find((e) => e.id === id && (e.for === undefined || e.for === by))
}
