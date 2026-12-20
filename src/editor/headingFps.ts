// Form paragraphs that are just a section heading, and the heading that stands in for each. Examiners
// put in the section heading (Categories tab, or typed) instead of the form paragraph: "Claim
// Interpretation" in 917 real actions, 7.30.03.h in 11. So a document (or an insert) with that heading
// meets a requirement for the form paragraph, in the insert card and in the Outline's check.

export const HEADING_FPS: Readonly<Record<string, string>> = {
  '7.30.03.h': 'Claim Interpretation',
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The form paragraph a heading with this text stands in for, or null. */
export function fpForHeading(text: string): string | null {
  const t = norm(text)
  if (!t) return null
  for (const [id, heading] of Object.entries(HEADING_FPS)) if (norm(heading) === t) return id
  return null
}

/** Adds the headings standing in for form paragraphs to `found` (id → blocks): a "Claim Interpretation" heading is 7.30.03.h. */
export function withHeadingFps(found: Map<string, number[]>, blocks: readonly { text: string; heading: boolean }[]): Map<string, number[]> {
  blocks.forEach((b, i) => {
    const id = b.heading ? fpForHeading(b.text) : null
    if (!id) return
    const at = found.get(id) ?? []
    if (!at.includes(i)) at.push(i)
    found.set(id, at)
  })
  return found
}
