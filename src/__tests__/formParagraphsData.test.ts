// @vitest-environment node
// Invariants of the committed src/data/form-paragraphs.json (rebuild: npm run build:fp).
import { readFileSync, readdirSync } from 'node:fs'
import data from '@/data/form-paragraphs.json'
import { isField, type FormParagraphData } from '@/types/formParagraph'

const { paragraphs, source } = data as unknown as FormParagraphData
const byId = new Map(paragraphs.map((p) => [p.id, p]))

describe('form-paragraphs.json', () => {
  it('records its source', () => {
    expect(source.url).toMatch(/mpep-9095-Form-Paragraph-Chapter\.html$/)
    expect(source.lastModified).toMatch(/^\d\d\/\d\d\/\d{4}/)
    expect(source.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('has unique, trimmed ids in order', () => {
    expect(paragraphs.length).toBeGreaterThan(800)
    expect(byId.size).toBe(paragraphs.length)
    for (const p of paragraphs) expect(p.id).toBe(p.id.trim())
  })

  it('has a field entry with a prompt for exactly the brackets used', () => {
    for (const p of paragraphs) {
      const used = [...new Set(p.blocks.flatMap((b) => b.runs.filter(isField).map((r) => r.field)))].sort((a, b) => a - b)
      expect(p.fields.map((f) => f.n), p.id).toEqual(used)
      for (const f of p.fields) {
        expect(f.prompt.length, `${p.id}[${f.n}]`).toBeGreaterThan(0)
        expect(f.prompt.length).toBeLessThanOrEqual(255)
      }
    }
  })

  it('has clean runs: no markdown markers, line breaks or empty text', () => {
    for (const p of paragraphs) {
      expect(p.blocks.length, p.id).toBeGreaterThan(0)
      for (const b of p.blocks) {
        for (const r of b.runs) {
          if (isField(r)) continue
          expect(r.text, p.id).not.toMatch(/\n|\*\*|^$/)
          expect(r.text, p.id).not.toMatch(/(^|[^_])__[^_]/) // (signature lines of underscores are fine)
          expect(r.text, p.id).not.toMatch(/ {2}/)
        }
      }
    }
  })

  it('has no space after an opening quote (the page puts a line break between “ and a bold [1])', () => {
    for (const p of paragraphs) expect(p.text, p.id).not.toMatch(/“ /)
    expect(byId.get('7.34.03')!.text).toMatch(/^The term “\[1\]” in claim \[2\]/)
    expect(byId.get('7.34.23')!.text).toMatch(/^Claim limitation "\[1\]" invokes/)
    expect(byId.get('24.19.26')!.text).toMatch(/Defective" dated \[1\]/)
    expect(byId.get('24.07')!.text).toMatch(/contains a "Sequence Listing/) // a quote the page never closes
  })

  it('has prerequisites that point at real form paragraphs', () => {
    for (const p of paragraphs) for (const r of p.prerequisites) for (const id of r.ids) expect(byId.has(id), `${p.id}→${id}`).toBe(true)
  })

  it('matches known content', () => {
    expect(byId.get('7.15.aia')!.text).toBe('Claim(s) [1] is/are rejected under 35 U.S.C. 102 [2] as being [3] by [4].')
    expect(byId.get('7.15.aia')!.fields[0].prompt).toBe('Insert the claim numbers which are under rejection.')
    expect(byId.get('7.07.aia')!.text).toMatch(/A person shall be entitled to a patent unless—$/)
    expect(byId.get('8.23.03')).toBeDefined() // "08.23.03" on the page
  })
})

describe('category trees', () => {
  // Ids the trees list that the current MPEP no longer has (shown greyed in the panel). Snapshotted so a
  // rebuild that changes the set is noticed.
  it('lists the same unresolved ids as before', () => {
    const dir = 'src/components/form-paragraphs'
    const result: Record<string, string[]> = {}
    for (const f of readdirSync(dir).filter((n) => /^(categories|categories-aia|alphabetical|subject)\.ts$/.test(n)).sort()) {
      const ids = [...readFileSync(`${dir}/${f}`, 'utf8').matchAll(/fp\('([^']+)'/g)].map((m) => m[1])
      result[f] = [...new Set(ids.filter((i) => !byId.has(i)))].sort()
    }
    expect(result).toMatchSnapshot()
  })
})
