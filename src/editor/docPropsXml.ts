// Pure-string helpers for docProps/custom.xml (Word's custom document properties). No imports, so
// scripts/make-template.mjs can load this file directly with Node's type stripping.
//
// The examiners' headers show the application number and art unit through
// DOCPROPERTY "FormattedApplicationNumber" / DOCPROPERTY "HeaderArtUnit" fields.

export type CustomProps = Record<string, string>

/** Values the template ships with, shown in the header until the examiner fills them in. */
export const PLACEHOLDER_PROPS: CustomProps = {
  FormattedApplicationNumber: 'XX/XXX,XXX',
  HeaderArtUnit: 'XXXX',
}

const CUSTOM_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties'
const VT_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes'
const CUSTOM_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties'
const CUSTOM_CT = 'application/vnd.openxmlformats-officedocument.custom-properties+xml'
/** Word's fixed format id for user-defined properties. */
const FMTID = '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const unesc = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

const PROPERTY_RE = /<property\b([^>]*)>([\s\S]*?)<\/property>|<property\b([^>]*)\/>/g
const attr = (attrs: string, name: string) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]

/** A fresh custom.xml holding exactly these properties (as strings). */
export function buildCustomXml(props: CustomProps): string {
  return setPropsInCustomXml(null, props)
}

/** Every custom property with a value, by name. */
export function readCustomProps(xml: string | null | undefined): CustomProps {
  const out: CustomProps = {}
  if (!xml) return out
  for (const m of xml.matchAll(PROPERTY_RE)) {
    const name = attr(m[1] ?? m[3] ?? '', 'name')
    const value = m[2]?.match(/<vt:\w+>([^<]*)<\/vt:\w+>/)?.[1]
    if (name && value !== undefined) out[unesc(name)] = unesc(value)
  }
  return out
}

/**
 * Set (add or replace) properties in an existing custom.xml, or create one. Other properties are kept
 * verbatim; a replaced property keeps its pid and becomes a string (vt:lpwstr).
 */
export function setPropsInCustomXml(xml: string | null | undefined, props: CustomProps): string {
  let doc =
    xml ??
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="${CUSTOM_NS}" xmlns:vt="${VT_NS}"></Properties>`
  const pids = [...doc.matchAll(/\bpid="(\d+)"/g)].map((m) => Number(m[1]))
  let nextPid = Math.max(1, ...pids) + 1
  for (const [name, value] of Object.entries(props)) {
    const body = `<vt:lpwstr>${esc(value)}</vt:lpwstr>`
    let found = false
    doc = doc.replace(PROPERTY_RE, (whole, a1: string | undefined, _inner, a3: string | undefined) => {
      const attrs = a1 ?? a3 ?? ''
      if (found || attr(attrs, 'name') !== esc(name)) return whole
      found = true
      return `<property${attrs}>${body}</property>`
    })
    if (!found) {
      const prop = `<property fmtid="${FMTID}" pid="${nextPid++}" name="${esc(name)}">${body}</property>`
      doc = /<\/Properties>\s*$/.test(doc)
        ? doc.replace(/<\/Properties>\s*$/, `${prop}</Properties>`)
        : doc.replace(/<Properties\b([^>]*)\/>/, `<Properties$1>${prop}</Properties>`)
    }
  }
  return doc
}

/** Add the content-type override and package relationship custom.xml needs, if missing. */
export function ensureCustomPropsParts(contentTypes: string, rels: string): { contentTypes: string; rels: string } {
  if (!contentTypes.includes('PartName="/docProps/custom.xml"')) {
    contentTypes = contentTypes.replace(
      '</Types>',
      `<Override PartName="/docProps/custom.xml" ContentType="${CUSTOM_CT}"/></Types>`,
    )
  }
  if (!rels.includes(CUSTOM_REL)) {
    const ids = [...rels.matchAll(/\bId="rId(\d+)"/g)].map((m) => Number(m[1]))
    const id = `rId${Math.max(0, ...ids) + 1}`
    rels = rels.replace(
      '</Relationships>',
      `<Relationship Id="${id}" Type="${CUSTOM_REL}" Target="docProps/custom.xml"/></Relationships>`,
    )
  }
  return { contentTypes, rels }
}
