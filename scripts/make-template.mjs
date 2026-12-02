#!/usr/bin/env node
// Build the new-document template (public/templates/oa-template.docx) from an office action .docx
// produced by the examiners' Word toolchain. Keeps the look (styles, numbering, page setup,
// headers/footers with their DOCPROPERTY fields); drops the body and every piece of case or
// user data. Refuses to write if a known identifier from the source survives.
//
// Usage: node scripts/make-template.mjs [source.docx] [out.docx]
//   default source: reference-docs/word.docx (gitignored); default out: public/templates/oa-template.docx

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { buildCustomXml, ensureCustomPropsParts, PLACEHOLDER_PROPS } from '../src/editor/docPropsXml.ts'

const src = process.argv[2] ?? 'reference-docs/word.docx'
const out = process.argv[3] ?? 'public/templates/oa-template.docx'

const files = unzipSync(readFileSync(src))
const text = (name) => (files[name] ? strFromU8(files[name]) : null)
const put = (name, s) => { files[name] = strToU8(s) }

// ── Collect identifiers to scrub (verified absent at the end) ───────────────────────────────
const forbidden = new Set()
const core = text('docProps/core.xml') ?? ''
for (const tag of ['dc:creator', 'cp:lastModifiedBy']) {
  const m = core.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))
  if (m) for (const part of m[1].split(/[,()]/).map((x) => x.trim()).filter((x) => x.length > 2)) forbidden.add(part)
}
for (const [name, data] of Object.entries(files)) {
  if (!name.startsWith('customXml/')) continue
  const s = strFromU8(data)
  for (const tag of ['docId', 'docSetId', 'loggedInUserEmpNum', 'appNum']) {
    const m = s.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))
    if (m && m[1].length > 3) forbidden.add(m[1])
  }
  if (/oc\.uspto\.gov/.test(s)) forbidden.add('oc.uspto.gov')
}

// ── Body: one empty paragraph holding the insertion-point bookmark, plus the section ────────
const doc = text('word/document.xml')
const bodyStart = doc.indexOf('<w:body>') + '<w:body>'.length
const sectStart = doc.lastIndexOf('<w:sectPr')
if (bodyStart < 8 || sectStart < bodyStart) throw new Error('unexpected document.xml layout')
const emptyPara =
  '<w:p><w:pPr><w:spacing w:line="480" w:lineRule="auto"/></w:pPr>' +
  '<w:bookmarkStart w:id="0" w:name="next_fp_insert_point"/><w:bookmarkEnd w:id="0"/></w:p>'
put('word/document.xml', doc.slice(0, bodyStart) + emptyPara + doc.slice(sectStart))

// ── Headers/footers: replace cached DOCPROPERTY results with the template's placeholders ────
for (const name of Object.keys(files).filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n))) {
  put(name, replaceDocPropertyResults(text(name), PLACEHOLDER_PROPS))
}

// ── Package metadata: drop customXml parts, rewrite core/app, add custom.xml ────────────────
for (const name of Object.keys(files)) if (name.startsWith('customXml/')) delete files[name]
put('word/_rels/document.xml.rels', text('word/_rels/document.xml.rels').replace(/<Relationship [^>]*Target="\.\.\/customXml\/[^"]*"\/>/g, ''))
put('[Content_Types].xml', text('[Content_Types].xml').replace(/<Override PartName="\/customXml\/[^"]*"[^>]*\/>/g, ''))
put('docProps/core.xml',
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title></dc:title><dc:creator></dc:creator><cp:lastModifiedBy></cp:lastModifiedBy><cp:revision>1</cp:revision></cp:coreProperties>')
put('docProps/app.xml',
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Template>Normal</Template><Application>Microsoft Office Word</Application><DocSecurity>0</DocSecurity></Properties>')
put('docProps/custom.xml', buildCustomXml(PLACEHOLDER_PROPS))
const parts = ensureCustomPropsParts(text('[Content_Types].xml'), text('_rels/.rels'))
put('[Content_Types].xml', parts.contentTypes)
put('_rels/.rels', parts.rels)

// ── Verify nothing identifying survived ─────────────────────────────────────────────────────
const leaks = []
for (const [name, data] of Object.entries(files)) {
  const s = strFromU8(data)
  for (const f of forbidden) if (s.includes(f)) leaks.push(`${name}: ${f}`)
}
if (leaks.length) {
  console.error('Refusing to write: identifiers from the source remain:\n  ' + leaks.join('\n  '))
  process.exit(1)
}

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, zipSync(files, { level: 9 }))
console.log(`wrote ${out} (${Object.keys(files).length} parts; scrubbed ${forbidden.size} identifiers)`)

/** In every complex field whose instruction is DOCPROPERTY "<name>", set the cached result to props[name]. */
function replaceDocPropertyResults(xml, props) {
  let state = 'none' // none | instr | result
  let instr = ''
  let wroteResult = false
  return xml.replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, (run) => {
    const fc = run.match(/<w:fldChar [^>]*w:fldCharType="(begin|separate|end)"/)?.[1]
    if (fc === 'begin') { state = 'instr'; instr = ''; return run }
    if (fc === 'separate') { state = 'result'; wroteResult = false; return run }
    if (fc === 'end') { state = 'none'; return run }
    if (state === 'instr') {
      instr += (run.match(/<w:instrText[^>]*>([^<]*)<\/w:instrText>/)?.[1] ?? '')
      return run
    }
    if (state === 'result') {
      const name = instr.match(/DOCPROPERTY\s+"([^"]+)"/)?.[1]
      if (!name || !(name in props)) return run
      return run.replace(/(<w:t(?: [^>]*)?>)[^<]*(<\/w:t>)/g, (_, open, close) => {
        const value = wroteResult ? '' : props[name]
        wroteResult = true
        return `${open}${value}${close}`
      })
    }
    return run
  })
}
