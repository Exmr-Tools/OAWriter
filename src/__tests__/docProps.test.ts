// @vitest-environment node

import { readFileSync } from 'node:fs'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { fileNameFor, formatAppNumber, getCustomProps, setCustomProps } from '@/editor/docProps'
import { buildCustomXml, ensureCustomPropsParts, readCustomProps, setPropsInCustomXml } from '@/editor/docPropsXml'

const CT = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'
const RELS =
  '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="x/officeDocument" Target="word/document.xml"/></Relationships>'

function minimalDocx(extra: Record<string, string> = {}) {
  return zipSync({
    '[Content_Types].xml': strToU8(CT),
    '_rels/.rels': strToU8(RELS),
    'word/document.xml': strToU8('<w:document/>'),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v)])),
  })
}

describe('custom.xml helpers', () => {
  it('builds and reads back properties, escaping XML', () => {
    const xml = buildCustomXml({ FormattedApplicationNumber: '17/123,456', Note: 'a < b & "c"' })
    expect(readCustomProps(xml)).toEqual({ FormattedApplicationNumber: '17/123,456', Note: 'a < b & "c"' })
  })

  it('replaces an existing property in place and keeps others verbatim', () => {
    const before =
      '<Properties xmlns="x" xmlns:vt="y">' +
      '<property fmtid="{F}" pid="2" name="IsAIA"><vt:bool>true</vt:bool></property>' +
      '<property fmtid="{F}" pid="7" name="HeaderArtUnit"><vt:lpwstr>1111</vt:lpwstr></property></Properties>'
    const after = setPropsInCustomXml(before, { HeaderArtUnit: '1234', FormattedApplicationNumber: '17/123,456' })
    expect(after).toContain('<property fmtid="{F}" pid="2" name="IsAIA"><vt:bool>true</vt:bool></property>')
    expect(after).toContain('pid="7" name="HeaderArtUnit"><vt:lpwstr>1234</vt:lpwstr>')
    expect(after).toMatch(/pid="8" name="FormattedApplicationNumber"/)
    expect(readCustomProps(after).HeaderArtUnit).toBe('1234')
  })

  it('adds the content type and relationship only once', () => {
    const once = ensureCustomPropsParts(CT, RELS)
    expect(once.contentTypes).toContain('PartName="/docProps/custom.xml"')
    expect(once.rels).toMatch(/Id="rId2"[^>]*custom-properties/)
    expect(ensureCustomPropsParts(once.contentTypes, once.rels)).toEqual(once)
  })
})

describe('setCustomProps / getCustomProps on .docx bytes', () => {
  it('creates custom.xml in a package that has none', () => {
    const out = setCustomProps(minimalDocx(), { HeaderArtUnit: '1234' })
    expect(getCustomProps(out)).toEqual({ HeaderArtUnit: '1234' })
    const files = unzipSync(out)
    expect(strFromU8(files['[Content_Types].xml'])).toContain('/docProps/custom.xml')
    expect(strFromU8(files['_rels/.rels'])).toContain('docProps/custom.xml')
    expect(strFromU8(files['word/document.xml'])).toBe('<w:document/>')
  })

  it('updates an existing custom.xml', () => {
    const start = setCustomProps(minimalDocx(), { HeaderArtUnit: '1111', Other: 'keep' })
    expect(getCustomProps(setCustomProps(start, { HeaderArtUnit: '1234' }))).toEqual({ HeaderArtUnit: '1234', Other: 'keep' })
  })
})

describe('application number helpers', () => {
  it('formats 8 digits the way the header shows them', () => {
    expect(formatAppNumber('17123456')).toBe('17/123,456')
    expect(formatAppNumber(' 17/123456 ')).toBe('17/123,456')
    expect(formatAppNumber('17/123,456')).toBe('17/123,456')
    expect(formatAppNumber('PCT/US2024')).toBe('PCT/US2024')
  })

  it('names downloads by the digits', () => {
    expect(fileNameFor('17/123,456')).toBe('17123456.docx')
    expect(fileNameFor('')).toBe('office-action.docx')
  })
})

describe('committed template (public/templates/oa-template.docx)', () => {
  const files = unzipSync(new Uint8Array(readFileSync('public/templates/oa-template.docx')))
  const text = (n: string) => strFromU8(files[n])

  it('has placeholder header properties', () => {
    expect(readCustomProps(text('docProps/custom.xml'))).toEqual({
      FormattedApplicationNumber: 'XX/XXX,XXX',
      HeaderArtUnit: 'XXXX',
    })
    const headers = Object.keys(files).filter((n) => /^word\/header\d+\.xml$/.test(n)).map(text).join('')
    expect(headers).toContain('DOCPROPERTY')
    expect(headers).toContain('XX/XXX,XXX')
  })

  it('has an empty body with the insertion point, and keeps the numbering and styles', () => {
    const doc = text('word/document.xml')
    expect(doc.match(/<w:p[ >]/g)).toHaveLength(1)
    expect(doc).toContain('w:name="next_fp_insert_point"')
    expect(doc).toContain('<w:sectPr')
    expect(text('word/numbering.xml')).toContain('<w:abstractNum')
    expect(text('word/styles.xml')).toContain('w:styleId="ListParagraph"')
  })

  it('carries no case or user data', () => {
    expect(Object.keys(files).some((n) => n.startsWith('customXml/'))).toBe(false)
    const all = Object.values(files).map((v) => strFromU8(v)).join('')
    // (scripts/make-template.mjs refuses to write if any identifier from its source survives)
    expect(all).not.toContain('uspto.gov')
    expect(text('docProps/core.xml')).toContain('<dc:creator></dc:creator>')
  })
})
