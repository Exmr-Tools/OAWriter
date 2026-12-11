// The pattern pieces the readers share ("claim(s)", a claim list, a paragraph's number, "is/are"), and
// the way every pattern here is written.
//
// A pattern is written with `pattern` (a whole regular expression) or `piece` (a part of one, to put in
// others): across lines, with a `#` comment after any part. Spaces, line breaks and comments are left
// out of the pattern, so a space in the text is written `\s` (the readers see each paragraph on one
// line, spaces collapsed: text.ts). `${…}` puts in another piece. For example:
//
//   const BARE_STATEMENT = pattern('i')`
//     ${CLAIM_WORD} ${CLAIM_LIST}      # "Claims 1-2, 4-10"
//     \s ${IS_ARE} rejected\.          # "is/are rejected."
//   `
//
// The examples each pattern must and must not match are tests: src/__tests__/claimPatterns.test.ts.

const source = (strings: TemplateStringsArray, pieces: (string | RegExp)[]) =>
  strings.raw
    .map((s, i) => s.replace(/#.*$/gm, '').replace(/\s+/g, '') + (i < pieces.length ? (typeof pieces[i] === 'string' ? pieces[i] : (pieces[i] as RegExp).source) : ''))
    .join('')

/** A part of a pattern, written readably (see above), to put in others. */
export const piece = (strings: TemplateStringsArray, ...pieces: (string | RegExp)[]) => source(strings, pieces)

/** A regular expression, written readably (see above): pattern('i')`…`. */
export const pattern =
  (flags = '') =>
  (strings: TemplateStringsArray, ...pieces: (string | RegExp)[]) =>
    new RegExp(source(strings, pieces), flags)

/** The word: "claim", "claims", "claim(s)", and "claim s" (a stray space). */
export const CLAIM_WORD = piece`
  (?:
    claim\s+s(?=\s)                   # "claim s 1-3"
  | claims?
  | claim\(s\)
  )`

/** A list of claims, as the `list` group: "1-3, 5 and 7", "1 through 4", "1-6 14 -15" (a missing comma). */
export const CLAIM_LIST = piece`
  (?<list>
    \d+
    (?:
      (?:                             # between two numbers: separators, or only a space
        \s*(?: [-–—−] | , | and | & | or | through | to )
      | \s
      )+
      \s*\d+
    )*
  )`

/** A paragraph's start: a label, then a paragraph number, both optional. */
export const PARAGRAPH_START = piece`
  ^\s*
  (?:                                                               # a label:
    (?:ground|rejection|issue)\s*\d+\s*[:.)\-–]\s*                  #   "GROUND 20:", "Rejection 2."
  | [A-Z][\w’']*(?:\s+[A-Z][\w’']*){0,2}(?:\s+[-–—]\s+|\s*:\s*)     #   "Alice – ", "Written Description: "
  )?
  (?:                                                               # a paragraph number:
    \d+(?:\.\d+)+\s*[.)]?\s*                                        #   "12.3", "4.1.2)"
  | (?:\d+|[ivxIVX]{2,4}|[a-zA-Z])\s*[.):]\s*                       #   "12.", "iv)", "a)", "1:"
  )?`

/** Up to three of "is/are", "stand", "remain", "also", "provisionally", …: "is/are also provisionally ". */
export const IS_ARE = piece`
  (?:
    (?: is\/are | \/are | are | is | stand | stands | remain | remains | also | provisionally | separately )
    \s+
  ){0,3}`

/**
 * The end of a claim list still being typed, read as far as it goes: "Claims 1, 3-5, an is/are rejected
 * …" (on the way to "1, 3-5, and 8") is claims 1 and 3-5. A separator, or the start of a word one.
 */
export const LIST_BEING_TYPED = piece`
  (?:
    \s*,?\s*
    (?: [-–—−&] | a | an | and | o | or | t | to | th | thr | thro | throu | throug | through )?
    (?=\s)
  )?`

/** Before a claim list: "(", or the "[" Word's fill-in leaves ("Claim(s) [1, 16 and 30]"); not the fill-in's own "[ 1 ]". */
export const OPEN_BRACKET = piece`
  \s*
  (?:
    \(
  | \[(?!\s+\d+\s+\])
  )?`

/** A reply to the applicant's arguments, not a rejection or a disposition, even under a rejection heading. */
export const REPLY_TO_APPLICANT = pattern('i')`
    \bapplicant(?:['’]s)?\s+(?:further\s+|also\s+)?                       # "Applicant argues", "Applicant's further remarks"
    (?: argue[sd]? | state[sd]? | contend(?:s|ed)? | assert(?:s|ed)? | submit(?:s|ted)? | remark(?:s|ed)? | allege[sd]? )\b
  | \brespectfully\s+disagree
  | \bnot\s+persuasive\b
  | \b(?:is|are|considered|deemed)\s+(?:patent[-\s]+)?eligible\b          # "the claims are patent eligible"
`
