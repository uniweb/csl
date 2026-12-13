/**
 * CSL AST → JavaScript code generation.
 *
 * Transforms the parsed CSL AST into a JavaScript module string.
 * The generated module exports: meta, bibliography(), citation().
 *
 * Every locale-dependent value — terms, month and season names, ordinals, date formats, quotation
 * marks, punctuation-in-quote — is read at format time from a resolved locale, `ctx._L`: the
 * style's default locale, or the locale pack passed as `ctx.locale`, each resolved the same way
 * (./locale-codegen.js).
 */
import { readQuotes } from '@citestyle/core'
import { createReach, emitLocaleData, dateSpec, definesTerm } from './locale-codegen.js'

/**
 * Generate JavaScript module source from a CSL AST and the style's default locale.
 *
 * @param {object} ast - Parsed CSL style AST
 * @param {{ lang: string, layer: object }} locale - The default locale's data, from resolveLocale()
 * @param {object} [options]
 * @returns {string} JavaScript module source code
 */
export function generate(ast, locale, options = {}) {
  const ctx = createCodegenContext(ast, locale)

  // The style's code comes first: writing it records which locale data it can reach
  const body = []

  // Inheritable name options, and demote-non-dropping-particle and initialize-with-hyphen, the
  // style's alone; the formatter's defaults are CSL's, "display-and-sort" and "true"
  const globalNameOpts = resolveNameOptions(ast, null)
  if (ast.demoteNonDroppingParticle !== 'display-and-sort') {
    globalNameOpts.demoteNonDroppingParticle = ast.demoteNonDroppingParticle
  }
  if (ast.initializeWithHyphen === false) globalNameOpts.initializeWithHyphen = false
  body.push(`const NAME_OPTS = ${JSON.stringify(globalNameOpts)}`)
  body.push('')

  // Substitution's suppression, when the style substitutes anything
  if (ctx.hasSubst) {
    body.push(SUBSTITUTION)
    body.push('')
  }

  // What each group's variables and terms rendered, to suppress the group (GROUPS)
  body.push(GROUPS)
  body.push('')

  // A cite's names, for the registry to group the citation's cites by (CITE_NAMES)
  if (ctx.citeNames?.size) {
    body.push(CITE_NAMES)
    body.push('')
  }

  // _nameConfig: runtime name option resolution (global → section → element)
  body.push(`function _nameConfig(ctx, el) {
  const c = Object.assign({}, NAME_OPTS, ctx._secOpts || {}, el)
  if (el.initialize === false || (ctx._secOpts || {}).initialize === false || NAME_OPTS.initialize === false) c.initialize = false${ctx.sorting ? SORT_NAMES : ''}
  if (c.and === 'text') c.andTerm = ctx._L.t['and'] || 'and'
  else if (c.and === 'symbol') c.andTerm = '&'
  if (!c.etAlTerm) c.etAlTerm = ctx._L.t[el._etAlTerm || 'et-al'] ?? 'et al.'
  if (ctx._disambig) c._disambig = ctx._disambig
  if (ctx._sas) c._sas = ctx._sas
  return c
}`)
  body.push('')

  // Macros — name options resolved at runtime via _nameConfig
  for (const [name, macro] of Object.entries(ast.macros)) {
    body.push(generateMacro(name, macro, ctx))
    body.push('')
  }

  // Bibliography
  if (ast.bibliography) {
    const bibNameOpts = resolveNameOptions(ast, ast.bibliography)
    body.push(`const BIB_NAME_OPTS = ${JSON.stringify(bibNameOpts)}`)
    body.push('')
    body.push(generateBibliography(ast.bibliography, ctx))
    body.push('')
  }

  // Citation
  if (ast.citation) {
    const citNameOpts = resolveNameOptions(ast, ast.citation)
    body.push(`const CIT_NAME_OPTS = ${JSON.stringify(citNameOpts)}`)
    body.push('')
    body.push(generateCitation(ast.citation, ctx))
    body.push('')
  }

  // The punctuation where elements meet, in an entry and a citation (PUNCTUATION), and at a
  // display's edges where the style sets one apart (DISPLAY_EDGES)
  if (ctx.reach.punctuation) {
    body.push(ctx.reach.display ? PUNCTUATION.replace('  // DISPLAY_EDGES\n', DISPLAY_EDGES) : PUNCTUATION.replace('  // DISPLAY_EDGES\n', ''))
    body.push('')
  }

  // is-numeric, as CSL 1.0.2 has it: numbers alone, each with letters before or after it ("D2",
  // "2b", "L2d", "US1234567"), apart by a comma, a hyphen, an ampersand or a slash, with or without
  // spaces ("2, 3", "2-4", "2 & 4", "1/2"). Not a number with a word ("2nd edition", "42 suppl") or
  // a decimal ("10.1"). ⛔ Whatever began with a digit: "2nd edition" was numeric, "D2" was not, and
  // MLA's patent "US1234567" lost its "no." label
  if (ctx.numeric) {
    body.push(`function _num(v) {
  return /^\\s*[a-z]*\\d+[a-z]*(?:\\s*[,&/\\u2013-]\\s*[a-z]*\\d+[a-z]*)*\\s*$/i.test(v)
}`)
    body.push('')
  }

  // disambiguate="true", as citeproc-js tests it: the first n of the tests a cite runs are true, n
  // the cite's (ctx._disambig.disambiguate), which the registry raises a test at a time until the
  // cite renders unlike the others; true makes them all true. Each cite and each entry counts its
  // own (ctx._dn). ⛔ Every test was true: two books of John Smith's that their titles tell apart
  // printed their editions too, "Book One, ed. 3"
  if (ctx.disambiguates) {
    body.push(`function _dis(ctx) {
  const n = ctx._disambig?.disambiguate
  return n === true || (n > 0 && !!ctx._dn && ++ctx._dn.n <= n)
}`)
    body.push('')
  }

  // Whether two name lists are the same names, and the locale has their common term (see
  // generateNamesElement)
  if (ctx.sameNames) {
    body.push(`function _same(a, b, L, key) {
  return a?.length && a.length === b?.length && a.every((n, i) => ['family', 'given', 'literal', 'suffix', 'dropping-particle', 'non-dropping-particle'].every((p) => n[p] == b[i][p])) && getTerm(L, key)
}`)
    body.push('')
  }

  // A variable's or a macro's title case, for an English item (see generateTextElement)
  if (ctx.reach.title) {
    body.push(`function _title(v, item) {
  return applyTextCase(v, 'title', item.language || DEF.lang)
}`)
    body.push('')
  }

  const lines = []

  // The style's notice, from its <info>: CSL styles are CC BY-SA, which asks for it to travel
  lines.push(...styleNotice(ast.info))

  // Header
  lines.push(`// Generated by @citestyle/compiler — do not edit`)
  lines.push(`// Source: ${ast.info?.title || 'Unknown CSL style'}`)
  // citationLabel only where the style renders or sorts by a citation label, so that other styles
  // keep working with a core that has none
  const label = body.some((code) => code.includes('citationLabel(')) ? ', citationLabel' : ''
  lines.push(`import { formatNames, formatDate, escapeHtml, stripFormatting, toHtml, titleCase, sentenceCase, capitalize, applyTextCase, stripNocaseSpans, readMarkup, readQuotes, subsequentAuthor, readDate, ordinal, roman, pageRange, getTerm, labelTerm, formatOrdinal, dateConfig, localize, compareByKeys, dateSortKey, joinCites${label} } from '@citestyle/core'`)
  lines.push('')

  // Meta
  lines.push(`export const meta = ${JSON.stringify(buildMeta(ast), null, 2)}`)
  lines.push('')

  // Locale data: the en-US base, the style's own <locale> elements, its default locale
  lines.push(...emitLocaleData({ ast, locale, reach: ctx.reach, dates: ctx.dates }))
  lines.push('')

  lines.push(...body)
  return lines.join('\n')
}

/**
 * The `/*! … *\/` notice a compiled style opens with, which minifiers keep: from the style's <info>,
 * its title, its link (rel="self", else its id), its authors and contributors, and its rights.
 * Nothing when the style's <info> has none of them.
 *
 * @param {object} [info] - the parsed <info>
 * @returns {string[]} lines of code
 */
function styleNotice(info) {
  if (!info) return []
  const person = (p) => [p.name, p.email && `<${p.email}>`, p.uri].filter(Boolean).join(' ')
  const link = info.links?.find((l) => l.rel === 'self')?.href || info.id
  const lines = []
  if (info.title) lines.push(info.title)
  if (link) lines.push(link)
  if (info.authors?.length) lines.push('Authors: ' + info.authors.map(person).join('; '))
  if (info.contributors?.length) lines.push('Contributors: ' + info.contributors.map(person).join('; '))
  if (info.rights) lines.push(info.rights + (info.license ? ` (${info.license})` : ''))
  if (!lines.length) return []
  // A notice's text can't close the comment
  const safe = (s) => s.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ')
  return ['/*! ' + safe(lines[0]), ...lines.slice(1).map((l) => ' * ' + safe(l)), ' */']
}

/**
 * Create a codegen context for tracking state during generation.
 */
function createCodegenContext(ast, locale) {
  // Whether the citation groups its cites (collapse="year…" or a cite-group-delimiter): the registry
  // then renders a cite without its names, or with its year suffix alone, and joins the cites with
  // the delimiters it gives them (see generateCitation)
  const groupsCites = CITE_GROUPING.has(ast.citation?.collapseAttr) || ast.citation?.citeGroupDelimiter != null
  let varCounter = 0
  return {
    ast,
    locale,
    freshVar(prefix = '_v') { return prefix + (varCounter++) },
    macroNames: new Set(Object.keys(ast.macros)),
    pageRangeFormat: ast.pageRangeFormat,
    // The locale data the generated code can read, and each <date> element's configurations
    reach: createReach(),
    dates: [],
    // Whether the style substitutes, and the variables a <substitute> can render: their reads honour
    // substitution (see SUBSTITUTION)
    ...substitution(ast),
    substIds: 0,
    // Whether the bibliography's or the citation's sort keys render anything (a macro, or a name
    // variable's names): the code they run then has a sort key's form, which ctx._sort asks for (see
    // generateSortFunction)
    sorting: [ast.bibliography, ast.citation].some((s) => s?.sort?.keys.some((k) => k.macro || NAME_VARIABLES.has(k.variable))),
    // Whether a year suffix follows the first year a date renders, in each cite and each entry: the
    // style adds year suffixes and renders neither year-suffix nor citation-label (CSL 1.0.2,
    // disambiguate-add-year-suffix). One rendered in the citation only is not printed in the
    // bibliography, nor the other way round.
    yearSuffixAfterYear: !!ast.citation?.disambiguateAddYearSuffix &&
      !reaches(ast, (n) => n.type === 'text' && (n.variable === 'year-suffix' || n.variable === 'citation-label')),
    groupsCites,
    suffixCollapse: ast.citation?.collapseAttr === 'year-suffix' || ast.citation?.collapseAttr === 'year-suffix-ranged',
    // The <names> a cite can render first, which record its names (CITE_NAMES): those the citation
    // reaches, through its macros but not through a <substitute>, whose <names> renders what it does
    citeNames: groupsCites ? citationNames(ast) : null,
    // Whether the style tests a cite's position: a cite is the first of its item unless the caller
    // says otherwise (ctx.position), as no cite is cited before it (CSL). In the bibliography, a
    // position test is false. ⛔ No cite had a position, and a position="first" was false: Chicago
    // author-date's interview, cited in the text only, lost its date and medium
    testsPosition: reaches(ast, (n) => n.tests?.some((t) => t.test === 'position')),
    // Whether the style tests disambiguate="true": each cite and each entry counts the tests it runs
    // (ctx._dn, see _dis)
    testsDisambiguate: reaches(ast, (n) => n.tests?.some((t) => t.test === 'disambiguate')),
  }
}

/** The <names> elements the citation reaches, through its macros, not through a <substitute> */
function citationNames(ast) {
  const found = new Set()
  const seen = new Set()
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'names') found.add(node)
    if (node.type === 'text' && node.macro && !seen.has(node.macro)) {
      seen.add(node.macro)
      walk(ast.macros[node.macro])
    }
    for (const child of [...(node.children || []), ...(node.conditions || []), node.else]) walk(child)
  }
  walk(ast.citation?.layout)
  return found
}

// The collapse values that group an author-date citation's cites (CSL)
const CITE_GROUPING = new Set(['year', 'year-suffix', 'year-suffix-ranged'])

/**
 * Whether the citation or the bibliography can render a node that passes `test`, through the
 * macros they call
 */
function reaches(ast, test) {
  const seen = new Set()
  const walk = (node) => {
    if (!node || typeof node !== 'object') return false
    if (test(node)) return true
    if (node.type === 'text' && node.macro && !seen.has(node.macro)) {
      seen.add(node.macro)
      if (walk(ast.macros[node.macro])) return true
    }
    return [...(node.children || []), ...(node.conditions || []), node.else, node.substitute].some(walk)
  }
  return [ast.citation?.layout, ast.bibliography?.layout].some(walk)
}

// CSL's name variables
const NAME_VARIABLES = new Set(['author', 'chair', 'collection-editor', 'compiler', 'composer',
  'container-author', 'contributor', 'curator', 'director', 'editor', 'editor-translator',
  'editorial-director', 'executive-producer', 'guest', 'host', 'illustrator', 'interviewer',
  'narrator', 'organizer', 'original-author', 'performer', 'producer', 'recipient',
  'reviewed-author', 'script-writer', 'series-creator', 'translator'])

/**
 * Whether the style has a <substitute> (`hasSubst`), and the variables one can render (`subst`): the
 * names, text, number and date variables under it, through the macros it calls. Only their reads in
 * the generated code check for suppression (CSL 1.0.2: "Substituted variables are suppressed in the
 * rest of the output").
 */
function substitution(ast) {
  const vars = new Set()
  const roots = []
  const find = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'names' && node.substitute) roots.push(node.substitute)
    for (const child of node.children || []) find(child)
    for (const cond of node.conditions || []) find(cond)
    if (node.else) find(node.else)
    if (node.substitute) for (const child of node.substitute.children) find(child)
  }
  for (const macro of Object.values(ast.macros)) find(macro)
  if (ast.citation?.layout) find(ast.citation.layout)
  if (ast.bibliography?.layout) find(ast.bibliography.layout)

  const collect = (node, seen) => {
    if (!node) return
    switch (node.type) {
      case 'names':
        for (const v of node.variables) vars.add(v)
        for (const child of node.substitute?.children || []) collect(child, seen)
        break
      case 'text':
        if (node.variable) vars.add(node.variable === 'page-first' ? 'page' : node.variable)
        if (node.macro && !seen.has(node.macro)) {
          seen.add(node.macro)
          for (const child of ast.macros[node.macro]?.children || []) collect(child, seen)
        }
        break
      case 'number':
      case 'date':
        if (node.variable) vars.add(node.variable)
        break
      case 'group':
        for (const child of node.children) collect(child, seen)
        break
      case 'choose':
        for (const cond of node.conditions) for (const child of cond.children) collect(child, seen)
        for (const child of node.else?.children || []) collect(child, seen)
        break
    }
  }
  for (const root of roots) for (const child of root.children) collect(child, new Set())
  return { hasSubst: roots.length > 0, subst: vars }
}

/**
 * What _nameConfig adds for a sort key's names (ctx._sort): every name inverted, its parts apart,
 * no "and" nor et-al term, and the key's own et-al settings, its names-min, names-use-first and
 * names-use-last (CSL, "Sorting")
 */
const SORT_NAMES = `
  if (ctx._sort) { c.nameAsSortOrder = 'all'; c.sortKey = true; Object.assign(c, ctx._keyNames) }`

/**
 * Generated code for substitution, CSL 1.0.2 ("Substituted variables are suppressed in the rest of
 * the output"): what a <substitute> rendered is suppressed for the rest of the entry (a bibliography
 * entry, or one cite of a citation), within the substitution too, and counts as empty for the groups
 * after it.
 *
 *   ctx._sup   each suppressed variable → the <names> that substituted it, which still sees it
 *   ctx._rec   what the substitution being tried has rendered
 *
 * With no ctx._sup (a sort key), nothing is suppressed. `value`, when the generated code reads the
 * variable itself, is read in place of the item's field: a short form, title-short for title, or a
 * field with an alias (renderRead). The variable is suppressed and recorded by its name.
 */
const SUBSTITUTION = `function _val(item, ctx, name, value) {
  const s = ctx._sup
  return s && s.has(name) && s.get(name) !== ctx._in ? undefined : value || item[name]
}

function _get(item, ctx, name, value) {
  const r = ctx._rec
  if (r && r.has(name)) return undefined
  const v = _val(item, ctx, name, value)
  if (r && v != null && v !== '' && !(Array.isArray(v) && v.length === 0)) r.add(name)
  return v
}

function _sub(ctx, id) {
  return ctx._sup ? { ...ctx, _in: id, _rec: new Set() } : ctx
}

function _keep(ctx, sc, id) {
  if (sc._rec) for (const name of sc._rec) ctx._sup.set(name, id)
}`

/**
 * Generated code for a group's suppression, CSL 1.0.2: a group is suppressed when it calls a
 * variable and every variable it calls is empty, through its macros, its <choose> branches and its
 * groups. What runs decides, as citeproc-js has it: each group has a frame, ctx._gf, where a
 * variable that renders sets "ok" and one that renders nothing "called", and a term, a value or a
 * label that renders sets "term". A group renders when a variable did, or when it has only terms.
 * One that renders counts as a variable that did for the group around it; one suppressed, as the
 * variables it called. A macro is a group of its own, as in citeproc-js: one that prints an empty
 * edition and " ed." prints nothing. A year suffix counts only when there is one.
 */
const GROUPS = `function _frame(ctx) {
  return (ctx._gf = { up: ctx._gf, ok: false, called: false, term: false })
}

function _end(ctx, f) {
  ctx._gf = f.up
  const keep = f.ok || (f.term && !f.called)
  if (f.up) {
    if (keep) f.up.ok = true
    else if (f.called) f.up.called = true
  }
  return keep
}

function _var(ctx, v, quiet) {
  const f = ctx._gf
  if (f) {
    if (v) f.ok = true
    else if (!quiet) f.called = true
  }
  return v
}

function _term(ctx, v) {
  if (v && ctx._gf) ctx._gf.term = true
  return v
}`

/**
 * Generated code for the punctuation where a bibliography entry's or a citation's elements meet, run
 * on each whole: its affixes and delimiters merged, its spaces one, the locale's punctuation-in-quote.
 * ⛔ A citation had none of it: Bluebook's note "27  Nature Neuroscience 45", and APA's
 * "(“An Unsigned Report”, 2021)" for en-US's "(“An Unsigned Report,” 2021)".
 */
const PUNCTUATION = `function _normalizePunctuation(str, L) {
  if (!str) return ''
  // T matches one PUA token: a formatting mark or a quotation's (U+E000-E00F), a semantic span's
  // close (U+E022), or its open, which carries the span's class (U+E020 class U+E021); F, any run
  const T = '[\\uE000-\\uE00F\\uE022]|\\uE020[^\\uE021]*\\uE021'
  const F = '(?:' + T + ')*'
  // DISPLAY_EDGES
  // The locale's punctuation-in-quote: the periods and commas after a quotation's close (U+E00F)
  // move inside it, a mark twice in a row once, as citeproc-js merges them (Frontiers' title suffix
  // and delimiter, \`“A”, , in\` is \`“A,” in\`: ⛔ \`“A,”, in\`). One that then follows the quote's own
  // ending (\`Why?.”\`, \`A study..”\`) is dropped. An apostrophe is no quote: \`the workers’, in\`
  if (L.q) {
    str = str
      .replace(new RegExp('(\\uE00F)((?:' + T + '|[.,])*[.,])', 'g'), (m, q, run) =>
        run.replace(/[^.,]/g, '').replace(/([.,])\\1+/g, '$1') + q + run.replace(/[.,]/g, ''))
      .replace(new RegExp('([.!?])(' + F + ')([.,])(' + F + ')(\\uE00F)', 'g'), '$1$2$4$5')
  }
  // A period after a period, a question mark or an exclamation mark, through the tokens between
  // them and a quotation's close, is dropped, as citeproc-js merges them where elements meet
  // ("Inc..", "Why?.", en-GB's "‘Why?’.", Lancet's "145–89...", ABNT's "ed..."); not one inside a
  // word, a letter or a digit right after it (a link's "?.json"). An ellipsis in a value, inside
  // its span, is set aside (U+E0FF) and keeps its three ("Wait... what", "What?..."). ⛔ Two
  // periods merged, a third left ("145–89.."), and an ellipsis lost its periods ("Wait. what")
  str = str
    .replace(/\\.\\.\\./g, (m, i, s) => (s.lastIndexOf('\\uE020', i) > s.lastIndexOf('\\uE022', i) ? '\\uE0FF' : m))
    .replace(new RegExp('(?<=[.!?\\uE0FF](?:' + T + ')*)\\\\.(?![\\\\p{L}\\\\p{N}])', 'gu'), '')
    .replace(/\\uE0FF/g, '...')
  // Each quotation in the locale's quotes, the inner ones in another: “A ‘quoted’ phrase”
  let depth = 0
  str = str.replace(/[\\uE00E\\uE00F]/g, (t) => t === '\\uE00E'
    ? (depth++ % 2 ? L.t['open-inner-quote'] ?? '\u2018' : L.t['open-quote'] ?? '\u201c')
    : (--depth % 2 ? L.t['close-inner-quote'] ?? '\u2019' : L.t['close-quote'] ?? '\u201d'))
  return str
    // A comma, semicolon or colon twice where an affix or a delimiter meets another (",," "::") is
    // one, as citeproc-js merges them; not where both are in one span, a variable's own ("std::map")
    .replace(new RegExp('([,;:])(' + F + ')\\\\1', 'g'), (m, c, t, i, s) =>
      /[\\uE020\\uE022]/.test(t) || s.lastIndexOf('\\uE022', i) >= s.lastIndexOf('\\uE020', i) ? c + t : m)
    // Spaces with only tokens between them are one space, after the tokens that close and before
    // those that open: ", " then " 2021" in a span is ", <span class="csl-issued">2021</span>"
    .replace(new RegExp(' (?: |' + T + ')*', 'g'), (run) => {
      if (run.indexOf(' ', 1) < 0) return run
      const tokens = run.replace(/ /g, '')
      const close = /^[\\uE001\\uE003\\uE005\\uE007\\uE009\\uE00B\\uE00D\\uE022]*/.exec(tokens)[0]
      return close + ' ' + tokens.slice(close.length)
    })
    // No space at either end, through the tokens there: a suffix ". " last in an entry is "1992."
    // (⛔ "1992. ", its space before the span's close, which trim() does not reach)
    .replace(new RegExp('^(' + F + ') +'), '$1')
    .replace(new RegExp(' +(' + F + ')$'), '$1')
    .trim()
}`

/**
 * Generated code, in _normalizePunctuation, for a display's edges (U+E011-E018, see display): no
 * space at one, through the tokens there, as its div and its line in text set it apart; the
 * punctuation that starts one goes before it, to what it follows, and the punctuation after its end
 * inside it, the layout's suffix in the last, as citeproc-js moves them. ⛔ Arctic's link, in a
 * block after the entry with a prefix ". ", printed its period first on the link's line
 */
const DISPLAY_EDGES = `  if (/[\\uE011-\\uE018]/.test(str)) {
    str = str
      .replace(new RegExp('(?: |' + T + ')*[\\uE011-\\uE018](?: |' + T + ')*', 'g'), (m) => m.replace(/ /g, ''))
      .replace(new RegExp('([\\uE011\\uE013\\uE015\\uE017]' + F + ')([.,;:]+) *', 'g'), '$2$1')
      .replace(new RegExp('([\\uE012\\uE014\\uE016\\uE018]' + F + ')([.,;:]+) *', 'g'), '$2$1')
  }
`

/**
 * Generated code for a cite's names, in a citation that groups its cites (CSL cite grouping): the
 * first <names> that renders in a cite records what it rendered in ctx._nn, for the registry to
 * group the cites by, and renders nothing when ctx._nn.off asks it to (a cite after the first of its
 * group, with collapse="year"). The groups around it count it as rendered. Names a <substitute> of
 * these renders are theirs: `_nnOpen` takes the first <names> that opens, `_nnClose` records it.
 */
const CITE_NAMES = `function _nnOpen(ctx) {
  const nn = ctx._nn
  return !!nn && nn.names == null && !nn.busy && (nn.busy = true)
}

function _nnClose(ctx, own, v) {
  if (own) {
    ctx._nn.busy = false
    if (v) {
      ctx._nn.names = v
      if (ctx._nn.off) return ''
    }
  }
  return v
}`

/**
 * A variable read where the generated code renders it: the item's own value, or, for a variable a
 * <substitute> can render, `_get`, hoisted into a statement so it reads (and records) once. With
 * `short`, the variable's short form, read in its place when the item has it (SHORT_FORMS).
 */
function renderRead(variable, ctx, indent, short) {
  const shortRead = short && variableAccessor(short)
  if (!ctx.subst.has(variable)) {
    return { code: '', expr: shortRead ? `(${shortRead} || ${variableAccessor(variable)})` : variableAccessor(variable) }
  }
  // _get reads the item's field, unless given what to read in its place: the short form, or the
  // field with its alias (ALIASES)
  const value = shortRead || (ALIASES[variable] ? variableAccessor(variable) : '')
  const r = ctx.freshVar('_r')
  return { code: `${indent}const ${r} = _get(item, ctx, ${JSON.stringify(variable)}${value ? ', ' + value : ''})`, expr: r }
}

/** A variable read that only tests it: suppressed like a render, nothing recorded. */
function checkRead(variable, ctx) {
  return ctx.subst.has(variable) ? `_val(item, ctx, ${JSON.stringify(variable)})` : variableAccessor(variable)
}

// ── Meta ─────────────────────────────────────────────────────────────────────

function buildMeta(ast) {
  const info = ast.info || {}
  const id = info.id || ''
  const shortId = id.replace(/^.*\//, '')

  const meta = {
    id: shortId,
    title: info.title || '',
    class: ast.class,
    version: ast.version,
    compiledWith: '@citestyle/compiler@0.1.0',
  }

  // Expose bibliography-level settings for registry use
  if (ast.bibliography?.subsequentAuthorSubstituteRule) {
    meta.subsequentAuthorSubstituteRule = ast.bibliography.subsequentAuthorSubstituteRule
  }
  if (ast.bibliography?.subsequentAuthorSubstitute != null) {
    meta.subsequentAuthorSubstitute = ast.bibliography.subsequentAuthorSubstitute
  }

  // Expose citation disambiguation settings for registry use
  if (ast.citation?.disambiguateAddYearSuffix) {
    meta.disambiguateAddYearSuffix = true
  }
  if (ast.citation?.disambiguateAddNames) {
    meta.disambiguateAddNames = true
  }
  if (ast.citation?.disambiguateAddGivenname) {
    meta.disambiguateAddGivenname = true
    meta.givennameDisambiguationRule = ast.citation.givennameDisambiguationRule || 'by-cite'
  }

  // Whether the style tests disambiguate="true": the registry renders it true for cites alike after
  // the names, the given names and the year suffixes it adds
  if (reaches(ast, (n) => n.tests?.some((t) => t.test === 'disambiguate'))) {
    meta.disambiguateCondition = true
  }

  // Expose collapse mode for cite collapsing in registry
  if (ast.citation?.collapseAttr) {
    meta.collapse = ast.citation.collapseAttr
  }

  // The citation layout's delimiter, where it has one, for the registry's cite grouping
  if (ast.citation?.layout?.delimiter != null) {
    meta.citationLayoutDelimiter = ast.citation.layout.delimiter
  }

  // Expose collapsing delimiters for author-date collapsing
  if (ast.citation?.citeGroupDelimiter != null) {
    meta.citeGroupDelimiter = ast.citation.citeGroupDelimiter
  }
  if (ast.citation?.yearSuffixDelimiter != null) {
    meta.yearSuffixDelimiter = ast.citation.yearSuffixDelimiter
  }
  if (ast.citation?.afterCollapseDelimiter != null) {
    meta.afterCollapseDelimiter = ast.citation.afterCollapseDelimiter
  }

  // The citation layout's prefix and suffix
  if (ast.citation?.layout?.prefix != null) {
    meta.citationLayoutPrefix = ast.citation.layout.prefix
  }
  if (ast.citation?.layout?.suffix != null) {
    meta.citationLayoutSuffix = ast.citation.layout.suffix
  }

  return meta
}

// ── Name options resolution ──────────────────────────────────────────────────

/**
 * Resolve name options: merge global defaults → citation/bibliography level.
 * These get further merged with per-names-element options at runtime.
 */
function resolveNameOptions(ast, sectionNode) {
  const opts = {}
  // Global inheritable options from <style>
  if (ast.nameOptions) Object.assign(opts, ast.nameOptions)
  // Section-level overrides
  if (sectionNode?.nameOptions) Object.assign(opts, sectionNode.nameOptions)
  return opts
}

// ── Macro generation ─────────────────────────────────────────────────────────

function generateMacro(name, macro, ctx) {
  const safeName = 'macro_' + name.replace(/[^a-zA-Z0-9_]/g, '_')
  const body = generateChildren(macro.children, ctx, '  ')
  // A macro is suppressed as a group is, as citeproc-js has it (GROUPS)
  return `function ${safeName}(item, ctx) {
  const _f = _frame(ctx)
${body.code}
  const _out = ${body.expr}
  return _end(ctx, _f) ? _out : ''
}`
}

// ── Bibliography generation ──────────────────────────────────────────────────

function generateBibliography(bibNode, ctx) {
  if (!bibNode.layout) return 'export function bibliography(item, ctx = {}) { return { text: "", html: "", parts: {}, links: {} } }'

  const layout = bibNode.layout
  const secondFieldAlign = bibNode.secondFieldAlign
  // display, but where second-field-align sets the first element apart, as citeproc-js has it
  ctx.layout = !secondFieldAlign
  const body = generateChildren(layout.children, ctx, '  ')
  ctx.layout = false
  const delimiter = layout.delimiter ? JSON.stringify(layout.delimiter) : '""'

  const sortCode = bibNode.sort ? generateSortFunction(bibNode.sort, 'bibliographySort', 'SORT_KEYS', 'BIB_NAME_OPTS') : ''

  // When second-field-align is set, the first layout element (typically citation-number)
  // is separated from the rest by a space in text output
  let joinCode
  if (secondFieldAlign && body.parts.length > 1) {
    joinCode = `  const _first = ${body.parts[0]}
  const _rest = [${body.parts.slice(1).join(', ')}].filter(v => v !== '').join(${delimiter})
  const _body = (_first ? _first + (/\\s[\\uE000-\\uE00F\\uE020-\\uE022]*$/.test(_first) ? '' : ' ') : '') + _rest`
  } else {
    joinCode = `  const _body = [${body.parts.join(', ')}].filter(v => v !== '').join(${delimiter})`
  }
  // The layout's affixes go around what it renders, and not around nothing, as citeproc-js has them.
  // ⛔ Both went after it: a prefix "> " printed "T> .", and an entry with nothing in it ".", as
  // Chicago's interview with no archive or link, which CMOS cites in the text only
  const affixed = [layout.prefix && JSON.stringify(layout.prefix), '_body', layout.suffix && JSON.stringify(layout.suffix)].filter(Boolean)
  joinCode += '\n' + layoutRaw(affixed.length > 1 ? '_body && ' + affixed.join(' + ') : '_body', layout, ctx)

  ctx.reach.punctuation = true

  // _normalizePunctuation (PUNCTUATION) sees punctuation and spaces through the PUA tokens between
  // them. Every variable is wrapped in a semantic span, its affixes inside, so two elements' affixes
  // and delimiters meet across a span's close and the next one's open, which carries its class.
  // ⛔ Its token pattern took U+E020-E022 one character at a time, never an open's class, and its
  // space collapse (/ +/) took no tokens at all: a delimiter's ", " and IEEE's year prefix " ", for a
  // conference paper with no month, printed "Academic Press,  2021" (citeproc-js: "Academic Press,
  // 2021").
  return `export function bibliography(item, ctx = {}) {
  ctx = { ...ctx, _secOpts: BIB_NAME_OPTS, _L: _locale(ctx)${ctx.hasSubst ? ', _sup: new Map()' : ''}${ctx.yearSuffixAfterYear ? ", _ys: { s: item['year-suffix'] }" : ''}${ctx.testsDisambiguate ? ', _dn: { n: 0 }' : ''} }
${body.code}
${joinCode}
  const _norm = _normalizePunctuation(_raw, ctx._L)
  const text = stripFormatting(_norm)
  const html = '<div class="csl-entry">' + toHtml(_norm) + '</div>'
  return {
    text,
    html,
    parts: _extractParts(item),
    links: _extractLinks(item),
  }
}

function _extractParts(item) {
  return {
    authors: item.author || [],
    year: readDate(item.issued)?.['date-parts']?.[0]?.[0]?.toString() || '',
    title: item.title || '',
    container: item['container-title'] || '',
    volume: item.volume?.toString() || '',
    issue: item.issue?.toString() || '',
    pages: item.page || '',
    doi: item.DOI || '',
    url: item.URL || '',
  }
}

function _extractLinks(item) {
  return {
    doi: item.DOI ? 'https://doi.org/' + item.DOI : null,
    url: item.URL || null,
    pdf: item.extended?.pdf_url || null,
  }
}

${sortCode}`
}


// ── Citation generation ──────────────────────────────────────────────────────

function generateCitation(citNode, ctx) {
  if (!citNode.layout) return 'export function citation(cites, ctx = {}) { return { text: "", html: "" } }'
  ctx.reach.punctuation = true

  const layout = citNode.layout
  const body = generateChildren(layout.children, ctx, '    ')
  // The cites apart by the layout's delimiter, none where it has none (CSL; citeproc-js's
  // layout_delimiter ""). ⛔ "; ": wikipedia-templates' "</ref>; <ref>", spip-cite's "(Smith 2020) ;
  // (Brown 2022)" for its own space between them
  const citeDelimiter = JSON.stringify(layout.delimiter ?? '')
  const sortCode = citNode.sort ? generateSortFunction(citNode.sort, 'citationSort', 'CITE_SORT_KEYS', 'CIT_NAME_OPTS') : ''

  // The citation's <sort> orders its cites (CSL), keeping the order they are given in where its keys
  // are alike (a stable sort).
  // ⛔ It was not read: APA cited "(Zeta, 2019; Adams, 2018)", where its sort, by author, then date,
  // gives "(Adams, 2018; Zeta, 2019)".
  // A citation that groups its cites takes the registry's plan for them (see collapse in
  // @citestyle/registry): ctx._ordered keeps the order they are given in, a cite's _nn says whether
  // its names render (off) and whether its date renders its year suffix alone (only), and records
  // the names, and its _delim is the delimiter before it. A citation that renders no <names> records
  // none for each cite, alike (citeproc-js groups its cites as one).
  const ys = [ctx.yearSuffixAfterYear && "s: (cite.item || cite)['year-suffix']", ctx.suffixCollapse && 'only: cite._nn?.only'].filter(Boolean)
  const citeCtx = [ctx.hasSubst && '_sup: new Map()', ys.length && `_ys: { ${ys.join(', ')} }`, ctx.groupsCites && '_nn: cite._nn', ctx.testsDisambiguate && '_dn: { n: 0 }'].filter(Boolean)
  return `export function citation(cites, ctx = {}) {
  const _outerCtx = { ...ctx, _secOpts: CIT_NAME_OPTS, _L: _locale(ctx)${ctx.testsPosition ? ', position: ctx.position ?? "first"' : ''} }${sortCode ? `
  if (cites.length > 1${ctx.groupsCites ? ' && !ctx._ordered' : ''}) cites = [...cites].sort((a, b) => citationSort(a.item || a, b.item || b, ctx))` : ''}
  const rendered = cites.map(cite => {
    ${citeCtx.length
    ? `let ctx = { ..._outerCtx, ${citeCtx.join(', ')} }
    if (cite._disambig) ctx._disambig = cite._disambig${ctx.groupsCites && !ctx.citeNames.size ? `
    if (cite._nn) cite._nn.names = ''` : ''}`
    : 'let ctx = cite._disambig ? { ..._outerCtx, _disambig: cite._disambig } : _outerCtx'}
    let item = cite.item || cite
    // The locator, without spaces around it, as citeproc-js reads it (⛔ "Title: 666" for " 666"), and
    // its type: its label, "page" when it has none; CSL 1.0.1's "sub verbo" is "sub-verbo"
    if (cite.locator != null) { item = { ...item, locator: String(cite.locator).trim(), _locatorLabel: cite.label === 'sub verbo' ? 'sub-verbo' : cite.label || 'page' } }
${body.code}
    return [${body.parts.join(', ')}].filter(v => v !== '').join('')
  })
  // Each cite in its own affixes, apart by the delimiter before it: a cite's _delim in a citation
  // that groups its cites, else the layout's (core's joinCites). ⛔ A cite's prefix and suffix were
  // not rendered: "(Smith 2000)" for "(See Smith 2000)"
${layoutRaw(`${layout.prefix ? JSON.stringify(layout.prefix) + ' + ' : ''}joinCites(rendered, cites, ${citeDelimiter})${layout.suffix ? ' + ' + JSON.stringify(layout.suffix) : ''}`, layout, ctx)}
  const _norm = _normalizePunctuation(_raw, _outerCtx._L)
  const text = stripFormatting(_norm)
  const html = '<span class="csl-citation">' + toHtml(_norm) + '</span>'
  return { text, html }
}${sortCode}`
}

/**
 * What a layout renders (`expr`, its affixes in it) as `_raw`, in the layout's formatting, as
 * citeproc-js sets it: CSL allows font-style, font-weight, font-variant, text-decoration and
 * vertical-align on a <layout>. ⛔ A citation's vertical-align="sup" was read, and no other:
 * Science Translational Medicine's italic "(1, 2)" printed in roman
 */
function layoutRaw(expr, layout, ctx) {
  const formatted = applyFormatting('_layout', { ...layout, quotes: false }, ctx)
  return formatted === '_layout' ? `  const _raw = ${expr}` : `  const _layout = ${expr}\n  const _raw = ${formatted}`
}

// ── Sort generation ──────────────────────────────────────────────────────────

/**
 * A section's comparator, from its <sort>: `bibliographySort` or `citationSort`, compares two items by
 * the keys, rendered with the section's name options.
 *
 * @param {object} sort - the parsed <sort>
 * @param {string} name - the exported function
 * @param {string} keysName - the constant its keys are in
 * @param {string} nameOpts - the section's name options' constant
 */
function generateSortFunction(sort, name, keysName, nameOpts) {
  if (!sort.keys.length) return ''

  // Date variables that need special sort key extraction
  const dateVars = new Set(['accessed', 'available-date', 'event-date', 'issued', 'original-date', 'submitted'])

  const keys = sort.keys.map(key => {
    const dir = key.sort === 'descending' ? -1 : 1
    // names-min, names-use-first and names-use-last set the et-al of the names the key renders (CSL)
    const names = {}
    if (key.namesMin != null) names.etAlMin = parseInt(key.namesMin, 10)
    if (key.namesUseFirst != null) names.etAlUseFirst = parseInt(key.namesUseFirst, 10)
    if (key.namesUseLast != null) names.etAlUseLast = key.namesUseLast === 'true'
    const kc = Object.keys(names).length ? `{ ...c, _keyNames: ${JSON.stringify(names)} }` : 'c'
    if (key.macro) {
      const safeName = 'macro_' + key.macro.replace(/[^a-zA-Z0-9_]/g, '_')
      return `  [(item, c) => stripFormatting(${safeName}(item, ${kc})), ${dir}]`
    }
    if (key.variable) {
      const acc = variableAccessor(key.variable)
      if (dateVars.has(key.variable)) return `  [(item) => dateSortKey(${acc}), ${dir}]`
      // The label the style renders, without its year suffix
      if (key.variable === 'citation-label') return `  [(item) => ${acc} || citationLabel(item), ${dir}]`
      // A name variable's names in their long form (CSL)
      if (NAME_VARIABLES.has(key.variable)) {
        return `  [(item, c) => ${acc} && ${acc}.length ? formatNames(${acc}, _nameConfig(${kc}, { form: 'long' })) : '', ${dir}]`
      }
      return `  [(item) => ${acc} == null ? '' : stripNocaseSpans(String(${acc})), ${dir}]`
    }
    return null
  }).filter(Boolean)

  // Each key renders as a sort key (ctx._sort): its text without formatting, its names and dates as
  // CSL sorts them, compared in the locale's collation (core's compareByKeys)
  return `
const ${keysName} = [
${keys.join(',\n')}
]

export function ${name}(a, b, ctx) {
  return compareByKeys(a, b, ${keysName}, { _L: _locale(ctx), _secOpts: ${nameOpts}, _sort: true })
}`
}

// ── Children rendering ───────────────────────────────────────────────────────

/**
 * Generate code for an array of rendering elements.
 *
 * Returns { code: string (statements), parts: string[] (expressions), expr: string }
 */
function generateChildren(children, ctx, indent) {
  const stmts = []
  const parts = []

  for (const child of children) {
    const result = generateElement(child, ctx, indent)
    if (result.code) stmts.push(result.code)
    parts.push(result.expr)
  }

  return {
    code: stmts.join('\n'),
    parts,
    expr: parts.length === 1
      ? parts[0]
      : `[${parts.join(', ')}].filter(v => v !== '').join('')`,
  }
}

// ── Element generation ───────────────────────────────────────────────────────

function generateElement(node, ctx, indent) {
  // An element of the bibliography's layout, or of a <choose> in it, is the one display sets apart
  // (ctx.layout): not one inside another, as citeproc-js reads it
  const layout = ctx.layout
  if (node.type !== 'choose') ctx.layout = false
  const result = generateElementOf(node, ctx, indent)
  ctx.layout = layout
  return layout && Object.hasOwn(DISPLAY, node.display ?? '') ? display(result, node.display, ctx, indent) : result
}

function generateElementOf(node, ctx, indent) {
  switch (node.type) {
    case 'text': return generateTextElement(node, ctx, indent)
    case 'number': return generateNumberElement(node, ctx, indent)
    case 'label': return generateLabelElement(node, ctx, indent)
    case 'group': return generateGroupElement(node, ctx, indent)
    case 'choose': return generateChooseElement(node, ctx, indent)
    case 'names': return generateNamesElement(node, ctx, indent)
    case 'date': return generateDateElement(node, ctx, indent)
    default: return { code: '', expr: "''" }
  }
}

// Each display's tokens (U+E011-E018): core's toHtml sets them as citeproc-js's divs, and
// stripFormatting each on a line of its own
const DISPLAY = {
  block: ['\\uE011', '\\uE012'],
  'left-margin': ['\\uE013', '\\uE014'],
  'right-inline': ['\\uE015', '\\uE016'],
  indent: ['\\uE017', '\\uE018'],
}

/**
 * An element that CSL's display sets apart, in its tokens, affixes and all, as citeproc-js wraps
 * it. ⛔ Not read: an annotated bibliography's note ran on after its entry, "https://doi.org/
 * 10.1000/xyzThis is the annotation.", and a heading's names before the year, "Jones, Bob 2019A
 * book of things"
 */
function display(result, kind, ctx, indent) {
  ctx.reach.display = true
  const d = ctx.freshVar('_d')
  const [open, close] = DISPLAY[kind]
  const code = [result.code, `${indent}const ${d} = ${result.expr}`].filter(Boolean).join('\n')
  return { code, expr: `(${d} && '${open}' + ${d} + '${close}')` }
}

// ── Ranges ───────────────────────────────────────────────────────────────────

// The variables whose ranges of numbers get the locale's page-range-delimiter, as citeproc-js and
// the CSL test suite have it ("pp. 45–67", "vol. 1–3", "no. 3–4"). Not "number", which holds
// report and standard numbers ("ISO 9001-2015").
const RANGE_VARIABLES = new Set(['page', 'locator', 'volume', 'issue', 'edition'])

// A link's and an identifier's quotes and apostrophes stay as written, for it to work (readQuotes
// reads the others'). citeproc-js curls them: "https://example.org/it’s"
const VERBATIM = new Set(['URL', 'DOI', 'PMID', 'PMCID', 'ISBN', 'ISSN'])

/**
 * The variables form="short" prints the short form of: `<variable>-short` in the item, as
 * title-short and container-title-short, and the long form when the item has no short one (CSL
 * 1.0.2). The list is citeproc-js's, which reads the same fields.
 */
const SHORT_FORMS = new Set(['title', 'container-title', 'collection-title', 'event', 'event-place',
  'publisher', 'publisher-place', 'authority', 'genre', 'medium', 'jurisdiction', 'archive', 'archive-place'])

/**
 * The code for a value's ranges (core's pageRange): page-range-format shortens those of a page,
 * and of a locator that counts pages (CSL)
 */
function ranges(value, variable, ctx) {
  ctx.reach.pageRanges = true
  const format = ctx.pageRangeFormat ? JSON.stringify(ctx.pageRangeFormat) : 'undefined'
  const forThis = variable === 'page'
    ? format
    : variable === 'locator' && ctx.pageRangeFormat
      ? `((item._locatorLabel || 'page') === 'page' ? ${format} : undefined)`
      : 'undefined'
  return `pageRange(${value}, ${forThis}, ctx._L.prd)`
}

// ── Text ─────────────────────────────────────────────────────────────────────

function generateTextElement(node, ctx, indent) {
  const v = ctx.freshVar()

  let valueExpr
  let read = { code: '' }

  if (node.variable) {
    // page-first: derive from page variable (extract first page from range)
    if (node.variable === 'page-first') {
      read = renderRead('page', ctx, indent)
      const pageAcc = read.expr
      valueExpr = `(${pageAcc} != null && ${pageAcc} !== '' ? stripNocaseSpans(String(${pageAcc})).split(/[-\u2013,\\s]/)[0] : '')`
    } else if (node.variable === 'citation-label') {
      // The item's label, or the one citeproc-js makes from its names and its year (core's
      // citationLabel), and its year suffix after it, as citeproc-js puts it: DIN 1505-2
      // alphanumeric's "[Smi20a]". ⛔ An item with no label of its own had none: "[]"
      read = renderRead(node.variable, ctx, indent)
      valueExpr = `(readQuotes(readMarkup(${read.expr} || citationLabel(item))) + (ctx._sort ? '' : item['year-suffix'] || ''))`
    } else if (RANGE_VARIABLES.has(node.variable)) {
      read = renderRead(node.variable, ctx, indent)
      const accessor = read.expr
      // Its quotations too (readQuotes): a locator's "s.v. "gargoyle"" is en-US's “gargoyle”
      valueExpr = `(${accessor} != null && ${accessor} !== '' ? readQuotes(${ranges(`stripNocaseSpans(String(${accessor}))`, node.variable, ctx)}) : '')`
    } else {
      const short = node.form === 'short' && SHORT_FORMS.has(node.variable) ? node.variable + '-short' : undefined
      read = renderRead(node.variable, ctx, indent, short)
      const accessor = read.expr
      // The value as text, its markup (<i>, <sup>, <sc>) as formatting tokens. ⛔ Its tags were
      // text, escaped in HTML: "The &lt;i&gt;Homo sapiens&lt;/i&gt; genome". Its quotations are
      // quotes the locale sets (readQuotes), but in a link or an identifier
      valueExpr = VERBATIM.has(node.variable) ? `readMarkup(${accessor})` : `readQuotes(readMarkup(${accessor}))`
    }
    // A sort key has no year suffix, as in citeproc-js: the suffixes follow the bibliography's order
    if (node.variable === 'year-suffix' && ctx.sorting) valueExpr = `(ctx._sort ? '' : ${valueExpr})`
    // For the groups around it: the variable rendered, or was called and rendered nothing. A year
    // suffix the registry has not given counts as neither (GROUPS).
    valueExpr = `_var(ctx, ${valueExpr}${node.variable === 'year-suffix' ? ', true' : ''})`
  } else if (node.macro) {
    const safeName = 'macro_' + node.macro.replace(/[^a-zA-Z0-9_]/g, '_')
    valueExpr = `${safeName}(item, ctx)`
  } else if (node.term) {
    const termKey = node.form && node.form !== 'long' ? node.term + ':' + node.form : node.term
    ctx.reach.keys.add(termKey)
    valueExpr = `_term(ctx, getTerm(ctx._L, ${JSON.stringify(termKey)}${node.plural === 'true' ? ', true' : ''}))`
  } else if (node.value) {
    // Its quotations are the locale's, as a value's are (readQuotes): \`<text value="'friend'"/>\` is
    // “friend” in en-US, set by depth in a quoted macro. ⛔ They were as written: 'friend'
    const value = JSON.stringify(readQuotes(node.value)).replace(/[\uE00E-\uE010]/g, (q) => '\\u' + q.charCodeAt(0).toString(16))
    valueExpr = `_term(ctx, ${value})`
  } else {
    return { code: '', expr: "''" }
  }

  const code = (read.code ? read.code + '\n' : '') + `${indent}const ${v} = ${valueExpr}`
  let expr = v

  // Apply text-case (applyTextCase handles nocase span protection + stripping). A variable's or a
  // macro's title case is for an English item only (CSL 1.0.2): its language, else the style's
  // default locale's (DEF: its default-locale, or the locale it was compiled with). Not the locale
  // passed as it formats, which sets terms, dates and quotes: a site in two languages formats one
  // work with en-US and with fr-FR, and its titles are cased alike in both.
  // ⛔ Every item was title-cased: a German one, "Syntax Und Stilistik" for "Syntax und Stilistik";
  // then an item with no language was not, in a French pack: "The regulator and the city"
  if (node.textCase === 'title' && (node.variable || node.macro)) {
    ctx.reach.title = true
    expr = `_title(${expr}, item)`
  } else if (node.textCase) {
    expr = applyTextCase(expr, node.textCase)
  } else if (node.variable) {
    // No text-case but variable may contain nocase spans — strip them
    expr = `stripNocaseSpans(${expr})`
  }
  // Apply strip-periods
  if (node.stripPeriods) expr = `${expr}.replace(/\\./g, '')`
  // Apply formatting (for text output, formatting is mostly no-op; for HTML it wraps)
  expr = applyFormatting(expr, node, ctx)
  // Apply affixes
  expr = applyAffixes(expr, node)
  // Apply semantic class for variable-based text elements
  if (node.variable) {
    expr = wrapSemantic(expr, node.variable)
  }

  return { code, expr }
}

// ── Number ───────────────────────────────────────────────────────────────────

function generateNumberElement(node, ctx, indent) {
  const v = ctx.freshVar()
  const read = renderRead(node.variable, ctx, indent)
  const accessor = read.expr
  const value = RANGE_VARIABLES.has(node.variable)
    ? `${accessor} != null && ${accessor} !== '' ? ${ranges(`String(${accessor})`, node.variable, ctx)} : ''`
    : `${accessor} != null ? String(${accessor}) : ''`
  let code = (read.code ? read.code + '\n' : '') + `${indent}const ${v} = _var(ctx, ${value})`

  let expr = v
  if (node.form === 'ordinal' || node.form === 'long-ordinal') {
    // The ordinal takes the gender of the term for the variable ("1re éd.", "1er volume")
    const noun = variableToTermName(node.variable)
    ctx.reach.ordinals = true
    ctx.reach.nouns.add(noun)
    if (node.form === 'long-ordinal') ctx.reach.longOrdinals = true
    expr = `(${v} && !isNaN(Number(${v})) ? formatOrdinal(ctx._L, Number(${v}), ${JSON.stringify(noun)}${node.form === 'long-ordinal' ? ', true' : ''}) : ${v})`
  } else if (node.form === 'roman') {
    expr = `(${v} && !isNaN(Number(${v})) ? roman(Number(${v})) : ${v})`
  }

  // The number's text case, in the language of the locale it formats in: "XXIII", "First".
  // ⛔ It was dropped
  if (node.textCase) expr = `applyTextCase(${expr}, ${JSON.stringify(node.textCase)}, ctx._L.lang)`
  expr = applyFormatting(expr, node, ctx)
  expr = applyAffixes(expr, node)
  expr = wrapSemantic(expr, node.variable)

  return { code, expr }
}

// ── Label ────────────────────────────────────────────────────────────────────

function generateLabelElement(node, ctx, indent) {
  const v = ctx.freshVar()
  const variable = node.variable

  // Determine term key — locator is special: its term comes from the cite's label property at runtime
  const isLocator = variable === 'locator'
  const termName = variableToTermName(variable)
  const formSuffix = node.form && node.form !== 'long' ? ':' + node.form : ''
  let termKey = isLocator
    ? `(item._locatorLabel || 'page') + ${JSON.stringify(formSuffix)}`
    : JSON.stringify(termName + formSuffix)
  if (isLocator) ctx.reach.locatorForms.add(node.form || 'long')
  else ctx.reach.keys.add(termName + formSuffix)
  // A <names>'s two variables with the same names take their common term (generateNamesElement)
  if (node._common) {
    termKey = `(${node._common.when} ? ${JSON.stringify(node._common.term + formSuffix)} : ${termKey})`
    ctx.reach.keys.add(node._common.term + formSuffix)
  }

  const accessor = checkRead(variable, ctx)
  // Labels should produce empty string when their variable is empty
  const emptyCheck = `(${accessor} == null || ${accessor} === ''${
    ['page', 'number-of-pages', 'number-of-volumes', 'volume', 'issue', 'edition', 'chapter-number', 'locator'].includes(variable)
      ? '' : ` || (Array.isArray(${accessor}) && ${accessor}.length === 0)`
  })`

  // For the groups around it, a label counts as a term (GROUPS)
  let code
  if (node.plural === 'always') {
    code = `${indent}const ${v} = _term(ctx, ${emptyCheck} ? '' : getTerm(ctx._L, ${termKey}, true))`
  } else if (node.plural === 'never') {
    code = `${indent}const ${v} = _term(ctx, ${emptyCheck} ? '' : getTerm(ctx._L, ${termKey}))`
  } else {
    // contextual: plural from the variable's value (core's labelTerm), which reads the locale's
    // "and" in it ("213 et 235")
    ctx.reach.keys.add('and')
    code = `${indent}const ${v} = _term(ctx, labelTerm(ctx._L, ${termKey}, ${accessor}))`
  }

  let expr = v
  if (node.stripPeriods) expr = `${expr}.replace(/\\./g, '')`
  expr = applyTextCase(expr, node.textCase)
  expr = applyFormatting(expr, node, ctx)
  expr = applyAffixes(expr, node)

  return { code, expr }
}

// ── Group ────────────────────────────────────────────────────────────────────

function generateGroupElement(node, ctx, indent) {
  const delimiter = node.delimiter ? JSON.stringify(node.delimiter) : "''"
  const g = ctx.freshVar('_g')
  const f = ctx.freshVar('_f')
  const partsVar = ctx.freshVar('_gp')
  const lines = []

  // The group's frame, where what renders in it is recorded (GROUPS); its parts are all rendered,
  // macros included, before the frame closes
  lines.push(`${indent}const ${f} = _frame(ctx)`)
  if (node.children.some(c => c.type === 'choose')) {
    // A <choose>'s branch children are the group's own parts, each apart by its delimiter, and so
    // are those of a <choose> in a branch, as citeproc-js has them. ⛔ A <choose> in a branch joined
    // its children with nothing: Chicago's interview cite "(Novelist“On Writing”)"
    lines.push(`${indent}const ${partsVar} = []`)
    const push = (children, indent) => {
      for (const child of children) {
        if (child.type !== 'choose') {
          const result = generateElement(child, ctx, indent)
          if (result.code) lines.push(result.code)
          lines.push(`${indent}${partsVar}.push(${result.expr})`)
          continue
        }
        const branches = child.conditions.map((cond, i) => [`${i === 0 ? 'if' : 'else if'} (${generateConditionTest(cond, ctx)})`, cond.children])
        if (child.else) branches.push(['else', child.else.children])
        for (const [head, children] of branches) {
          lines.push(`${indent}${head} {`)
          push(children, indent + '  ')
          lines.push(`${indent}}`)
        }
      }
    }
    push(node.children, indent)
  } else {
    const children = generateChildren(node.children, ctx, indent)
    if (children.code) lines.push(children.code)
    lines.push(`${indent}const ${partsVar} = [${children.parts.join(', ')}]`)
  }
  lines.push(`${indent}const ${g} = _end(ctx, ${f}) ? ${partsVar}.filter(v => v !== '').join(${delimiter}) : ''`)

  let expr = g
  expr = applyFormatting(expr, node, ctx)
  expr = applyAffixes(expr, node)

  return { code: lines.join('\n'), expr }
}

// ── Choose ───────────────────────────────────────────────────────────────────

function generateChooseElement(node, ctx, indent) {
  const v = ctx.freshVar('_ch')
  const lines = []

  lines.push(`${indent}let ${v} = ''`)

  for (let i = 0; i < node.conditions.length; i++) {
    const cond = node.conditions[i]
    const keyword = i === 0 ? 'if' : 'else if'
    const test = generateConditionTest(cond, ctx)
    const body = generateChildren(cond.children, ctx, indent + '  ')

    lines.push(`${indent}${keyword} (${test}) {`)
    if (body.code) lines.push(body.code)
    lines.push(`${indent}  ${v} = ${body.expr}`)
    lines.push(`${indent}}`)
  }

  if (node.else) {
    const body = generateChildren(node.else.children, ctx, indent + '  ')
    lines.push(`${indent}else {`)
    if (body.code) lines.push(body.code)
    lines.push(`${indent}  ${v} = ${body.expr}`)
    lines.push(`${indent}}`)
  }

  return { code: lines.join('\n'), expr: v }
}

function generateConditionTest(cond, ctx) {
  // Flatten all individual checks from all test attributes, then apply
  // the match mode once. This avoids double-application of match="none"
  // when a test attribute has multiple values (e.g., variable="page volume").
  const allChecks = []

  for (const t of cond.tests) {
    if (t.test === 'type') {
      // The item has one of the types: one check, whatever the match, as citeproc-js reads it (no
      // item has two types). ⛔ Under match="all" each type was one: ASA's <if type="book dataset"
      // variable="version" match="all"> was never true, and a dataset's title went in quotes
      const types = t.values.map((v) => `item.type === ${JSON.stringify(v)}`)
      allChecks.push(types.length > 1 ? `(${types.join(' || ')})` : types[0])
    } else if (t.test === 'variable') {
      for (const v of t.values) {
        const acc = variableAccessor(v)
        allChecks.push(`(${acc} != null && ${acc} !== '')`)
      }
    } else if (t.test === 'is-numeric') {
      ctx.numeric = true
      for (const v of t.values) {
        const acc = variableAccessor(v)
        allChecks.push(`(${acc} != null && _num(${acc}))`)
      }
    } else if (t.test === 'disambiguate') {
      // True for a cite the registry could tell from others alike in no other way, and for its entry
      // (meta.disambiguateCondition), a test at a time (_dis). ⛔ Nothing set it: MLA cited two works
      // of one author's alike
      ctx.disambiguates = true
      allChecks.push('_dis(ctx)')
    } else if (t.test === 'is-uncertain-date') {
      for (const v of t.values) {
        const acc = variableAccessor(v)
        allChecks.push(`(${acc} && readDate(${acc}).circa)`)
      }
    } else if (t.test === 'position') {
      for (const v of t.values) allChecks.push(`ctx.position === ${JSON.stringify(v)}`)
    } else if (t.test === 'locator') {
      // The cite's locator type (set only on a cite with a locator); ⛔ this tested ctx.locator, never set
      for (const v of t.values) allChecks.push(`item._locatorLabel === ${JSON.stringify(v)}`)
    }
  }

  if (allChecks.length === 0) return 'true'
  if (allChecks.length === 1) {
    if (cond.match === 'none') return `!(${allChecks[0]})`
    return allChecks[0]
  }
  if (cond.match === 'any') return '(' + allChecks.join(' || ') + ')'
  if (cond.match === 'none') return allChecks.map(c => `!(${c})`).join(' && ')
  return '(' + allChecks.join(' && ') + ')'
}

// ── Names ────────────────────────────────────────────────────────────────────

function generateNamesElement(node, ctx, indent) {
  const v = ctx.freshVar('_n')
  const lines = []

  // Build the element-level name options (resolved at runtime via _nameConfig)
  const nameNode = node.nameNode || {}
  const elementOpts = buildElementNameOpts(nameNode, node.etAlNode)
  ctx.reach.keys.add('and').add(elementOpts._etAlTerm || 'et-al')

  lines.push(`${indent}let ${v} = ''`)
  // In a citation that groups its cites, the first names a cite renders are its names (CITE_NAMES)
  const own = ctx.citeNames?.has(node) ? ctx.freshVar('_o') : null
  if (own) lines.push(`${indent}const ${own} = _nnOpen(ctx)`)
  // One variable's names, its label and its span, into v
  const render = (variable, accessor, ind, common) => {
    lines.push(`${ind}${v} = formatNames(${accessor}, _nameConfig(ctx, ${JSON.stringify(elementOpts)}))`)

    // The variable's label, with its own affixes, on the side of the name it sits on in the style:
    // after it ("Goodfellow & Bengio (Eds.)") or before it ("edited by Goodfellow and Bengio").
    // ⛔ It rendered only for a second variable onward, always after the names, with a space added.
    if (node.labelNode) {
      const labelGen = generateLabelElement({ ...node.labelNode, variable, _common: common }, ctx, ind)
      if (labelGen.code) lines.push(labelGen.code)
      // A sort key has no label (CSL)
      const test = ctx.sorting ? `${v} && !ctx._sort` : v
      lines.push(node.labelBefore
        ? `${ind}if (${test}) ${v} = ${labelGen.expr} + ${v}`
        : `${ind}if (${test}) ${v} += ${labelGen.expr}`)
    }

    // Semantic wrapping for this name variable
    lines.push(`${ind}if (${v}) ${v} = '\\uE020${variable}\\uE021' + ${v} + '\\uE022'`)
  }

  // Several variables render each its names, in order, apart by the names' delimiter (else the
  // inherited names-delimiter), and the <substitute> runs when they are all empty (CSL). Two with
  // the same names render the first's, with a label, in their common term when the locale has one
  // ("ed. & trans."), and a count is their names' count. ⛔ The first that had names rendered alone:
  // a translator after an editor was dropped ("Edited by Ed Editor." for "Edited by Ed Editor.
  // Translated by Tom Translator.")
  const multi = node.variables.length > 1
  const list = multi ? ctx.freshVar('_nl') : null
  if (multi) {
    lines.push(`${indent}const ${list} = []`)
    const count = nameNode.form === 'count'
    // A variable a <substitute> can render is read once (_get records it)
    const accessors = node.variables.map((variable) => {
      if (!ctx.subst.has(variable)) return variableAccessor(variable)
      const a = ctx.freshVar('_nv')
      lines.push(`${indent}const ${a} = _get(item, ctx, ${JSON.stringify(variable)})`)
      return a
    })
    let common = null
    const term = [...node.variables].sort().join('')
    if (node.variables.length === 2 && node.labelNode && !count && definesTerm(ctx.ast, term)) {
      const [a, b] = accessors
      const form = node.labelNode.form && node.labelNode.form !== 'long' ? ':' + node.labelNode.form : ''
      common = { when: ctx.freshVar('_m'), term }
      ctx.sameNames = true
      ctx.reach.keys.add(term + form)
      lines.push(`${indent}const ${common.when} = _same(${a}, ${b}, ctx._L, ${JSON.stringify(term + form)})`)
    }
    node.variables.forEach((variable, i) => {
      const acc = accessors[i]
      lines.push(`${indent}if (${i && common ? `!${common.when} && ` : ''}${acc} && ${acc}.length) {`)
      if (count) {
        lines.push(`${indent}  ${list}.push(formatNames(${acc}, _nameConfig(ctx, ${JSON.stringify(elementOpts)})))`)
      } else {
        render(variable, acc, indent + '  ', i ? null : common)
        lines.push(`${indent}  ${list}.push(${v})`)
      }
      lines.push(`${indent}}`)
    })
    const delimiter = node.delimiter != null ? JSON.stringify(node.delimiter) : "((ctx._secOpts || NAME_OPTS).namesDelimiter ?? '')"
    lines.push(count
      ? `${indent}${v} = ${list}.length ? String(${list}.reduce((s, x) => s + +x, 0)) : ''`
      : `${indent}${v} = ${list}.filter(Boolean).join(${delimiter})`)
  } else {
    // A variable a <substitute> can render is read once, where its branch tests it
    const nv = node.variables.some((x) => ctx.subst.has(x)) ? ctx.freshVar('_nv') : null
    if (nv) lines.push(`${indent}let ${nv}`)
    for (const variable of node.variables) {
      let test
      let accessor
      if (ctx.subst.has(variable)) {
        test = `(${nv} = _get(item, ctx, ${JSON.stringify(variable)})) && ${nv}.length`
        accessor = nv
      } else {
        accessor = variableAccessor(variable)
        test = `${accessor} && ${accessor}.length`
      }
      lines.push(`${indent}if (${test}) {`)
      render(variable, accessor, indent + '  ', null)
      lines.push(`${indent}}`)
    }
  }

  // Substitute fallback chain, for names whose variables are all empty: the first child that renders
  // anything is used, and what it rendered is suppressed for the rest of the entry (SUBSTITUTION). A
  // child is tried only while nothing is. Names a subsequent-author-substitute "" replaced are not
  // empty: ⛔ their title rendered in their place
  if (node.substitute) {
    const id = ++ctx.substIds
    const done = ctx.freshVar('_s')
    lines.push(multi ? `${indent}if (!${list}.length) {` : node.variables.length ? `${indent}else {` : `${indent}{`)
    lines.push(`${indent}  let ${done} = false`)
    for (const sub of node.substitute.children) {
      const subGen = generateElement(sub, ctx, indent + '      ')
      // A term the locale defines ends the substitution even when it is empty, as citeproc-js
      // does (CSL test suite: substitute_SubstituteOnlyOnceTermEmpty)
      const termKey = sub.type === 'text' && sub.term ? (sub.form && sub.form !== 'long' ? sub.term + ':' + sub.form : sub.term) : null
      lines.push(`${indent}  if (!${done}) {`)
      lines.push(`${indent}    const _sc = _sub(ctx, ${id})`)
      lines.push(`${indent}    {`)
      lines.push(`${indent}      const ctx = _sc`)
      if (subGen.code) lines.push(subGen.code)
      lines.push(`${indent}      ${v} = ${subGen.expr}`)
      lines.push(`${indent}      ${done} = !!${v}${termKey ? ` || ctx._L.t[${JSON.stringify(termKey)}] != null` : ''}`)
      lines.push(`${indent}    }`)
      lines.push(`${indent}    if (${v}) _keep(ctx, _sc, ${id})`)
      lines.push(`${indent}  }`)
    }
    lines.push(`${indent}}`)
    // What the <substitute> rendered (a title), in the first names a bibliography entry renders:
    // one name, for the subsequent-author-substitute (core's subsequentAuthor)
    lines.push(`${indent}${v} = subsequentAuthor(ctx._sas, ${v})`)
  }
  // For the groups around it: these names rendered, or were called and rendered nothing
  lines.push(`${indent}_var(ctx, ${v})`)
  if (own) lines.push(`${indent}${v} = _nnClose(ctx, ${own}, ${v})`)

  let expr = v
  expr = applyFormatting(expr, node, ctx)
  expr = applyAffixes(expr, node)

  return { code: lines.join('\n'), expr }
}

/**
 * Build element-level name options from a <name> node.
 * Only includes properties explicitly set on the element.
 * Runtime resolution via _nameConfig merges global → section → element.
 */
function buildElementNameOpts(nameNode, etAlNode) {
  const opts = {}

  if (nameNode.and != null) opts.and = nameNode.and
  if (nameNode.delimiter != null) opts.delimiter = nameNode.delimiter
  if (nameNode.delimiterPrecedesLast != null) opts.delimiterPrecedesLast = nameNode.delimiterPrecedesLast
  if (nameNode.etAlMin != null) opts.etAlMin = nameNode.etAlMin
  if (nameNode.etAlUseFirst != null) opts.etAlUseFirst = nameNode.etAlUseFirst
  if (nameNode.etAlUseLast != null) opts.etAlUseLast = nameNode.etAlUseLast
  if (nameNode.initialize === false) opts.initialize = false
  if (nameNode.initializeWith != null) opts.initializeWith = nameNode.initializeWith
  if (nameNode.nameAsSortOrder != null) opts.nameAsSortOrder = nameNode.nameAsSortOrder
  if (nameNode.sortSeparator != null) opts.sortSeparator = nameNode.sortSeparator
  if (nameNode.form && nameNode.form !== 'long') opts.form = nameNode.form
  if (nameNode.delimiterPrecedesEtAl != null) opts.delimiterPrecedesEtAl = nameNode.delimiterPrecedesEtAl

  // The <name> element's own formatting and affixes, for each name, and the <et-al> element's
  // formatting, for its term (citeproc-js ignores its affixes)
  const format = pickFormat(nameNode, ['prefix', 'suffix'])
  if (format) opts.format = format
  const etAlFormat = pickFormat(etAlNode)
  if (etAlFormat) opts.etAlFormat = etAlFormat

  // Name-part formatting (text-case, font formatting and affixes on family/given)
  if (nameNode.nameParts && nameNode.nameParts.length > 0) {
    opts.nameParts = nameNode.nameParts.map(np => {
      const part = { name: np.name }
      for (const key of ['textCase', 'fontStyle', 'fontWeight', 'fontVariant', 'textDecoration', 'prefix', 'suffix']) {
        if (np[key]) part[key] = np[key]
      }
      return part
    })
  }

  // The <et-al> element's term ("and others"), read at format time. ⛔ It was read from the <name>,
  // which has none, so the term was always "et-al"
  if (etAlNode?.term && etAlNode.term !== 'et-al') opts._etAlTerm = etAlNode.term

  return opts
}

/**
 * An element's font formatting, and the other keys asked for, that it sets: null when none
 */
function pickFormat(node, more = []) {
  const picked = {}
  for (const key of ['fontStyle', 'fontWeight', 'fontVariant', 'textDecoration', ...more]) {
    if (node?.[key]) picked[key] = node[key]
  }
  return Object.keys(picked).length ? picked : null
}

// ── Date ─────────────────────────────────────────────────────────────────────

function generateDateElement(node, ctx, indent) {
  const v = ctx.freshVar('_d')
  const variable = node.variable
  const read = renderRead(variable, ctx, indent)
  const accessor = read.expr

  // The date's configuration comes from the locale it formats in: `_date` builds it, once per
  // locale, from the locale's date formats and terms and this element (./locale-codegen.js)
  const index = ctx.dates.push(dateSpec(node)) - 1
  noteDateReach(node, ctx)

  // The first year a date renders in a cite or an entry takes the year suffix, when the style renders
  // none (see yearSuffixAfterYear); in a cite the registry collapses to its year suffix, that date
  // renders the suffix alone
  const parts = node.form
    ? (node.datePartsAttr ? node.datePartsAttr.split('-') : ['year', 'month', 'day'])
    : (node.dateParts || []).map((dp) => dp.name)
  const ys = (ctx.yearSuffixAfterYear || ctx.suffixCollapse) && parts.includes('year') ? ', ctx._ys' : ''
  let value = `formatDate(${accessor}, _date(ctx._L, ${index})${ys})`
  if (ctx.sorting) {
    // In a sort key, the date's key, of the parts it renders (CSL)
    const all = ['year', 'month', 'day'].every((p) => parts.includes(p))
    value = `(ctx._sort ? dateSortKey(${accessor}${all ? '' : ', ' + JSON.stringify(parts)}) : ${value})`
  }
  const code = (read.code ? read.code + '\n' : '') + `${indent}const ${v} = _var(ctx, ${accessor} ? ${value} : '')`

  // The date's text case, in the language of the locale it formats in. ⛔ It was dropped
  let expr = node.textCase ? `applyTextCase(${v}, ${JSON.stringify(node.textCase)}, ctx._L.lang)` : v
  expr = applyFormatting(expr, node, ctx)
  expr = applyAffixes(expr, node)
  if (variable) {
    expr = wrapSemantic(expr, variable)
  }

  return { code, expr }
}

/**
 * Record what a <date> can reach in a pack's locale: month and season names, day ordinals (with
 * the month's gender), the locale's date formats.
 */
function noteDateReach(node, ctx) {
  const reach = ctx.reach
  const allowed = node.datePartsAttr ? node.datePartsAttr.split('-') : ['year', 'month', 'day']
  const own = (name) => (node.dateParts || []).find(dp => dp.name === name)
  // A localized date's parts are the locale's; a pack's format can hold any of them
  const may = (name) => (node.form ? allowed.includes(name) : !!own(name))
  if (node.form) reach.dateForms.add(node.form)
  if (may('year')) reach.keys.add('ad').add('bc')
  if (may('month')) reach.months = true
  if (may('day') && (node.form || own('day')?.form === 'ordinal')) {
    reach.dayOrdinals = true
    reach.ordinals = true
  }
}

// ── Formatting helpers ───────────────────────────────────────────────────────

function applyTextCase(expr, textCase) {
  if (!textCase) return expr
  // Use the unified applyTextCase runtime function — handles nocase spans
  return `applyTextCase(${expr}, ${JSON.stringify(textCase)})`
}

function applyFormatting(expr, node, ctx) {
  // CSL rendering order: quotes → font formatting → display
  if (node.quotes) {
    // A quotation: the locale's quotes (de-DE „…“, en-US “…”, fr-FR « … »), outer or inner by
    // depth with a value's own (readQuotes), set where the entry is whole (PUNCTUATION).
    // ⛔ They were English curly quotes in every locale.
    ctx.reach.quotes = true
    expr = `(${expr} ? '\\uE00E' + ${expr} + '\\uE00F' : '')`
  }
  // Formatting tokens — PUA characters converted to HTML tags by toHtml()
  if (node.fontStyle === 'italic') {
    expr = `(${expr} ? '\\uE000' + ${expr} + '\\uE001' : '')`
  }
  if (node.fontWeight === 'bold') {
    expr = `(${expr} ? '\\uE002' + ${expr} + '\\uE003' : '')`
  }
  if (node.fontVariant === 'small-caps') {
    expr = `(${expr} ? '\\uE004' + ${expr} + '\\uE005' : '')`
  }
  if (node.textDecoration === 'underline') {
    expr = `(${expr} ? '\\uE006' + ${expr} + '\\uE007' : '')`
  }
  // ⛔ Read on a <layout> alone: AIP's superscript bibliography number printed on the line
  if (node.verticalAlign === 'sup') {
    expr = `(${expr} ? '\\uE008' + ${expr} + '\\uE009' : '')`
  } else if (node.verticalAlign === 'sub') {
    expr = `(${expr} ? '\\uE00A' + ${expr} + '\\uE00B' : '')`
  }
  return expr
}

function applyAffixes(expr, node) {
  const prefix = node.prefix
  const suffix = node.suffix
  if (!prefix && !suffix) return expr

  const parts = []
  if (prefix) parts.push(JSON.stringify(prefix))
  parts.push(expr)
  if (suffix) parts.push(JSON.stringify(suffix))

  if (parts.length === 1) return parts[0]
  return `(${expr} ? ${parts.join(' + ')} : '')`
}

/**
 * Wrap an expression in semantic span tokens for HTML CSS class output.
 * Uses PUA tokens: \uE020 className \uE021 content \uE022
 * toHtml() converts these to <span class="csl-className">content</span>
 * stripFormatting() removes them for plain text.
 */
function wrapSemantic(expr, className) {
  return `(${expr} ? '\\uE020${className}\\uE021' + ${expr} + '\\uE022' : '')`
}

// ── Utility ──────────────────────────────────────────────────────────────────

/**
 * Generate a JS property accessor for a CSL variable name.
 * Handles hyphenated names like "container-title" → item['container-title']
 */
function variableAccessor(variable) {
  const read = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(variable) ? `item.${variable}` : `item[${JSON.stringify(variable)}]`
  return ALIASES[variable] ? `(${read} || item.${ALIASES[variable]})` : read
}

/**
 * The names Zotero's older CSL-JSON gives the two short forms, which citeproc-js reads as them when
 * the item has no field by the CSL name: shortTitle for title-short, journalAbbreviation for
 * container-title-short. Every read of the variable reads its alias too (variableAccessor).
 */
const ALIASES = { 'title-short': 'shortTitle', 'container-title-short': 'journalAbbreviation' }

/**
 * Map variable name to its corresponding term name for labels.
 */
function variableToTermName(variable) {
  // Most variables map directly to term names
  // Exceptions:
  const map = {
    'page': 'page',
    'volume': 'volume',
    'issue': 'issue',
    'chapter-number': 'chapter',
    'edition': 'edition',
    'number-of-pages': 'number-of-pages',
    'number-of-volumes': 'number-of-volumes',
  }
  return map[variable] || variable
}

