/**
 * Page range formatting.
 *
 * Each range of numbers in a value gets the locale's "page-range-delimiter" term (an en dash
 * unless the locale says otherwise), whether or not the style sets a page-range-format, as
 * citeproc-js and the CSL test suite have it: "42-45" -> "42–45", "1-3" -> "1‑3" in French. With a
 * page-range-format, its algorithm shortens the second number of a range of plain numbers
 * ("321-328" -> "321–28" minimal-two).
 *
 * A number may have a prefix ("S12", "8n11564") and lowercase letters after it ("12a"), or be a
 * roman numeral ("i-ix" -> "i–ix"). Two numbers are a range when their prefixes are the same
 * ("S12-S15", not "N110-5"): two numbers that are not keep their hyphen, without spaces around it
 * ("N110 - 5" -> "N110-5"). A hyphen between anything else stays ("Michaelson-Morely"), as does
 * one in a run of them ("978-3-16"), and an escaped one ("3\-B") prints without its backslash.
 *
 * @param {string} pages - Raw page string (e.g., "321-328")
 * @param {string} [format] - 'chicago'|'expanded'|'minimal'|'minimal-two'
 * @param {string} [delimiter='–'] - The locale's "page-range-delimiter" term
 * @returns {string} Formatted page range
 */
export function pageRange(pages, format, delimiter = '\u2013') {
  if (!pages) return ''
  return String(pages)
    .replace(RANGE, (m, before, p1 = '', n1, r1, dash, p2 = '', n2, r2) => {
      const first = r1 || p1 + n1
      const last = r2 || p2 + n2
      const range = r1 ? !!r2 : !r2 && p1 === p2
      return before + (range ? formatRange(first, last, format, delimiter) : first + dash + last)
    })
    .replace(/\\-/g, '-')
}

// A number of a range: digits after a prefix of letters, with digits before them and zeros after
// ("8n", "000c"), and before lowercase letters ("12a"); or a roman numeral
const NUMBER = '(?:(\\d*[A-Za-z]+0*)?(\\d+[a-z]*)|([ivxlcdm]+|[IVXLCDM]+))'

// Two numbers with a hyphen or an en dash between them, spaces around it allowed, neither of them
// next to another hyphen, a backslash or a letter
const RANGE = new RegExp(`(^|[^\\w\\\\-])${NUMBER}\\s*([-\u2013])\\s*${NUMBER}(?![\\w-])`, 'g')

function formatRange(first, last, format, delimiter) {
  if (format && /^\d+$/.test(first) && /^\d+$/.test(last)) {
    if (format === 'minimal') return first + delimiter + minimalEnd(first, last, 1)
    if (format === 'minimal-two') return first + delimiter + minimalEnd(first, last, 2)
    if (format === 'chicago') return first + delimiter + chicagoEnd(first, last)
  }
  return first + delimiter + last
}

/**
 * Minimal format: remove shared leading digits, keep at least `minDigits` digits.
 */
function minimalEnd(first, last, minDigits) {
  let i = 0
  while (i < first.length && i < last.length - minDigits && first[i] === last[i]) {
    i++
  }
  return last.slice(i)
}

/**
 * Chicago page range algorithm (16th ed. 9.64):
 * - 1-99: use all digits (3-10, 71-72, 96-117)
 * - 100+: if second number ≤ 109 (in its hundred), use changed part only (100-104 → 100-104)
 * - For x01-x09: use changed part only (1496-1504 → 1496–504)
 * - Otherwise: use at least 2 digits (321-328 → 321–28, 1087-1089 → 1087–89)
 */
function chicagoEnd(first, last) {
  const f = parseInt(first, 10)
  const l = parseInt(last, 10)

  // Less than 100: use all digits
  if (f < 100) return last

  // 100s: if both in same hundred and last ends in 00-09, use all digits
  const fHundred = Math.floor(f / 100)
  const lHundred = Math.floor(l / 100)
  if (fHundred === lHundred && (l % 100) >= 0 && (l % 100) <= 9) {
    return last
  }

  // Use at least 2 digits
  return minimalEnd(first, last, 2)
}
