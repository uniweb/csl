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

  // Chicago's two editions (CSL 1.0.2, Appendix V; the CSL test suite's page_Chicago and
  // page_Chicago16). ⛔ chicago-15 and chicago-16 printed every range in full, and "chicago" printed
  // "100–4" for 100–104 and "1496–504" for 1496–1504
  it('shortens a range as Chicago 15 and Chicago 16 do', () => {
    const both = { '3-10': '3–10', '100-104': '100–104', '1100-1123': '1100–1123', '101-108': '101–8', '1002-1006': '1002–6', '808-833': '808–33', '321-328': '321–28', '1087-1089': '1087–89', '415-532': '415–532', '11564-11615': '11564–615', '11153-12359': '11153–2359' }
    for (const [pages, range] of Object.entries(both)) {
      expect(pageRange(pages, 'chicago-16')).toBe(range)
      expect(pageRange(pages, 'chicago-15')).toBe(range)
    }
    // A four-digit range whose last three digits change: in full in Chicago 15 ("chicago" too)
    expect(pageRange('1496-1504', 'chicago-16')).toBe('1496–504')
    expect(pageRange('1496-1504', 'chicago-15')).toBe('1496–1504')
    expect(pageRange('2787-2816', 'chicago')).toBe('2787–2816')
  })

  // A shortened second number is written in full before a format shortens it, and loses its prefix
  // unless the format is "expanded" (page_Expand, page_Minimal, page_ChicagoWeird). ⛔ "110–5",
  // "1536–538", "8n11564–8n1568"
  it('writes the second number in full first', () => {
    expect(pageRange('110-5', 'expanded')).toBe('110–115')
    expect(pageRange('N110 - N5', 'expanded')).toBe('N110–N115')
    expect(pageRange('1536-538', 'minimal')).toBe('1536–8')
    expect(pageRange('321-8', 'chicago-16')).toBe('321–28')
    expect(pageRange('8n11564-8n1568', 'chicago')).toBe('8n11564–68')
    // With no format the range is as written, and one that falls is too
    expect(pageRange('110-5')).toBe('110–5')
    expect(pageRange('23-22', 'minimal')).toBe('23–22')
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
