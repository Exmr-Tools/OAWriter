#!/usr/bin/env node
// Build the two new-office-action documents from the blank template (public/templates/oa-template.docx):
//   oa-new-aia.docx  DETAILED ACTION, Notice of Pre-AIA or AIA Status, 7.03.aia
//   oa-new-fti.docx  the same with 7.03.fti
// The headings and 7.03 are written by the form paragraph panel's own builder (fpDocx), so they
// have the same formatting and HEADING_/FP_ bookmarks as an insert. 7.03 is item 1 of the OA list
// and an empty line below it, item 2, holds the next_fp_insert_point bookmark (the app puts the
// caret there). The blank template stays as it is: every form paragraph insert is built on it.
// Run after make-template (npm run make-template does), or when the FP formatting rules change.
//
// Usage: node scripts/make-new-documents.mjs [template.docx] [out-dir]

import { readFileSync, writeFileSync } from 'node:fs'
import { register } from 'node:module'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'

// fpDocx imports through the app's "@/…" alias (src/…), which Node doesn't know.
const src = new URL('../src/', import.meta.url).href
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
      return next(spec.startsWith('@/') ? ${JSON.stringify(src)} + spec.slice(2) + '.ts' : spec, ctx)
    }`),
)
const { fragmentBody } = await import('../src/editor/fpDocx.ts')

const template = process.argv[2] ?? 'public/templates/oa-template.docx'
const outDir = process.argv[3] ?? 'public/templates'
const paragraphs = JSON.parse(readFileSync(new URL('../src/data/form-paragraphs.json', import.meta.url), 'utf8')).paragraphs
const byId = new Map(paragraphs.map((p) => [p.id, p]))

/** Keep in step with the app's numbered body paragraphs: the template's OA list (1. at 0", tab 0.5"). */
const OA_NUM_ID = 1
const numPr = `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${OA_NUM_ID}"/></w:numPr>`

for (const regime of ['aia', 'fti']) {
  const fp = byId.get(`7.03.${regime}`)
  if (!fp) throw new Error(`form paragraph 7.03.${regime} not found`)
  const body = fragmentBody([
    { kind: 'heading', label: 'DETAILED ACTION' },
    { kind: 'heading', label: 'Notice of Pre-AIA or AIA Status' },
    { kind: 'fp', paragraph: fp },
  ])
  if (body.hasFields || body.kinds.join() !== 'heading,heading,para') throw new Error(`7.03.${regime}: expected one paragraph without fill-ins`)
  // 7.03 in the list (laid out by it: no indent of its own), as WordCraft's numbering does.
  const numbered = body.paragraphs.map((p, i) =>
    body.kinds[i] === 'para' ? p.replace('<w:pPr>', `<w:pPr>${numPr}`).replace(/<w:ind [^>]*\/>/, '') : p,
  )
  const caretLine =
    `<w:p><w:pPr>${numPr}<w:spacing w:line="480" w:lineRule="auto"/></w:pPr>` +
    '<w:bookmarkStart w:id="0" w:name="next_fp_insert_point"/><w:bookmarkEnd w:id="0"/></w:p>'

  const files = unzipSync(readFileSync(template))
  const doc = strFromU8(files['word/document.xml'])
  const open = doc.indexOf('<w:body>') + '<w:body>'.length
  const sect = doc.lastIndexOf('<w:sectPr')
  if (open < 8 || sect < open) throw new Error('unexpected document.xml layout')
  files['word/document.xml'] = strToU8(doc.slice(0, open) + numbered.join('') + caretLine + doc.slice(sect))
  const out = `${outDir}/oa-new-${regime}.docx`
  writeFileSync(out, zipSync(files, { level: 9 }))
  console.log(`wrote ${out}`)
}
