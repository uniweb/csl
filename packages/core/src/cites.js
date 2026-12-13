import { readMarkup, readQuotes } from './markup.js'
import { stripNocaseSpans } from './text.js'
import { LETTERS } from './names.js'

/**
 * A citation's cites, each in its own affixes, apart by the delimiter before each, as a compiled
 * style joins them.
 *
 * A cite's `prefix` and `suffix` (CSL-JSON's citation-item affixes) go around what it renders, read
 * as a value's markup and quotes are ("<i>See</i> ", "'quote', "). As citeproc-js sets them, a
 * prefix that ends in a word, a number or punctuation is followed by a space ("See" is "See "), and a
 * suffix that starts with a word or a bracket follows one ("for details" is " for details").
 *
 * The delimiter before a cite is the cite's own (`_delim`, a registry's plan for the cites of a
 * citation that groups them), else the layout's. As citeproc-js joins them, after a suffix that ends
 * in a period, a comma or a semicolon it is only its space, and before a prefix that starts with one
 * (the cite before having no suffix) it is none: "Book A, cited in Book B" for the prefix ", cited
 * in ". A cite that renders nothing is left out, affixes, delimiter and all.
 *
 * @param {string[]} rendered - each cite, as the style renders it
 * @param {Array<{ prefix?: string, suffix?: string, _delim?: string }>} cites
 * @param {string} delimiter - the citation layout's
 * @returns {string}
 */
export function joinCites(rendered, cites, delimiter) {
  let out = ''
  let before
  rendered.forEach((text, i) => {
    if (!text) return
    const { prefix, suffix, _delim } = cites[i]
    if (before) {
      let d = _delim ?? delimiter
      if (before.suffix ? /[.,;]$/.test(before.suffix) : /^[.,;]/.test(prefix || '')) {
        d = before.suffix && d.includes(' ') ? d.slice(d.indexOf(' ')) : ''
      }
      out += d
    }
    out += affix(prefix && spacedPrefix(prefix)) + text + affix(suffix && spacedSuffix(suffix))
    before = cites[i]
  })
  return out
}

function affix(value) {
  return value ? stripNocaseSpans(readQuotes(readMarkup(value))) : ''
}

// A prefix that ends in a word, a number, or punctuation ("See", "See:", "e.g.,"), past its tags and
// any closing quotes, is followed by a space
const ENDS_WORD = new RegExp(`[0-9${LETTERS}.,;:!?&)\\]]$`)

function spacedPrefix(prefix) {
  const end = prefix.replace(/<[^>]+>/g, '').replace(/["'\u201d\u2019\u00bb]+$/, '')
  return /\s$/.test(prefix) || !ENDS_WORD.test(end) ? prefix : prefix + ' '
}

// A suffix that starts with a word or a bracket follows a space
const STARTS_WORD = new RegExp(`^(?:<[^>]+>)*[${LETTERS}&[(]`)

function spacedSuffix(suffix) {
  return STARTS_WORD.test(suffix) ? ' ' + suffix : suffix
}
