import { isField, type FormParagraph } from '@/types/formParagraph'

/** A form paragraph's text as it will be inserted, brackets shown as chips with their FILLIN prompts. */
export function FpText({ fp, className = '' }: { fp: FormParagraph; className?: string }) {
  const prompt = new Map(fp.fields.map((f) => [f.n, f]))
  return (
    <div className={`space-y-1.5 font-serif text-xs leading-relaxed text-gray-900 ${className}`}>
      {fp.blocks.map((b, i) => (
        <p
          key={i}
          className={b.kind === 'quote' ? 'mx-4' : b.kind === 'center' ? 'text-center' : undefined}
          style={b.indentPt ? { marginLeft: `${b.indentPt}pt` } : undefined}
        >
          {b.runs.map((r, j) =>
            isField(r) ? (
              <span
                key={j}
                data-testid="fp-field"
                title={prompt.get(r.field)?.prompt}
                className={`rounded px-0.5 font-sans font-semibold ${
                  prompt.get(r.field)?.fromNote ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-700'
                }`}
              >
                [{r.field}]
              </span>
            ) : (
              <span
                key={j}
                className={[r.italic && 'italic', r.underline && 'underline'].filter(Boolean).join(' ') || undefined}
              >
                {r.sup ? <sup>{r.text}</sup> : r.text}
              </span>
            ),
          )}
        </p>
      ))}
    </div>
  )
}
