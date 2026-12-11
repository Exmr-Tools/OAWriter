// Claim numbers: reading a list the action types ("1-3, 5 and 7") and writing one back ("1–3, 5, 7").

/** The claim numbers in "1-3, 5 and 7": ranges expanded. */
export function expand(s: string): Set<number> {
  const out = new Set<number>()
  for (const m of s.matchAll(/(\d+)\s*(?:[-–—−]|through|to)\s*(\d+)|(\d+)/g)) {
    const [lo, hi] = m[1] ? [Number(m[1]), Number(m[2])] : [Number(m[3]), Number(m[3])]
    if (lo > 0 && lo <= hi && hi - lo < 300) for (let n = lo; n <= hi; n++) out.add(n)
  }
  return out
}

/** "1–3, 5, 7–9". */
export function formatClaims(claims: Iterable<number>): string {
  const s = [...new Set(claims)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < s.length; ) {
    let j = i
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
    parts.push(i === j ? String(s[i]) : `${s[i]}–${s[j]}`)
    i = j + 1
  }
  return parts.join(', ')
}

export const addAll = (to: Set<number>, from: Iterable<number>) => {
  for (const n of from) to.add(n)
}

/** In order: [3, 1, 2] → [1, 2, 3]. */
export const sorted = (claims: Iterable<number>) => [...claims].sort((a, b) => a - b)
