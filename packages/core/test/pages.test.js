import { describe, it, expect } from 'vitest'
import { pageRange } from '../src/pages.js'

describe('pageRange', () => {
  it('returns empty for falsy input', () => {
    expect(pageRange('')).toBe('')
    expect(pageRange(null)).toBe('')
  })

  it('normalizes hyphen to en-dash in expanded format', () => {
    expect(pageRange('321-328', 'expanded')).toBe('321\u2013328')
  })

  it('handles minimal format', () => {
    expect(pageRange('321-328', 'minimal')).toBe('321\u20138')
  })

  it('handles minimal-two format', () => {
    expect(pageRange('321-328', 'minimal-two')).toBe('321\u201328')
  })

  it('handles chicago format', () => {
    expect(pageRange('321-328', 'chicago')).toBe('321\u201328')
    expect(pageRange('1087-1089', 'chicago')).toBe('1087\u201389')
    expect(pageRange('3-10', 'chicago')).toBe('3\u201310')
    expect(pageRange('100-104', 'chicago')).toBe('100\u2013104')
  })

  it('passes through non-numeric ranges', () => {
    expect(pageRange('xii-xiv', 'chicago')).toBe('xii\u2013xiv')
  })

  // Each range of numbers gets the delimiter, with no page-range-format too, as citeproc-js and
  // the CSL test suite have it. ⛔ With none, the hyphen stayed: "42-45".
  it('gives every range the delimiter, with or without a format', () => {
    expect(pageRange('42-45')).toBe('42\u201345')
    expect(pageRange('1 - 3', undefined, '\u2011')).toBe('1\u20113')
    expect(pageRange('i-ix')).toBe('i\u2013ix')
    expect(pageRange('S12-S15')).toBe('S12\u2013S15')
    // ⛔ Only the first range: "42–45, 50-52", and with a format "42–45, 50-52"
    expect(pageRange('42-45, 50-52')).toBe('42\u201345, 50\u201352')
    expect(pageRange('42-45, 50-52', 'minimal')).toBe('42\u20135, 50\u20132')
  })

  // Two numbers are a range when their prefixes are the same: "N110 - 5" is not one, and keeps its
  // hyphen without the spaces (CSL test suite, page_ExpandWeirdComposite). ⛔ "N110\u20135".
  it('keeps a hyphen that is not in a range', () => {
    expect(pageRange('Michaelson-Morely')).toBe('Michaelson-Morely')
    expect(pageRange('978-3-16-148410-0')).toBe('978-3-16-148410-0')
    expect(pageRange('N110 - 5')).toBe('N110-5')
    expect(pageRange('n11564-1568')).toBe('n11564-1568')
    expect(pageRange('3\\-B')).toBe('3-B')
  })
})
