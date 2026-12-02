// Form paragraphs are ~2 MB of JSON, so they're a separate chunk loaded when the panel first needs
// them (from this site; no other server).
import type { FormParagraph, FormParagraphData } from '@/types/formParagraph'

export interface FormParagraphIndex {
  list: FormParagraph[]
  byId: Map<string, FormParagraph>
  source: FormParagraphData['source']
}

let pending: Promise<FormParagraphIndex> | null = null

export function loadFormParagraphs(): Promise<FormParagraphIndex> {
  pending ??= import('./form-paragraphs.json').then((m) => {
    const data = (m.default ?? m) as unknown as FormParagraphData
    return { list: data.paragraphs, byId: new Map(data.paragraphs.map((p) => [p.id, p])), source: data.source }
  })
  return pending
}
