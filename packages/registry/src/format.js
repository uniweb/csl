/**
 * Simple formatting API — format items without a full registry.
 *
 * Use these for one-off formatting where you don't need cross-reference
 * features (year-suffix, citation numbering, disambiguation, collapsing).
 * For documents with multiple citations, use createRegistry() instead.
 *
 * Each takes the style's format context, so `{ locale }` — a locale pack from
 * `@citestyle/locales` — formats in that pack's language.
 */

/**
 * Format a single bibliography entry.
 *
 * @param {import('@citestyle/types').CompiledStyle} style - A compiled CSL style module
 * @param {import('@citestyle/types').CslItem} item - CSL-JSON item
 * @param {import('@citestyle/types').FormatContext} [ctx] - Optional format context (`{ locale }`)
 * @returns {import('@citestyle/types').FormattedEntry}
 */
export function format(style, item, ctx = {}) {
  if (!style?.bibliography) {
    throw new Error('format() requires a compiled style with a bibliography() function')
  }
  return style.bibliography(item, ctx)
}

/**
 * Format multiple bibliography entries with basic sorting.
 *
 * Items are sorted using the style's sort comparator (if any) and assigned
 * citation numbers in order. Does NOT perform year-suffix disambiguation,
 * name disambiguation, or subsequent-author-substitute — use createRegistry()
 * for those features.
 *
 * @param {import('@citestyle/types').CompiledStyle} style - A compiled CSL style module
 * @param {import('@citestyle/types').CslItem[]} items - CSL-JSON items
 * @param {import('@citestyle/types').FormatContext} [ctx] - Optional format context
 * @returns {import('@citestyle/types').FormattedEntry[]}
 */
export function formatAll(style, items, ctx = {}) {
  if (!style?.bibliography) {
    throw new Error('formatAll() requires a compiled style with a bibliography() function')
  }
  let sorted = [...items]
  if (style.bibliographySort) {
    // The sort keys render in the same locale as the entries
    sorted.sort((a, b) => style.bibliographySort(a, b, ctx))
  }
  // Assign citation numbers (shallow-clone to avoid mutating user's items)
  sorted = sorted.map((item, i) => ({ ...item, 'citation-number': i + 1 }))
  // An item the style renders nothing for has no entry, as in a registry's bibliography
  return sorted.map(item => style.bibliography(item, ctx)).filter(entry => entry.text !== '')
}

/**
 * Format a single inline citation.
 *
 * @param {import('@citestyle/types').CompiledStyle} style - A compiled CSL style module
 * @param {import('@citestyle/types').CiteRef[]} cites - Citation references with items
 * @param {import('@citestyle/types').FormatContext} [ctx] - Optional format context
 * @returns {import('@citestyle/types').FormattedCitation}
 */
export function formatCitation(style, cites, ctx = {}) {
  if (!style?.citation) {
    throw new Error('formatCitation() requires a compiled style with a citation() function')
  }
  // Assign citation numbers if not already set (shallow-clone to avoid mutating user's items)
  const safeCites = cites.map((cite, i) => {
    if (cite.item && cite.item['citation-number'] == null) {
      return { ...cite, item: { ...cite.item, 'citation-number': i + 1 } }
    }
    return cite
  })
  return style.citation(safeCites, ctx)
}
