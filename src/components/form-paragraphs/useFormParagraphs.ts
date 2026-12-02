import { useEffect, useMemo, useState } from 'react'
import type { FormParagraph } from '@/types/formParagraph'
import { loadFormParagraphs, type FormParagraphIndex } from '@/data/loadFormParagraphs'
import { buildTree, type TreeNode } from './buildTree'

function matches(fp: FormParagraph, q: string): boolean {
  return fp.id.includes(q) || fp.title.toLowerCase().includes(q) || fp.text.toLowerCase().includes(q)
}

function filterTree(nodes: TreeNode[], q: string): TreeNode[] {
  const result: TreeNode[] = []
  for (const node of nodes) {
    const children = filterTree(node.children, q)
    // Chapter nodes (paragraph null) stay when any descendant matches; a paragraph stays when it
    // matches or a descendant does (to keep the hierarchy).
    if ((node.paragraph && matches(node.paragraph, q)) || children.length > 0) {
      result.push({ ...node, children })
    }
  }
  return result
}

export function useFormParagraphs() {
  const [index, setIndex] = useState<FormParagraphIndex | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedParagraph, setSelectedParagraph] = useState<FormParagraph | null>(null)

  useEffect(() => {
    let live = true
    loadFormParagraphs().then(
      (i) => live && setIndex(i),
      (e) => live && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      live = false
    }
  }, [])

  const fullTree = useMemo(() => (index ? buildTree(index.list) : []), [index])
  const tree = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return q ? filterTree(fullTree, q) : fullTree
  }, [fullTree, searchQuery])

  return { index, error, tree, searchQuery, setSearchQuery, selectedParagraph, setSelectedParagraph }
}
