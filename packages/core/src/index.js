/**
 * @citestyle/core
 *
 * Shared runtime helpers imported by all compiled CSL styles.
 * Keeps individual style modules small (~3-5KB) by centralizing
 * complex formatting logic here (~6-8KB shared).
 */

export { formatNames, subsequentAuthor } from './names.js'
export { formatDate, readDate } from './dates.js'
export { titleCase, sentenceCase, capitalize, applyTextCase, stripNocaseSpans } from './text.js'
export { readMarkup, readQuotes } from './markup.js'
export { joinCites } from './cites.js'
export { citationLabel } from './label.js'
export { ordinal, longOrdinal, roman } from './numbers.js'
export { pageRange } from './pages.js'
export { escapeHtml, stripFormatting, toHtml } from './html.js'
export { validateItem } from './validate.js'
export { compareByKeys, dateSortKey } from './sort.js'
export { localize, mergeLayers, getTerm, labelTerm, formatOrdinal, dayOrdinal, dateConfig, LOCALE_FORMAT } from './locale.js'
