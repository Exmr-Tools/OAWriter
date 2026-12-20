// "Insert with required paragraphs": a card over the form paragraph panel showing, in document order,
// exactly what goes in (designs: docs/design/fp-card-add-rows.html, fp-card-phase2-options.html).
// - A block per paragraph going in, with its text and fill-ins; the paragraph the examiner chose is labelled.
// - "One of" is a toggle on its block (a dropdown past 4 options); "one or more of" is a block per pick
//   with Remove, and an "Another …" row to add one.
// - Anything not going in that could (a removed heading or paragraph, a may / conditional one, an
//   "as appropriate" one) is a dashed Add row in its place. No checkboxes, no paragraph numbers.
// - A requirement the document already meets is a faded line where it would go (once per paragraph;
//   none for paragraphs that go elsewhere, like 7.03.aia).
// - Paragraphs that go elsewhere (7.03.aia) aren't shown; the Outline tab lists them while missing.
// The look is plain on purpose: the user will simplify it later; the pattern stays.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { FormParagraph } from '@/types/formParagraph'
import type { InsertItem } from '@/editor/fpDocx'
import { hasRequirementsInScope, planRequirements, type Choice, type Group, type PlanNode } from './requirementsPlan'
import { FpText } from './FpText'
import { toDisplayNum } from './fpNumber'
import type { DocState } from './docState'
import { requiredElsewhere } from '@/editor/requiredElsewhere'
import { fpForHeading } from '@/editor/headingFps'

/** More options than this, or long option labels: a dropdown instead of a toggle. */
const TOGGLE_MAX = 4
const TOGGLE_CHARS = 44

interface RequirementsCardProps {
  paragraph: FormParagraph
  byId: Map<string, FormParagraph>
  doc: DocState
  /** The section heading to offer (the cursor isn't in its section), or null. */
  heading: string | null
  busy: boolean
  onInsert: (items: InsertItem[], focus: number) => void
  onCancel: () => void
}

export function RequirementsCard({ paragraph, byId, doc, heading, busy, onInsert, onCancel }: RequirementsCardProps) {
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [headingOn, setHeadingOn] = useState(true)
  // The heading going in counts as the form paragraph it stands in for ("Claim interpretation" for 7.30.03.h).
  const headingFp = heading && headingOn ? fpForHeading(heading) : null
  const plan = useMemo(
    () => planRequirements({ paragraph, byId, has: (id) => doc.fps.has(id) || id === headingFp, choices }),
    [paragraph, byId, doc, choices, headingFp],
  )
  const choose = (key: string, c: Choice) => setChoices((all) => ({ ...all, [key]: { ...all[key], ...c } }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const withHeading = !!heading && headingOn
  const items: InsertItem[] = [
    ...(withHeading ? [{ kind: 'heading' as const, label: heading }] : []),
    ...plan.insert.flatMap((id) => {
      const p = byId.get(id)
      return p ? [{ kind: 'fp' as const, paragraph: p }] : []
    }),
  ]
  const focus = items.findIndex((it) => it.kind === 'fp' && it.paragraph.id === paragraph.id)
  const n = plan.insert.length
  const label = `Insert ${withHeading ? 'heading + ' : ''}${n} paragraph${n === 1 ? '' : 's'}`

  const title = (id: string) => byId.get(id)?.title ?? ''
  /** "Already in the document" lines shown so far in this render (each once). */
  const metShown = new Set<string>()

  // ── Rows ──

  // A required paragraph's own requirements are indented under it (its branch), the chosen one's not.
  const renderNode = (node: PlanNode, head: ReactNode, right?: ReactNode): ReactNode => (
    <div key={node.id}>
      <div className={node.chosen ? undefined : 'ml-3'}>{node.before.map(renderGroup)}</div>
      <Block testId={node.chosen ? 'req-chosen' : 'req-block'} id={node.id} head={head} right={right}>
        {byId.get(node.id) && <FpText fp={byId.get(node.id)!} />}
      </Block>
      <div className={node.chosen ? undefined : 'ml-3'}>{node.after.map(renderGroup)}</div>
    </div>
  )

  const fpHead = (id: string, extra?: string) => (
    <span className="min-w-0 truncate">
      <b className="text-gray-900">{toDisplayNum(id)}</b> {extra ?? title(id)}
    </span>
  )

  function renderGroup(g: Group): ReactNode {
    const r = g.requirement
    // An and/or pair has its own toggle further down (07-08-aia | 07-12-aia | Both), so the option is named without it.
    const optionLabel = (j: number) => {
      const ids = r.options[j].filter((id) => !g.andOr?.ids.includes(id))
      return (ids.length ? ids : r.options[j]).map(toDisplayNum).join(' + ')
    }

    if (g.state === 'met') {
      if (!g.metBy?.inDocument) return null
      const ids = g.metBy.ids
      const key = ids.join('+')
      if (ids.every((id) => requiredElsewhere(id, g.requiredBy)) || metShown.has(key)) return null
      metShown.add(key)
      return (
        <Faded key={g.key} testId="req-met">
          {ids.map(toDisplayNum).join(' + ')} ({title(ids[0])}) is already in the document
        </Faded>
      )
    }
    if (g.state === 'repeat' || g.state === 'elsewhere' || g.state === 'ruledOut') return null

    if (g.state === 'off') {
      const what =
        r.pick === 'all' ? (
          fpHead(r.options[0][0], r.options[0].length > 1 ? r.options[0].slice(1).map(toDisplayNum).join(' + ') : undefined)
        ) : (
          <span className="min-w-0">
            <b className="text-gray-900">{r.pick === 'one' ? 'One of' : 'One or more of'}</b>{' '}
            {r.options.map((o) => o.map(toDisplayNum).join(' + ')).join(', ')}
          </span>
        )
      return (
        <AddRow key={g.key} testId="req-add" onAdd={() => choose(g.key, { on: true })} sub={r.when ? `Only if: ${r.when}` : undefined}>
          {what}
        </AddRow>
      )
    }

    // In: the chosen options' paragraphs, the controls on each option's first paragraph.
    const firstOf = new Map<string, number>()
    for (const j of g.picked) {
      const first = r.options[j].find((id) => g.fps.some((f) => f.id === id))
      if (first) firstOf.set(first, j)
    }
    const unpicked = r.options.map((_, j) => j).filter((j) => !g.picked.includes(j))

    const controls = (node: PlanNode): [ReactNode, ReactNode?] => {
      if (node.extraKey) {
        return [fpHead(node.id, `${title(node.id)} (as appropriate)`), <LinkButton key="r" onClick={() => choose(node.extraKey!, { on: false })}>Remove</LinkButton>]
      }
      const andOr = g.andOr
      if (andOr && andOr.ids.includes(node.id) && g.fps.find((f) => andOr.ids.includes(f.id)) === node) {
        const labels = [...andOr.ids.map(toDisplayNum), 'Both']
        const value = andOr.picked.length > 1 ? andOr.ids.length : andOr.picked[0]
        return [
          <span key="h" className="min-w-0 truncate"><b className="text-gray-900">{toDisplayNum(node.id)}</b> {title(node.id)}</span>,
          <Toggle key="t" labels={labels} value={value} onChange={(k) => choose(andOr.key, { picked: k === andOr.ids.length ? andOr.ids.map((_, i) => i) : [k] })} />,
        ]
      }
      const j = firstOf.get(node.id)
      if (j === undefined) return [fpHead(node.id)]
      // An optional choice ("only if …", "may") is removed whole from its first block: back to its Add row.
      const removeGroup = g.optional && j === g.picked[0] ? <LinkButton key="rg" onClick={() => choose(g.key, { on: false })}>Remove</LinkButton> : null
      if (r.pick === 'one') {
        const labels = r.options.map((_, k) => optionLabel(k))
        const asToggle = r.options.length <= TOGGLE_MAX && labels.join('').length <= TOGGLE_CHARS
        const picker = asToggle ? (
          <Toggle key="t" labels={labels} value={j} onChange={(k) => choose(g.key, { picked: [k] })} />
        ) : (
          <Dropdown key="d" value={j} options={labels.map((l, k) => ({ value: k, label: `${l} ${title(r.options[k][0])}` }))} onChange={(k) => choose(g.key, { picked: [k] })} />
        )
        return [
          <span key="h" className="min-w-0 truncate"><b className="text-gray-900">{toDisplayNum(node.id)}</b> {title(node.id)}</span>,
          removeGroup ? <span key="c" className="flex shrink-0 items-center gap-2">{picker}{removeGroup}</span> : picker,
        ]
      }
      if (r.pick === 'oneOrMore') {
        // Several picks: each has Remove (that pick); one left: Remove takes the group out, if it may go.
        const removePick = g.picked.length > 1 ? <LinkButton key="r" onClick={() => choose(g.key, { picked: g.picked.filter((k) => k !== j) })}>Remove</LinkButton> : null
        return [
          <span key="h" className="min-w-0 truncate"><b className="text-gray-900">{toDisplayNum(node.id)}</b> {title(node.id)}</span>,
          removePick ?? removeGroup ?? undefined,
        ]
      }
      return [fpHead(node.id, g.optional ? `${title(node.id)}${r.when ? ' (only if…)' : ''}` : undefined), g.optional ? <LinkButton key="r" onClick={() => choose(g.key, { on: false })}>Remove</LinkButton> : undefined]
    }

    return (
      <div key={g.key} data-group={g.key}>
        {g.fps.map((node) => {
          const [head, right] = controls(node)
          return renderNode(node, head, right)
        })}
        {g.extras.filter((x) => !x.on).map((x) => (
          <AddRow key={x.key} testId="req-add" onAdd={() => choose(x.key, { on: true })} sub="As appropriate">
            {fpHead(x.id)}
          </AddRow>
        ))}
        {r.pick === 'oneOrMore' && unpicked.length > 0 && (
          <div className="my-1.5 flex items-center gap-2 rounded border border-dashed border-gray-300 px-2.5 py-1 text-xs text-gray-500" data-testid="req-another">
            <b className="shrink-0 font-semibold text-gray-800">Another for {toDisplayNum(g.requiredBy)}</b>
            <Dropdown
              value={-1}
              placeholder="Choose…"
              options={unpicked.map((k) => ({ value: k, label: `${optionLabel(k)} ${title(r.options[k][0])}` }))}
              onChange={(k) => choose(g.key, { picked: [...g.picked, k] })}
            />
          </div>
        )}
      </div>
    )
  }

  const chosenHead = (
    <span className="min-w-0 truncate">
      <b className="text-gray-900">{toDisplayNum(paragraph.id)}</b> {paragraph.title}
    </span>
  )

  return (
    // Rises from the bottom of the panel, as tall as what it shows; a long one stops at the panel's top
    // (under the side tabs) and scrolls. Inset from the panel's edges, so the sidebar's resize handle
    // on its left edge stays reachable.
    <div
      className="oa-rise absolute inset-x-2 bottom-2 z-20 flex max-h-[calc(100%-1rem)] flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
      role="dialog"
      aria-labelledby="req-card-title"
      data-testid="req-card"
    >
      <div id="req-card-title" className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-800">
        {hasRequirementsInScope(paragraph) ? `Choose paragraphs required with ${toDisplayNum(paragraph.id)}` : `Insert ${toDisplayNum(paragraph.id)} with its section heading`}
      </div>
      <div className="min-h-0 overflow-y-auto bg-gray-50 p-3">
        <div className="border border-gray-200 bg-white px-3 py-2">
          {heading &&
            (headingOn ? (
              <Block testId="req-heading" head={<b className="text-gray-900">Section heading</b>} right={<LinkButton onClick={() => setHeadingOn(false)}>Remove</LinkButton>}>
                <p className="text-center text-xs font-semibold italic text-gray-900">{heading}</p>
              </Block>
            ) : (
              <AddRow testId="req-add-heading" onAdd={() => setHeadingOn(true)}>
                <span className="min-w-0 truncate"><b className="text-gray-900">Section heading</b> {heading}</span>
              </AddRow>
            ))}
          {renderNode(plan.root, chosenHead)}
        </div>
      </div>
      <div className="flex gap-2 border-t border-gray-200 px-3 py-2">
        <button
          type="button"
          data-testid="req-insert"
          disabled={busy || items.length === 0}
          onClick={() => onInsert(items, Math.max(0, focus))}
          className="flex-[2] rounded bg-blue-600 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
        >
          {busy ? 'Inserting…' : label}
        </button>
        <button
          type="button"
          data-testid="req-cancel"
          onClick={onCancel}
          className="flex-1 rounded border border-gray-300 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Block({ head, right, children, testId, id }: { head: ReactNode; right?: ReactNode; children: ReactNode; testId: string; id?: string }) {
  return (
    <div className="my-1.5 border-l-[3px] border-blue-600 bg-gray-50 px-2.5 py-1.5" data-testid={testId} data-fp={id}>
      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
        {head}
        {right}
      </div>
      <div className="mt-1 max-h-28 overflow-hidden">{children}</div>
    </div>
  )
}

function AddRow({ children, sub, onAdd, testId }: { children: ReactNode; sub?: string; onAdd: () => void; testId: string }) {
  return (
    <div className="my-1.5 flex items-baseline justify-between gap-2 rounded border border-dashed border-gray-300 px-2.5 py-1 text-xs text-gray-500" data-testid={testId}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {sub && <span className="block text-[11px] text-gray-500">{sub}</span>}
      </span>
      <LinkButton onClick={onAdd}>Add</LinkButton>
    </div>
  )
}

function Faded({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div className="my-1.5 truncate border-l-[3px] border-gray-300 px-2.5 py-0.5 text-xs text-gray-400" data-testid={testId}>
      {children}
    </div>
  )
}

function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 whitespace-nowrap text-xs text-blue-600 hover:underline">
      {children}
    </button>
  )
}

function Toggle({ labels, value, onChange }: { labels: string[]; value: number; onChange: (k: number) => void }) {
  return (
    <span className="inline-flex shrink-0 overflow-hidden rounded border border-gray-300 text-[11px]" role="radiogroup">
      {labels.map((l, k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={k === value}
          onClick={() => onChange(k)}
          className={`px-2 py-px ${k === value ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
        >
          {l}
        </button>
      ))}
    </span>
  )
}

function Dropdown({ value, options, onChange, placeholder }: { value: number; options: { value: number; label: string }[]; onChange: (k: number) => void; placeholder?: string }) {
  return (
    <select
      value={value}
      // The panel keeps the document's selection by cancelling mousedown; a select needs it to open.
      onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const k = Number(e.target.value)
        if (k >= 0) onChange(k)
      }}
      className="min-w-0 max-w-[60%] rounded border border-gray-300 bg-white px-1 py-px text-[11px] text-gray-800"
    >
      {placeholder && <option value={-1}>{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
