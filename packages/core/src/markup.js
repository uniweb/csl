/**
 * Rich text in a CSL-JSON value.
 *
 * A CSL-JSON value may carry HTML-like markup, as citeproc-js reads it and Zotero writes it: a
 * species name in italics, a formula's subscript. readMarkup reads each pair of tags into the
 * formatting tokens a compiled style renders with (toHtml makes them HTML, stripFormatting takes
 * them out of the text):
 *
 *   <i>…</i>                                  U+E000 … U+E001  italic
 *   <b>…</b>                                  U+E002 … U+E003  bold
 *   <sc>…</sc>, <span style="font-variant:small-caps;">…</span>
 *                                             U+E004 … U+E005  small caps
 *   <sup>…</sup>                              U+E008 … U+E009  superscript
 *   <sub>…</sub>                              U+E00A … U+E00B  subscript
 *   <span class="nodecor">…</span>            U+E00C … U+E00D  no decoration
 *
 * A nocase span is kept as it is, for the case transforms (applyTextCase, stripNocaseSpans). What
 * small caps, a superscript, a subscript or no decoration holds is not cased either, as in
 * citeproc-js ("10<sup>th</sup>" in a title): it goes in a nocase span, unless it is in one. A tag
 * without its pair, or none of these ("a <b"), is left as written: text, which HTML escapes.
 *
 * readQuotes reads a value's quotations into the quotation tokens, U+E00E … U+E00F.
 */

/**
 * A space before a colon, a semicolon, a question or an exclamation mark or a closing guillemet,
 * and after an opening guillemet, is a narrow no-break space (U+202F), as French sets them and
 * citeproc-js prints a value, a name and a term, in every locale: "Le Monde\u202F: un journal",
 * "«\u202FRien\u202F»", "Disponible sur\u202F: https://…". The mark does not start a line. Not
 * in an affix or a delimiter, which citeproc-js prints as written. ⛔ "Le Monde : un journal"
 *
 * @param {string} str
 * @returns {string}
 */
export function narrowSpaces(str) {
  return str.replace(/ (?=[:;?!\u00bb])|(?<=\u00ab) /g, '\u202f')
}

/** The tags readMarkup reads: an element of its own, or a span, which its attributes say */
const TAG = /<(\/?)(i|b|sc|sup|sub)>|<span(\s[^<>]*)?>|<\/span>/g

/** A span readMarkup reads: nocase, nodecor, or small caps (its second group) */
const SPAN = /^\s*(?:class="(nocase|nodecor)"|style="\s*font-variant:\s*small-(caps);?\s*")\s*$/

/** Each kind's open token, U+E000 plus this; its close is the next */
const AT = { i: 0, b: 2, sc: 4, sup: 8, sub: 10, nodecor: 12 }

const NOCASE_OPEN = '<span class="nocase">'

/**
 * A CSL-JSON value as text, its markup as formatting tokens: '' for none.
 *
 * @param {string|number|null|undefined} value - a variable's value
 * @returns {string}
 */
export function readMarkup(value) {
  if (value == null || value === '') return ''
  const str = String(value)
  if (!str.includes('<')) return str
  // Each tag, and its kind once it has its pair: a close pairs with the open just before it, of its
  // element (any span for </span>). A span's kind is what its attributes say, '' for one not read.
  const tags = []
  const open = []
  for (const [tag, , el, attrs] of str.matchAll(TAG)) {
    const t = { close: tag[1] === '/', el }
    tags.push(t)
    if (!t.close) {
      const span = !el && SPAN.exec(attrs || '')
      t.open = el || (span ? span[1] || 'sc' : '')
      open.push(t)
    } else if (open.length && open[open.length - 1].el === el) {
      const o = open.pop()
      o.kind = t.kind = o.open
    }
  }
  // The value, its paired tags read. What is not cased is in one nocase span: the outermost.
  let depth = 0
  let k = 0
  return str.replace(TAG, (tag) => {
    const { kind, close } = tags[k++]
    if (!kind) return tag
    const protects = kind !== 'i' && kind !== 'b'
    const nocase = protects && depth === +close ? (close ? '</span>' : NOCASE_OPEN) : ''
    if (protects) depth += close ? -1 : 1
    const token = kind === 'nocase' ? '' : String.fromCharCode(0xe000 + AT[kind] + close)
    return close ? token + nocase : nocase + token
  })
}

/**
 * A CSL-JSON value's quotations, as citeproc-js reads them: each pair of straight quotes ("…" or
 * '…') or of curly double quotes (“…”) becomes the quote tokens U+E00E … U+E00F, which a compiled
 * style sets in its locale's quotes by depth, with those it adds itself (quotes="true"): a
 * quotation in a quoted title takes the inner quotes, “A ‘quoted’ phrase”. A straight quote opens
 * at the start or after a space or a bracket, and closes the last one of its kind still open. A
 * straight apostrophe, between two letters or one that closes nothing, is a curly one ("don’t",
 * "the students’ books", "the ’90s"); a straight double quote that pairs with none stays (a 5"
 * screen), and curly single quotes are left as written. Tags and tokens in the value are passed
 * over. ⛔ Quotes stayed as written: “A "Quoted" Phrase” for “A ‘Quoted’ Phrase”
 *
 * Its spaces before high punctuation are narrow no-break spaces, as citeproc-js prints them
 * (narrowSpaces).
 *
 * @param {string} str - a value, read by readMarkup
 * @returns {string}
 */
export function readQuotes(str) {
  str = narrowSpaces(str)
  if (!/["'“”]/.test(str)) return str
  // The value's characters and the tags left in it, and the indexes of those that print: not a
  // tag, nor a token
  const out = str.match(/<\/?[a-z][^<>]*>|[^]/giu)
  const at = out.flatMap((c, i) => (/^<.|^[\uE000-\uF8FF]$/u.test(c) ? [] : i))
  const open = []
  const letter = (k) => /^[\p{L}\p{N}]/u.test(out[at[k]] || '')
  const apostrophe = ([kind, i]) => kind === "'" && (out[i] = '’')
  at.forEach((i, k) => {
    const c = out[i]
    const kind = c === '”' ? '“' : c
    if (!'"\'“'.includes(kind)) return
    if (c === "'" && letter(k - 1) && letter(k + 1)) return (out[i] = '’')
    if (c === '“' || (c !== '”' && /^[\s([{]?$/.test(out[at[k - 1]] || ''))) return open.push([kind, i])
    // A double quote closes the last one open, those still open after it set aside
    while (c !== "'" && open.length && open.at(-1)[0] !== kind) apostrophe(open.pop())
    if (open.at(-1)?.[0] === kind) {
      out[open.pop()[1]] = '\uE00E'
      // A period or a comma after it in the same text stays where it is written (U+E010): the
      // locale's punctuation-in-quote moves only one that comes after the text, as citeproc-js
      // moves it where elements meet. ⛔ A title's "On “being”, and time" printed "“being,” and"
      out[i] = /^[.,]/.test(out[at[k + 1]] || '') ? '\uE00F\uE010' : '\uE00F'
    } else apostrophe([kind, i])
  })
  open.forEach(apostrophe)
  return out.join('')
}
