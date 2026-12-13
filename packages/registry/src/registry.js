import { readDate } from '@citestyle/core'

/**
 * Citation registry — tracks cross-citation state for a compiled style.
 *
 * Features:
 * - Citation-number assignment (for numeric styles like IEEE, Vancouver)
 * - Bibliography sorting (using compiled sort comparator)
 * - Subsequent-author-substitute (em-dash for repeated authors in bibliography)
 * - Year-suffix disambiguation (a, b, c for same author+year)
 * - Name disambiguation (add-givenname, add-names)
 * - Cite collapsing (numeric ranges, author-date year grouping)
 * - Item lookup by ID
 *
 * @param {import('@citestyle/types').CompiledStyle} style - A compiled CSL style module
 * @param {object} [options]
 * @param {string} [options.subsequentAuthorSubstitute] - Override style's substitute string
 * @param {import('@citestyle/types').LocalePack} [options.locale] - A locale pack (from
 *   `@citestyle/locales`) every citation and bibliography entry is formatted in, unless a call's
 *   own `ctx.locale` names another. Without one, the style's default locale.
 * @returns {import('@citestyle/types').Registry}
 */
export function createRegistry(style, options = {}) {
  if (!style || (!style.bibliography && !style.citation)) {
    throw new Error('createRegistry requires a compiled CSL style with bibliography() or citation()')
  }

  /**
   * A call's format context, in the registry's locale unless it names its own.
   * Disambiguation renders in the registry's locale.
   */
  function withLocale(ctx = {}) {
    if (options.locale == null || ctx.locale !== undefined) return ctx
    return { ...ctx, locale: options.locale }
  }

  /** @type {Map<string, import('@citestyle/types').CslItem>} */
  const itemsById = new Map()

  /** @type {string[]} - Item IDs in insertion order */
  const itemOrder = []

  /** @type {Map<string, object>} - Per-item disambiguation state */
  const disambigState = new Map()

  /** Whether disambiguation has been computed */
  let disambigDirty = true

  /**
   * Add items to the registry.
   * Items are stored by ID and numbered: each item's citation-number is its place in the
   * bibliography (see numberItems). Adding an item with an ID already added updates it.
   *
   * @param {import('@citestyle/types').CslItem[]} items
   */
  function addItems(items) {
    for (const item of items) {
      const id = String(item.id)
      if (!itemsById.has(id)) itemOrder.push(id)
      itemsById.set(id, item)
    }
    numberItems(style, itemOrder.map((id) => itemsById.get(id)), withLocale({}))
    disambigDirty = true
  }

  /**
   * Get an item by ID.
   *
   * @param {string} id
   * @returns {import('@citestyle/types').CslItem | undefined}
   */
  function getItem(id) {
    return itemsById.get(String(id))
  }

  /**
   * Ensure disambiguation and year-suffixes are computed.
   */
  function ensureDisambiguated() {
    if (!disambigDirty) return
    disambigDirty = false
    disambigState.clear()
    runDisambiguation()
    assignYearSuffixes()
    applyConditionDisambig()
  }

  /**
   * Format a citation cluster.
   * Resolves item IDs to items and delegates to the compiled style's citation().
   *
   * **Author suppression** (CSL `suppress-author` mode) is implemented as a
   * post-render strip: render normally, then remove the
   * `<span class="csl-author">…</span>` wrappers and any orphaned
   * surrounding punctuation (leading "Smith, " or trailing space). The
   * compiler doesn't emit a per-mode citation branch yet — the standard
   * CSL way — so this layer fills the gap. Two ways to trigger it:
   *
   *   - `ctx.mode === 'suppress-author'` (whole cluster, CSL-canonical)
   *   - `cite.suppressAuthor === true` on every cite in a single-cite cluster
   *
   * Mixed-suppression clusters (some cites suppressed, others not) aren't
   * supported here — the cluster renderer would need per-cite re-rendering,
   * which is more rework than the current consumer demands.
   *
   * @param {Array<{id: string, item?: object, locator?: string, label?: string, prefix?: string, suffix?: string, suppressAuthor?: boolean}>} cites
   * @param {object} [ctx] - Format context. `mode: 'suppress-author'` strips the author from the rendered cluster.
   * @returns {import('@citestyle/types').FormattedCitation}
   */
  function cite(cites, ctx = {}) {
    if (!style.citation) {
      return { text: '', html: '' }
    }

    // An item a cite gives that the registry does not have is added, before the cites are told apart
    const added = cites.map((c) => c.item).filter((item) => item && !itemsById.has(String(item.id)))
    if (added.length) addItems(added)

    ensureDisambiguated()
    ctx = withLocale(ctx)

    const resolvedCites = cites.map(c => {
      const item = c.item || itemsById.get(String(c.id))
      if (!item) {
        return { item: { id: c.id, type: 'article', title: '[missing]' } }
      }

      const citeObj = { item }
      if (c.locator != null) citeObj.locator = c.locator
      if (c.label != null) citeObj.label = c.label
      if (c.prefix != null) citeObj.prefix = c.prefix
      if (c.suffix != null) citeObj.suffix = c.suffix
      if (c.suppressAuthor) citeObj.suppressAuthor = true

      // Attach per-item disambiguation overrides
      const disambig = disambigState.get(String(item.id))
      if (disambig) citeObj._disambig = disambig

      return citeObj
    })

    // The citation's <sort> orders its cites before they collapse: style.citation() sorts them too,
    // and the collapsing below groups the ones that end up next to each other
    if (style.citationSort && resolvedCites.length > 1) {
      resolvedCites.sort((a, b) => style.citationSort(a.item, b.item, ctx))
    }

    // Decide whether to suppress the author across the whole cluster.
    const allCitesSuppress = resolvedCites.length > 0 &&
      resolvedCites.every(c => c.suppressAuthor)
    const suppressAuthor = ctx.mode === 'suppress-author' || allCitesSuppress

    // Apply cite collapsing
    const collapse = style.meta?.collapse
    let result
    if (collapse === 'citation-number' && resolvedCites.length > 1) {
      result = collapseNumericCitation(resolvedCites, ctx)
    } else if ((CITE_GROUPING.has(collapse) || style.meta?.citeGroupDelimiter != null) && resolvedCites.length > 1) {
      result = groupCitation(resolvedCites, ctx, CITE_GROUPING.has(collapse) ? collapse : null)
    } else {
      result = style.citation(resolvedCites, ctx)
    }

    if (suppressAuthor) {
      result = stripAuthor(result)
    }
    return result
  }

  // ── Numeric cite collapsing ──────────────────────────────────────────────

  /**
   * Collapse a numeric citation's cites (collapse="citation-number"), as citeproc-js does: three
   * numbers or more in a row are a range, its first cite and its last apart by an en dash, each in
   * its own affixes ("[1–3, 5]", "[1]–[3], [5]"), the layout's delimiter between the others.
   *
   * A cite in a range renders its number alone, as a bare item of its type does: one that renders
   * more, such as its locator, is in none, nor is one with a suffix of its own; one with a prefix of
   * its own may start one ("[1], see [2]–[5]"). The cites are in the citation's order, its sort's.
   * The style renders them (citation(), a cite's _delim).
   * ⛔ A cite with a locator or affixes kept the citation from collapsing at all: "[1], [2], [3],
   * [4, p. 7], [5]"; the affixes around a single cite's number were taken for the layout's,
   * "[1–3, 5]" for "[1]–[3], [5]"; and a range was not rendered by the style, its delimiter ", "
   * where the layout has none.
   */
  function collapseNumericCitation(resolvedCites, ctx) {
    const one = (cite) => style.citation([cite], ctx).text
    const numbers = resolvedCites.map((cite) => {
      const n = cite.item['citation-number']
      if (n == null || cite.suffix) return null
      const { prefix, ...rest } = cite
      const bare = { item: { id: cite.item.id, type: cite.item.type, 'citation-number': n } }
      return one(rest) === one(bare) ? Number(n) : null
    })

    const plan = []
    for (let i = 0; i < resolvedCites.length; i++) {
      let j = i
      while (numbers[i] != null && j + 1 < resolvedCites.length && numbers[j + 1] === numbers[j] + 1 && !resolvedCites[j + 1].prefix) j++
      plan.push(resolvedCites[i])
      if (j - i >= 2) {
        plan.push({ ...resolvedCites[j], _delim: '\u2013' })
        i = j
      }
    }
    return style.citation(plan, ctx)
  }

  // ── Author-date cite collapsing ──────────────────────────────────────────

  /**
   * Group an author-date citation's cites, and collapse them (CSL cite grouping and collapsing).
   *
   * Cites whose names render alike are a group; a cite that renders none is in none, but in a
   * citation that renders no names at all, whose cites are one group. In a citation that sorts its
   * cites, a cite moves next to the first of its group, after the others it sorts with; citeproc-js
   * groups only a sorted citation's cites. Then, with collapse:
   *
   *   "year"                a cite after the first of its group has no names:
   *                         (Smith 2020, 2021, p. 5; Jones 2019)
   *   "year-suffix"         one of the year of the cite before it, its year suffix alone:
   *                         (Smith 2020a, b; Jones 2019)
   *   "year-suffix-ranged"  three suffixes or more in a row, a range: (Smith 2020a–c, e)
   *
   * A cite-group-delimiter with no collapse groups the cites, each with its names. A cite keeps all
   * it renders after its names and year: its locator, its suffix. The style renders the cluster
   * (citation(), a cite's _nn and _delim, see the compiler), its HTML as any citation's.
   *
   * The delimiters are citeproc-js's, as the CSL test suite has them. Before a cite collapsed to its
   * suffix, with no locator: the cite-group-delimiter, else the year-suffix-delimiter, else the
   * layout's. With an after-collapse-delimiter: it follows a cite with a locator, a collapsed group,
   * and a cite that is not collapsed before another (but with collapse="year-suffix"); the layout's
   * delimiter is the others'. Otherwise, in a group: the cite-group-delimiter, else ", " before a
   * collapsed cite of an in-text style; and the layout's delimiter between groups.
   */
  function groupCitation(resolvedCites, ctx, collapseMode) {
    const meta = style.meta || {}
    const layoutDelim = meta.citationLayoutDelimiter ?? ''
    const groupDelim = meta.citeGroupDelimiter
    const afterCollapse = meta.afterCollapseDelimiter
    const suffixDelim = groupDelim ?? meta.yearSuffixDelimiter ?? layoutDelim
    const bySuffix = collapseMode === 'year-suffix' || collapseMode === 'year-suffix-ranged'

    // Each cite's names, as it renders them: the style records them in its _nn, '' in a citation
    // that renders no names
    let cites = resolvedCites.map((cite) => {
      const nn = {}
      style.citation([{ ...cite, _nn: nn }], { ...ctx, _ordered: true })
      return {
        cite,
        names: nn.names,
        year: String(readDate(cite.item.issued)?.['date-parts']?.[0]?.[0] ?? ''),
        suffix: cite.item['year-suffix'] || '',
        locator: cite.locator != null && cite.locator !== '',
      }
    })

    if (style.citationSort) {
      const groups = new Map()
      for (const c of cites) {
        const group = c.names != null && groups.get(c.names)
        if (group) group.push(c)
        else groups.set(c.names ?? Symbol('none'), [c])
      }
      cites = [...groups.values()].flat()
    }

    cites.forEach((c, i) => {
      const p = cites[i - 1]
      c.same = !!p && c.names != null && c.names === p.names
      c.collapsed = c.same && !!collapseMode
      c.only = c.collapsed && bySuffix && !!c.suffix && !!p.suffix && c.year !== '' && c.year === p.year
      if (!p) return
      if (c.only && !c.locator) c.delim = suffixDelim
      else if (afterCollapse != null && collapseMode) {
        const after = p.locator || (p.collapsed && !c.collapsed) ||
          (!p.collapsed && !c.collapsed && collapseMode !== 'year-suffix')
        c.delim = after ? afterCollapse : layoutDelim
      } else if (c.same && groupDelim != null) c.delim = groupDelim
      else if (c.collapsed && meta.class !== 'note') c.delim = ', '
      else c.delim = layoutDelim
    })

    if (collapseMode === 'year-suffix-ranged') {
      for (let i = 0; i < cites.length; i++) {
        let j = i
        while (j + 1 < cites.length && cites[j + 1].only && !cites[j].locator && !cites[j + 1].locator &&
          suffixRank(cites[j + 1].suffix) === suffixRank(cites[j].suffix) + 1) j++
        if (j - i >= 2) {
          for (let k = i + 1; k < j; k++) cites[k].dropped = true
          cites[j].delim = '\u2013'
        }
        i = j
      }
      cites = cites.filter((c) => !c.dropped)
    }

    return style.citation(cites.map((c) => ({
      ...c.cite,
      _nn: { off: c.collapsed, only: c.only },
      _delim: c.delim,
    })), { ...ctx, _ordered: true })
  }

  // ── Name disambiguation ─────────────────────────────────────────────────

  /**
   * Name disambiguation, as CSL 1.0.2 has it: given names first, then names.
   *
   * With the rule all-names or primary-name (or either "-with-initials"), a name that renders like
   * another person's, wherever each is cited, is expanded as far as it takes to tell it from each
   * of theirs that an expansion tells apart: the initials, then the full given name (initials alone
   * with "-with-initials"), as citeproc-js expands it. With primary-name these are the first names
   * of the cites, as APA and Chicago cite John and Alice Smith, "(J. Smith, 2020)" and "(A. Smith,
   * 2019)"; with APA, John and Jane Smith stay "Smith", and John and Jane Smith beside John Andrew
   * Smith are "J. Smith" and "J. A. Smith". A person is a full name, read without its periods and
   * spaces, as citeproc-js reads one: "J. J. Doe" and "J.J. Doe" are one person, and stay "Doe".
   *
   * Then each set of cites that render alike is told apart by steps, each kept where it splits the
   * set, its parts told apart in turn: with by-cite, a shown name's given name, a name and a level
   * at a time; then the names et al. leaves out, added one at a time, each expanded where that splits
   * the set (but with primary-name). A step that splits none is not kept: a name that is the same
   * person's in each cite stays as it is, "(Lee, Kim, et al., 2021)" and "(Lee, Cho, et al.,
   * 2021)". What is still alike takes year suffixes.
   *
   * ⛔ The names were expanded only in cites that rendered alike, John and Alice Smith's "(Smith,
   * 2020)" and "(Smith, 2019)", and were expanded and added with no regard for what told the cites
   * apart: "(A. Lee, Kim, et al., 2021)", "(T. S. Baines, H. W. Lightfoot, O. Benedettini, et al.,
   * 2009)", and three names where two told the cites apart
   */
  function runDisambiguation() {
    const addGivenname = style.meta?.disambiguateAddGivenname
    const addNames = style.meta?.disambiguateAddNames
    if ((!addGivenname && !addNames) || !style.citation) return
    const rule = addGivenname ? style.meta?.givennameDisambiguationRule || 'by-cite' : null
    const primary = !!rule?.startsWith('primary-name')
    const levels = rule?.endsWith('-with-initials') ? [1] : [1, 2]
    const initialsOnly = levels.length === 1 || undefined
    const ids = itemOrder.filter((id) => itemsById.has(id))
    // The names an item's cite renders first, each as it renders at the levels of expansion and in
    // full (core's formatNames records them), how many it shows before et al. and how many it has
    const probe = (id) => {
      const record = []
      renderCiteSingle(id, { ...disambigState.get(id), initialsOnly, record })
      return record[0]
    }
    const expand = (id, i, level) => {
      const state = disambigState.get(id) || {}
      const givens = [...(state.givens || [])]
      givens[i] = Math.max(givens[i] || 0, level)
      disambigState.set(id, { ...state, givens, initialsOnly })
    }

    // The names of the document's cites that render like another person's
    if (rule && rule !== 'by-cite') {
      const shown = new Map()
      const person = (renders) => renders[2].replace(/[.\s]+/g, '')
      for (const id of ids) {
        probe(id)?.names.forEach((renders, i) => {
          if (primary && i) return
          if (!shown.has(renders[0])) shown.set(renders[0], [])
          shown.get(renders[0]).push([id, i, renders])
        })
      }
      for (const alike of shown.values()) {
        for (const [id, i, renders] of alike) {
          let level = 0
          for (const other of alike) {
            if (person(other[2]) !== person(renders)) level = Math.max(level, levels.find((l) => other[2][l] !== renders[l]) || 0)
          }
          if (level) expand(id, i, level)
        }
      }
    }

    // A step, for each cite of a set: kept where the set renders apart, and its parts told apart
    const split = (set, step) => {
      const before = set.map((id) => disambigState.get(id))
      set.forEach(step)
      const parts = groupByValue(new Map(set.map((id) => [id, renderCiteSingle(id)])))
      if (parts.length > 1) {
        parts.forEach(tellApart)
        return true
      }
      set.forEach((id, k) => (before[k] ? disambigState.set(id, before[k]) : disambigState.delete(id)))
      return false
    }
    const tellApart = (set) => {
      if (set.length < 2) return
      const records = set.map(probe)
      const shown = Math.max(0, ...records.map((r) => r?.shown || 0))
      if (rule === 'by-cite') {
        for (let i = 0; i < shown; i++) {
          for (const level of levels) if (split(set, (id) => expand(id, i, level))) return
        }
      }
      if (!addNames) return
      const total = Math.max(0, ...records.map((r) => r?.total || 0))
      const addName = (n) => (id) => disambigState.set(id, { ...disambigState.get(id), etAlUseFirst: n })
      for (let n = shown + 1; n <= total; n++) {
        if (split(set, addName(n))) return
        if (rule && !primary) {
          for (const level of levels) if (split(set, (id) => { addName(n)(id); expand(id, n - 1, level) })) return
        }
      }
    }
    for (const set of groupByValue(new Map(ids.map((id) => [id, renderCiteSingle(id)])))) tellApart(set)
  }

  /**
   * Render a single item's citation, applying any current disambiguation state, to tell it from
   * others. Its accessed date tells it from none, as citeproc-js reads cites: two works of John
   * Doe's with no date cite as "Doe n.d.-a" and "Doe n.d.-b", whenever each was accessed.
   * ⛔ Their accessed dates told them apart, and they had no suffix
   */
  function renderCiteSingle(id, disambig = disambigState.get(id)) {
    const item = { ...itemsById.get(id), accessed: undefined }
    const cite = disambig ? { item, _disambig: disambig } : { item }
    return style.citation([cite], withLocale()).text
  }

  /**
   * Group a Map<id, value> by identical values.
   * Returns arrays of ids that share the same value.
   */
  function groupByValue(map) {
    const groups = new Map()
    for (const [id, text] of map) {
      if (!groups.has(text)) groups.set(text, [])
      groups.get(text).push(id)
    }
    return [...groups.values()]
  }

  // ── Year-suffix disambiguation ──────────────────────────────────────────

  /**
   * Assign year-suffix letters (a, b, c, ...) to items whose cites render alike, once their names
   * are disambiguated (CSL): two works by Jane Smith in 2020, but also two of no author with one
   * title and year, "(“Report,” 2020a)", or John and Jane Smith's in APA, which cites both
   * "Smith". Sets `item['year-suffix']` on affected items. Only active when the style has
   * `disambiguate-add-year-suffix="true"`.
   * ⛔ It gave them to works of the same author names and year: none to cites alike by other
   * authors, or none, and suffixes to cites the style told apart (by their title, say).
   *
   * The letters follow the bibliography's order (CSL): its sort keys, rendered without the
   * suffixes, decide which work is "a". After "z" come "aa", "ab", ... (CSL).
   * ⛔ They followed the order the items were added in: Jane Smith's "Second thoughts" (2020),
   * added first, was 2020a, and APA's bibliography listed "Smith, J. (2020b). After the fact."
   * before it.
   */
  function assignYearSuffixes() {
    const useYearSuffix = style.meta?.disambiguateAddYearSuffix === true
    if (!useYearSuffix) return

    let items = itemOrder.map(id => itemsById.get(id)).filter(Boolean)
    for (const item of items) delete item['year-suffix']
    if (style.bibliographySort) {
      const ctx = withLocale({})
      items = [...items].sort((a, b) => style.bibliographySort(a, b, ctx))
    }

    // The items whose cites render alike, in the bibliography's order
    const groups = new Map()
    for (const item of items) {
      const key = style.citation ? renderCiteSingle(String(item.id)) : authorYearKey(item)
      if (!key) continue
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(item)
    }

    // Assign suffixes to groups with >1 item
    for (const [, group] of groups) {
      if (group.length <= 1) continue
      group.forEach((item, i) => { item['year-suffix'] = yearSuffix(i) })
    }
  }

  // ── The disambiguate condition ──────────────────────────────────────────

  /**
   * A style's disambiguate="true" is true for every cite that renders like another once the names,
   * the given names and the year suffixes are added, as citeproc-js tries it (CSL 1.0.2 lists it
   * before year suffixes, where its cs:if has it last), and for its entry in the bibliography, as
   * citeproc-js renders them: MLA's "(Smith, Book One 23)" and "(Smith, Book Two 45)" for two works
   * of Jane Smith's, and the three of a group, two of them with one title.
   * ⛔ It was false: "(Smith 23)" and "(Smith 45)"
   */
  function applyConditionDisambig() {
    if (!style.meta?.disambiguateCondition || !style.citation) return
    const set = (id, n) => disambigState.set(id, { ...disambigState.get(id), disambiguate: n })
    const rendered = new Map(itemOrder.filter((id) => itemsById.has(id)).map((id) => [id, renderCiteSingle(id)]))
    let groups = groupByValue(rendered).filter((ids) => ids.length > 1)
    // Each cite as it renders with every test true
    const full = new Map(groups.flat().map((id) => { set(id, true); return [id, renderCiteSingle(id)] }))
    // A test at a time, as citeproc-js tries it: the cites alike with the first n tests true try
    // n + 1, and a cite keeps the n that renders it unlike the others. ⛔ Every test was true: John
    // Smith's "Book One" and "Book Two", which their titles tell apart, printed their editions as
    // his two "Complete Works" do. Cites still alike with every test true keep them all.
    for (let n = 1; groups.length && n <= 100; n++) {
      const next = []
      for (const group of groups) {
        const now = new Map(group.map((id) => { set(id, n); return [id, renderCiteSingle(id)] }))
        for (const ids of groupByValue(now)) {
          if (ids.length < 2) continue
          if (ids.every((id) => now.get(id) === full.get(id))) for (const id of ids) set(id, true)
          else next.push(ids)
        }
      }
      groups = next
    }
    for (const id of groups.flat()) set(id, true)
  }

  /** An entry's context: the disambiguate condition its cites have, the tests they make true */
  function entryCtx(item, ctx) {
    const n = disambigState.get(String(item.id))?.disambiguate
    return n ? { ...ctx, _disambig: { disambiguate: n } } : ctx
  }

  // ── Bibliography ────────────────────────────────────────────────────────

  /**
   * Get the formatted bibliography.
   * Sorts items using the style's sort comparator, applies subsequent-author-substitute,
   * and returns FormattedEntry[] in bibliography order.
   *
   * @param {object} [ctx] - Format context
   * @returns {import('@citestyle/types').FormattedEntry[]}
   */
  function getBibliography(ctx = {}) {
    if (!style.bibliography) return []

    ensureDisambiguated()
    ctx = withLocale(ctx)

    // Collect all items
    let items = itemOrder.map(id => itemsById.get(id)).filter(Boolean)

    // Sort if the style provides a comparator (its sort keys render in the same locale)
    if (style.bibliographySort) {
      items = [...items].sort((a, b) => style.bibliographySort(a, b, ctx))
    }

    // Format each item. With a subsequent-author-substitute (CSL), in order: the first names each
    // entry renders are set against the entry before's, by the style (core's subsequentAuthor).
    // ⛔ The registry cut the substitute into the text and the HTML by the item's raw names, apart:
    // AMS's "——. A., 2013:" for "——, 2013:", the HTML right; no rule but complete-all, no label kept
    // An item the style renders nothing for has no entry, as in citeproc-js: Chicago's interview with
    // no archive or link, which CMOS cites in the text only. ⛔ It had an empty one, a blank line
    const sub = options.subsequentAuthorSubstitute ?? style.meta?.subsequentAuthorSubstitute ?? null
    if (sub == null) return items.map(item => style.bibliography(item, entryCtx(item, ctx))).filter(entry => entry.text !== '')
    const rule = style.meta?.subsequentAuthorSubstituteRule
    let prev = null
    return items.flatMap((item) => {
      const sas = { sub, rule, prev }
      const entry = style.bibliography(item, { ...entryCtx(item, ctx), _sas: sas })
      if (entry.text === '') return []
      prev = sas.done ? { names: sas.names, etAl: sas.etAl } : null
      return [entry]
    })
  }

  return {
    addItems,
    getItem,
    cite,
    getBibliography,
    /** Number of items in the registry */
    get size() { return itemsById.size },
  }
}

// ── Helper functions ──────────────────────────────────────────────────────

/**
 * Number items as CSL does: an item's citation-number is its place in the bibliography ("index
 * (starting at 1) of the cited reference in the bibliography", CSL 1.0.2), as citeproc-js numbers
 * it. The bibliography's sort orders the items, its citation-number key by the order they came in;
 * one sorted by citation-number descending lists the last first, each with the number it came in
 * with (citeproc-js's citation_number_map). A style whose bibliography is not sorted numbers them
 * in the order they came in.
 * ⛔ They were numbered in the order they came in, whatever the sort: ACM SIG Proceedings, whose
 * bibliography is by author, listed "[3] Brown", "[2] Jones", "[1] Smith"
 *
 * Sets each item's citation-number; returns the items in the bibliography's order.
 *
 * @param {import('@citestyle/types').CompiledStyle} style
 * @param {import('@citestyle/types').CslItem[]} items - in the order they came in
 * @param {object} ctx - the sort's format context (its locale)
 * @returns {import('@citestyle/types').CslItem[]}
 */
export function numberItems(style, items, ctx) {
  items.forEach((item, i) => { item['citation-number'] = i + 1 })
  if (!style.bibliographySort || items.length < 2) return [...items]
  const sorted = [...items].sort((a, b) => style.bibliographySort(a, b, ctx))
  // Two items alike but for their numbers: the sort's citation-number key, if it has one, decides
  const descending = style.bibliographySort({ type: 'book', 'citation-number': 1 }, { type: 'book', 'citation-number': 2 }, ctx) > 0
  sorted.forEach((item, i) => { item['citation-number'] = descending ? sorted.length - i : i + 1 })
  return sorted
}

/**
 * Strip the author from a formatted citation result.
 *
 * Citation styles that opt into `<span class="csl-author">` wrappers
 * (every shipped style does today) can have their author portion
 * removed by string-substitution: drop the wrapper and clean up
 * orphaned surrounding punctuation. The result is the
 * "(2024, p. 42)" / "(2024)" form authors reach for when the author's
 * name already appears in the running prose.
 *
 * Cleanup rules:
 *   - "Author, " (author span followed by comma + space) -> ""
 *   - "Author " (author span followed by space) -> ""
 *   - bare "Author" with no trailing punctuation -> ""
 *
 * The text form is rebuilt from the stripped HTML rather than parallel-
 * stripped — keeps the two views in sync without duplicating the
 * regex set.
 */
function stripAuthor(result) {
  if (!result || typeof result.html !== 'string') return result

  let html = result.html
  // Remove every csl-author span plus a trailing ", " or " " if present.
  // Multi-cite clusters can have more than one — flag g.
  html = html.replace(
    /<span class="csl-author"[^>]*>[\s\S]*?<\/span>(,\s*|\s+)?/g,
    '',
  )

  // Tidy any leftover doubled spaces or stray opening punctuation.
  html = html
    .replace(/\(\s+/g, '(')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/\(,\s*/g, '(')

  const text = htmlToPlainText(html)
  return { text, html }
}

/** Strip HTML tags and decode the entity subset citestyle emits. */
function htmlToPlainText(html) {
  if (!html) return ''
  return String(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

// The collapse values that group an author-date citation's cites (CSL)
const CITE_GROUPING = new Set(['year', 'year-suffix', 'year-suffix-ranged'])

/** A year suffix's rank: "a" is 1, "z" 26, "aa" 27 */
function suffixRank(s) {
  let n = 0
  for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 96
  return n
}

/**
 * The year suffix of the i-th work (from 0): "a" to "z", then "aa", "ab", ..., "az", "ba" (CSL)
 */
function yearSuffix(i) {
  let s = ''
  for (i += 1; i > 0; i = Math.floor(i / 26)) {
    i -= 1
    s = String.fromCharCode(97 + (i % 26)) + s
  }
  return s
}

/**
 * Generate a key combining author names and year for year-suffix detection.
 */
function authorYearKey(item) {
  const names = item.author || item.editor || []
  if (!names.length) return ''
  const nameStr = names.map(n => {
    if (n.literal) return n.literal
    return (n.family || '') + '|' + (n.given || '')
  }).join(';')
  const year = readDate(item.issued)?.['date-parts']?.[0]?.[0]
  if (year == null) return ''
  return nameStr + '/' + year
}
