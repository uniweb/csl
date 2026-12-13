/**
 * Sorting (CSL "Sorting"): comparing items by a style's sort keys, and a date's sort key.
 */
import { readDate } from './dates.js'

/** Collators by locale, made once each */
const collators = new Map()

function collator(lang) {
  let c = collators.get(lang)
  if (!c) {
    const options = { sensitivity: 'base', ignorePunctuation: true, numeric: true }
    try {
      c = new Intl.Collator(lang, options)
    } catch {
      c = new Intl.Collator('en-US', options)
    }
    collators.set(lang, c)
  }
  return c
}

/**
 * Compare two items by a style's sort keys: each key in turn, the first that tells them apart
 * deciding. An empty key sorts last, ascending or descending (CSL). Keys compare word by word, a
 * word before a longer one it begins ("A Hansen" before "Ab Delrahman", "Dale" before "Dalebout"),
 * in the locale's collation, case, accents and punctuation aside, and a number by its value: "Aaa"
 * before "ABC", "vol. 2" before "vol. 10". So citeproc-js compares them.
 *
 * @param {object} a - CSL-JSON item
 * @param {object} b - CSL-JSON item
 * @param {Array<[(item: object, ctx: object) => string, number]>} keys - Each key's value for an
 *   item, and its direction: 1 ascending, -1 descending
 * @param {object} ctx - What the keys render in; `ctx._L.lang` is the collation's locale
 * @returns {number} Negative when a sorts first, positive when b does, 0 when no key tells them apart
 */
export function compareByKeys(a, b, keys, ctx) {
  const c = collator(ctx?._L?.lang || 'en-US')
  for (const [key, dir] of keys) {
    const va = words(key(a, ctx))
    const vb = words(key(b, ctx))
    if (va === vb) continue
    if (va === '') return 1
    if (vb === '') return -1
    const cmp = c.compare(va, vb)
    if (cmp) return cmp * dir
  }
  return 0
}

/**
 * A key's words apart: "|" for each space, which sorts before any letter or digit and which a
 * collation that sets punctuation aside keeps. A CSL-JSON value's markup (<i>, <b>, <sup>, <sub>,
 * <sc>, a <span>) is not part of its key, as in citeproc-js: a collation that sets punctuation
 * aside keeps "<", a symbol, which sorts before the letters.
 */
function words(key) {
  return key.replace(MARKUP, '').trim().replace(/\s+/g, '|')
}

const MARKUP = /<\/?(?:i|b|sup|sub|sc)>|<span(?:\s[^>]*)?>|<\/span>/g

const DATE_PARTS = ['year', 'month', 'day']

/**
 * A date's sort key: its year, month and day, zeros for the parts it lacks or the style does not
 * render (CSL: "20001200" for December 2000), so a year sorts before a month in it, and a month
 * before a day. A range sorts by its start, then its end, after the single date it starts on. A
 * year before the common era sorts before those after it, and earlier the further back it is
 * (100 BC, 50 BC, AD 50, AD 100). A season sorts as no month; a literal date has no key.
 *
 * @param {object} date - CSL-JSON date
 * @param {string[]} [parts=['year', 'month', 'day']] - The parts the style renders
 * @returns {string} The key, '' for none
 */
export function dateSortKey(date, parts = DATE_PARTS) {
  const dp = readDate(date)?.['date-parts']
  if (!dp || !dp[0]) return ''
  const start = datePartsKey(dp[0], parts)
  if (!start) return ''
  const end = dp[1] && dp[1].length ? datePartsKey(dp[1], parts) : ''
  // "|" sorts before any digit and stays when the collation sets punctuation aside
  return end ? start + '|' + end : start
}

function datePartsKey(p, parts) {
  const year = parseInt(p[0], 10)
  if (isNaN(year)) return ''
  const month = parts.includes('month') ? parseInt(p[1], 10) : 0
  const m = month >= 1 && month <= 12 ? month : 0
  const day = m && parts.includes('day') ? parseInt(p[2], 10) || 0 : 0
  // Before the common era "0" and the years counted down from 10000, after it "1" and the year
  const y = year < 0 ? '0' + String(10000 + year).padStart(4, '0') : '1' + String(year).padStart(4, '0')
  return y + String(m).padStart(2, '0') + String(day).padStart(2, '0')
}
