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
 */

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
