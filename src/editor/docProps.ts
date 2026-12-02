// Read and write custom document properties directly in .docx bytes.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import {
  ensureCustomPropsParts,
  readCustomProps,
  setPropsInCustomXml,
  type CustomProps,
} from './docPropsXml'

/** The header properties OAWriter edits from its title bar. */
export interface HeaderProps {
  FormattedApplicationNumber: string
  HeaderArtUnit: string
}

export function getCustomProps(bytes: Uint8Array): CustomProps {
  const files = unzipSync(bytes, { filter: (f) => f.name === 'docProps/custom.xml' })
  const xml = files['docProps/custom.xml']
  return xml ? readCustomProps(strFromU8(xml)) : {}
}

/** Return new .docx bytes with these custom properties set (custom.xml is created if absent). */
export function setCustomProps(bytes: Uint8Array, props: CustomProps): Uint8Array {
  const files = unzipSync(bytes)
  const text = (name: string) => (files[name] ? strFromU8(files[name]) : null)
  files['docProps/custom.xml'] = strToU8(setPropsInCustomXml(text('docProps/custom.xml'), props))
  const ct = text('[Content_Types].xml')
  const rels = text('_rels/.rels')
  if (!ct || !rels) throw new Error('Not a valid .docx package (missing [Content_Types].xml or _rels/.rels)')
  const parts = ensureCustomPropsParts(ct, rels)
  files['[Content_Types].xml'] = strToU8(parts.contentTypes)
  files['_rels/.rels'] = strToU8(parts.rels)
  return zipSync(files, { level: 6 })
}

/** "17123456" or "17/123456" → "17/123,456" (the header's form); anything else is returned trimmed. */
export function formatAppNumber(input: string): string {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 8) return `${digits.slice(0, 2)}/${digits.slice(2, 5)},${digits.slice(5)}`
  return input.trim()
}

/** Download name for the document: the application number's digits, else a generic name. */
export function fileNameFor(appNumber: string): string {
  const digits = appNumber.replace(/\D/g, '')
  return digits.length >= 6 ? `${digits}.docx` : 'office-action.docx'
}
