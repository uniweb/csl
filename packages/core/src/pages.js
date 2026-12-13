/**
 * Page range formatting.
 *
 * Each range of numbers in a value gets the locale's "page-range-delimiter" term (an en dash
 * unless the locale says otherwise), whether or not the style sets a page-range-format, as
 * citeproc-js and the CSL test suite have it: "42-45" -> "42–45", "1-3" -> "1‑3" in French. With a
 * page-range-format, the second number of a rising range is first written in full ("321-8" is
 * 321–328), then shortened as the format says (CSL 1.0.2, "Appendix V: Page Range Formats"),
 * without its prefix, which "expanded" keeps ("N110-N5" is N110–N115):
 *
 *   expanded      42–45, 321–328, 1496–1504, 2787–2816
 *   minimal       42–5, 321–8, 1496–504, 2787–816
 *   minimal-two   42–45, 321–28, 1496–504, 2787–816
 *   chicago-16    3–10, 100–104, 101–8, 808–33, 321–28, 1496–500, 11564–615
 *   chicago-15    as chicago-16, but a four-digit range whose last three digits change is written in
 *                 full: 1496–1504, 2787–2816. "chicago" is chicago-15.
 *
 * ⛔ Chicago-15 and chicago-16 printed the range in full, "chicago" shortened 100–104 to "100–4"
 * and 1496–1504 to "1496–504", and no format wrote a shortened second number in full ("110-5" was
 * "110–5" expanded, "1536-538" "1536–538" minimal).
 *
 * A number may have a prefix ("S12", "8n11564") and lowercase letters after it ("12a"), or be a
 * roman numeral ("i-ix" -> "i–ix"). Two numbers are a range when their prefixes are the same
 * ("S12-S15", not "N110-5"): two numbers that are not keep their hyphen, without spaces around it
 * ("N110 - 5" -> "N110-5"). A hyphen between anything else stays ("Michaelson-Morely"), as does
 * one in a run of them ("978-3-16"), and an escaped one ("3\-B") prints without its backslash.
 *
 * @param {string} pages - Raw page string (e.g., "321-328")
 * @param {string} [format] - 'expanded'|'minimal'|'minimal-two'|'chicago-15'|'chicago-16'|'chicago'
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
      return before + (range ? formatRange(p1, n1, n2, format, delimiter) || first + delimiter + last : first + dash + last)
    })
    .replace(/\\-/g, '-')
}

// A number of a range: digits after a prefix of letters, with digits before them and zeros after
// ("8n", "000c"), and before lowercase letters ("12a"); or a roman numeral
const NUMBER = '(?:(\\d*[A-Za-z]+0*)?(\\d+[a-z]*)|([ivxlcdm]+|[IVXLCDM]+))'

// Two numbers with a hyphen or an en dash between them, spaces around it allowed, neither of them
// next to another hyphen, a backslash or a letter
const RANGE = new RegExp(`(^|[^\\w\\\\-])${NUMBER}\\s*([-\u2013])\\s*${NUMBER}(?![\\w-])`, 'g')

/**
 * A range of two numbers with the same prefix, as its page-range-format writes it; undefined for
 * none, a format it does not know, a number that is not all digits, or a range that does not rise
 */
function formatRange(prefix, first, last, format, delimiter) {
  if (!FORMATS.includes(format) || !/^\d+$/.test(first + last)) return
  // The second number in full: "321-8" is 321–328
  if (last.length < first.length) last = first.slice(0, first.length - last.length) + last
  if (+last <= +first) return
  if (format === 'expanded') return prefix + first + delimiter + prefix + last
  let end
  if (format === 'minimal' || format === 'minimal-two') {
    end = changed(first, last, format === 'minimal' ? 1 : 2)
  } else {
    // Chicago: under 100, or from a multiple of 100, in full; from 101 to 109 of a hundred, the
    // digits that change; from 110 to 199, two of them, or more as needed. Chicago 15 writes a
    // four-digit range whose last three digits change in full.
    const n = +first % 100
    end = +first < 100 || !n ? last : changed(first, last, n < 10 ? 1 : 2)
    if (format !== 'chicago-16' && first.length === 4 && end.length === 3) end = last
  }
  return prefix + first + delimiter + end
}

const FORMATS = ['expanded', 'minimal', 'minimal-two', 'chicago', 'chicago-15', 'chicago-16']

/**
 * The digits of `last` from the first that differs from `first`'s, at least `min` of them; all of
 * them when the two numbers differ in length
 */
function changed(first, last, min) {
  if (first.length !== last.length) return last
  let i = 0
  while (i < last.length - min && first[i] === last[i]) i++
  return last.slice(i)
}
