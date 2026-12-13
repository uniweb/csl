import { describe, it, expect } from 'vitest'
import { formatDate, readDate } from '../src/dates.js'

describe('formatDate', () => {
  it('returns empty string for null/empty input', () => {
    expect(formatDate(null)).toBe('')
    expect(formatDate({})).toBe('')
    expect(formatDate({ 'date-parts': [] })).toBe('')
  })

  it('formats year only', () => {
    const date = { 'date-parts': [[2024]] }
    expect(formatDate(date, {
      dateParts: [{ name: 'year' }],
    })).toBe('2024')
  })

  it('formats year and month', () => {
    const date = { 'date-parts': [[2024, 3]] }
    expect(formatDate(date, {
      dateParts: [
        { name: 'year' },
        { name: 'month', prefix: ', ' },
      ],
    })).toBe('2024, March')
  })

  it('formats full date with short month', () => {
    const date = { 'date-parts': [[2024, 3, 15]] }
    expect(formatDate(date, {
      dateParts: [
        { name: 'month', form: 'short' },
        { name: 'day', suffix: ', ' },
        { name: 'year' },
      ],
    })).toBe('Mar15, 2024')
  })

  it('formats numeric date with leading zeros', () => {
    const date = { 'date-parts': [[2024, 3, 5]] }
    expect(formatDate(date, {
      dateParts: [
        { name: 'month', form: 'numeric-leading-zeros', suffix: '/' },
        { name: 'day', form: 'numeric-leading-zeros', suffix: '/' },
        { name: 'year' },
      ],
    })).toBe('03/05/2024')
  })

  it('handles literal dates', () => {
    expect(formatDate({ literal: 'Spring 2024' })).toBe('Spring 2024')
  })

  // A literal renders in the year's place: with its affixes when the year is all the date renders,
  // and not in a date with no year, as citeproc-js has it. Not with a year's affixes that join it to
  // other parts, nor a localized date's. ⛔ As written, in every date: "Spring 2024", and twice where
  // a style renders the year and the month and day apart
  it('renders a literal date in the year\'s place', () => {
    const literal = { literal: 'Spring 2024' }
    expect(formatDate(literal, { dateParts: [{ name: 'year', prefix: '(', suffix: ')' }] })).toBe('(Spring 2024)')
    expect(formatDate(literal, { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'day' }] })).toBe('')
    expect(formatDate(literal, { dateParts: [{ name: 'year', suffix: ' (' }, { name: 'month', suffix: ')' }] })).toBe('Spring 2024')
    expect(formatDate(literal, { dateParts: [{ name: 'year', suffix: '年' }], localized: true })).toBe('Spring 2024')
    expect(formatDate({ raw: 'in press' }, { dateParts: [{ name: 'year', prefix: '(', suffix: ')' }] })).toBe('(in press)')
  })

  it('handles date ranges', () => {
    const date = { 'date-parts': [[2020], [2024]] }
    expect(formatDate(date, {
      dateParts: [{ name: 'year' }],
    })).toBe('2020\u20132024')
  })

  // A range splits at the largest part that differs: it and the parts below it render for each
  // date, those above it once (CSL "Date Ranges"), as citeproc-js renders them. ⛔ Each part was a
  // range of its own: "May–June 2000–2001", "May–June 3–9, 2000", "3–9 May–June 1999–2000"
  it('splits a range at the largest part that differs', () => {
    const range = (a, b, cfg) => formatDate({ 'date-parts': [a, b] }, cfg)
    const us = { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'day', suffix: ', ' }, { name: 'year' }] }
    const monthYear = { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'year' }] }
    const text = { dateParts: [{ name: 'day' }, { name: 'month' }, { name: 'year' }], delimiter: ' ' }
    expect(range([2000, 5], [2001, 6], monthYear)).toBe('May 2000\u2013June 2001')
    expect(range([2000, 5], [2000, 6], monthYear)).toBe('May\u2013June 2000')
    expect(range([2000, 5, 3], [2000, 5, 9], us)).toBe('May 3\u20139, 2000')
    expect(range([2000, 5, 3], [2000, 6, 9], us)).toBe('May 3\u2013June 9, 2000')
    expect(range([1999, 5, 3], [2000, 6, 9], us)).toBe('May 3, 1999\u2013June 9, 2000')
    expect(range([2000, 5, 3], [2000, 5, 9], text)).toBe('3\u20139 May 2000')
    expect(range([2000, 5, 3], [2000, 6, 9], text)).toBe('3 May\u20139 June 2000')
    expect(range([1999, 5, 3], [2000, 6, 9], text)).toBe('3 May 1999\u20139 June 2000')
  })

  // A month or a day that is not a number, or is 0, is none, as citeproc-js reads it.
  // ⛔ "00/00/2000"
  it('takes an empty month or day as none', () => {
    const numeric = { dateParts: [{ name: 'month', form: 'numeric-leading-zeros', suffix: '/' }, { name: 'day', form: 'numeric-leading-zeros', suffix: '/' }, { name: 'year' }] }
    expect(formatDate({ 'date-parts': [['2000', '', '']] }, numeric)).toBe('2000')
    expect(formatDate({ 'date-parts': [[2000, 0, 0]] }, numeric)).toBe('2000')
    expect(formatDate({ 'date-parts': [['2000', '3', '']] }, numeric)).toBe('03/2000')
  })

  // A month from 13 to 24 is a season, as citeproc-js reads it (13 to 16 Spring to Winter, and
  // again 17 to 20 and 21 to 24), and none in a number; the date's season renders when it has no
  // month. ⛔ The month's number, "13", or nothing; and the season before the month, "Winter 2018"
  it('reads a season from the month, and the date\'s season when it has no month', () => {
    const month = { dateParts: [{ name: 'month' }] }
    const monthYear = { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'year' }] }
    expect([13, 17, 22, 24, 60, -1].map((m) => formatDate({ 'date-parts': [[1965, m]] }, month))).toEqual(['Spring', 'Spring', 'Summer', 'Winter', '', ''])
    expect(formatDate({ 'date-parts': [[1965, 13]] }, { dateParts: [{ name: 'month', form: 'numeric' }] })).toBe('')
    expect(formatDate({ 'date-parts': [[1999, 21], [2001, 22]] }, monthYear)).toBe('Spring 1999\u2013Summer 2001')
    expect(formatDate({ 'date-parts': [[1999, 22], [1999, 21]] }, monthYear)).toBe('Summer\u2013Spring 1999')
    expect(formatDate({ 'date-parts': [[2018]], season: 1 }, monthYear)).toBe('Spring 2018')
    expect(formatDate({ 'date-parts': [[2018]], season: 'Easter' }, monthYear)).toBe('Easter 2018')
    expect(formatDate({ 'date-parts': [[2018, 3]], season: 4 }, monthYear)).toBe('March 2018')
  })

  // A year before the common era, or of fewer than four digits, has its era: English with no
  // locale. ⛔ "-100–-44", "79"
  it('puts the era after a year', () => {
    const year = { dateParts: [{ name: 'year' }] }
    expect(formatDate({ 'date-parts': [[-100], [-44]] }, year)).toBe('100 BC\u201344 BC')
    expect(formatDate({ 'date-parts': [['79']] }, year)).toBe('79 AD')
    expect(formatDate({ 'date-parts': [[2024]] }, { dateParts: [{ name: 'year', form: 'short' }] })).toBe('24')
  })

  // The range delimiter of the largest part that differs (CSL's example), and an open range, whose
  // end year is 0. ⛔ "May–June 2008/2009", and "1987–0"
  it('takes the range delimiter of the part it splits at, and an open range', () => {
    const cfg = { dateParts: [{ name: 'day', suffix: ' ', rangeDelimiter: '-' }, { name: 'month', suffix: ' ' }, { name: 'year', rangeDelimiter: '/' }] }
    expect(formatDate({ 'date-parts': [[2008, 5, 1], [2008, 5, 4]] }, cfg)).toBe('1-4 May 2008')
    expect(formatDate({ 'date-parts': [[2008, 5], [2008, 7]] }, cfg)).toBe('May\u2013July 2008')
    expect(formatDate({ 'date-parts': [[2008, 5], [2009, 6]] }, cfg)).toBe('May 2008/June 2009')
    expect(formatDate({ 'date-parts': [[1987], [0]] }, { dateParts: [{ name: 'year' }] })).toBe('1987\u2013')
  })

  // A cite's year suffix, when its style renders none, follows the first year that renders, after a
  // range's last one; a later date has none (CSL). ⛔ No suffix: "2020\u20132024"
  it('puts a year suffix after the first year it renders', () => {
    const ys = { s: 'a' }
    expect(formatDate({ 'date-parts': [[2020], [2024]] }, { dateParts: [{ name: 'year' }] }, ys)).toBe('2020\u20132024a')
    expect(formatDate({ 'date-parts': [[2024]] }, { dateParts: [{ name: 'year' }] }, ys)).toBe('2024')
    expect(formatDate({ 'date-parts': [[2024, 3]] }, { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'year' }] }, { s: 'b' })).toBe('March 2024b')
  })

  // A cite collapsed to its year suffix ("2020a, b"): the date renders the suffix alone, or nothing
  // when the style renders the suffix itself; a later date in the cite renders whole.
  // ⛔ "2020b", "2021" and "2020": the year whole
  it('renders a year suffix alone, for a cite collapsed to it', () => {
    const year = { dateParts: [{ name: 'year' }] }
    const ys = { s: 'b', only: true }
    expect(formatDate({ 'date-parts': [[2020]] }, year, ys)).toBe('b')
    expect(formatDate({ 'date-parts': [[2021]] }, year, ys)).toBe('2021')
    expect(formatDate({ 'date-parts': [[2020]] }, year, { only: true })).toBe('')
  })

  it('handles short year form', () => {
    const date = { 'date-parts': [[2024]] }
    expect(formatDate(date, {
      dateParts: [{ name: 'year', form: 'short' }],
    })).toBe('24')
  })
})

// A date given as written, in "raw" (CSL-JSON), read as citeproc-js reads one; with its en-dash
// ranges, "Autumn" and "c." too, which citeproc-js does not read
describe('readDate', () => {
  const parts = (raw) => {
    const d = readDate({ raw })
    return d.literal != null ? { literal: d.literal } : d.circa ? { parts: d['date-parts'], circa: true } : d['date-parts']
  }

  it('reads numeric dates, month and season names, and eras', () => {
    expect(parts('2020')).toEqual([[2020]])
    expect(parts('2020-05-12')).toEqual([[2020, 5, 12]])
    expect(parts('2020/05/12')).toEqual([[2020, 5, 12]])
    expect(parts('2020-05-12T10:00:00Z')).toEqual([[2020, 5, 12]])
    expect(parts('05/12/2020')).toEqual([[2020, 5, 12]])
    expect(parts('25/12/2020')).toEqual([[2020, 12, 25]])
    expect(parts('May 12, 2020')).toEqual([[2020, 5, 12]])
    expect(parts('12 May 2020')).toEqual([[2020, 5, 12]])
    expect(parts('Dec. 2019')).toEqual([[2019, 12]])
    expect(parts('Spring 2020')).toEqual([[2020, 13]])
    expect(parts('Autumn 2020')).toEqual([[2020, 15]])
    expect(parts('44 BC')).toEqual([[-44]])
    expect(parts('79 AD')).toEqual([[79]])
    expect(parts('c. 1900')).toEqual({ parts: [[1900]], circa: true })
    expect(parts('1900?')).toEqual({ parts: [[1900]], circa: true })
  })

  it('reads a range, each side taking the parts it lacks from the other', () => {
    expect(parts('1999-2001')).toEqual([[1999], [2001]])
    expect(parts('1999\u20132001')).toEqual([[1999], [2001]])
    expect(parts('May\u2013June 2020')).toEqual([[2020, 5], [2020, 6]])
    expect(parts('May 3-9, 2000')).toEqual([[2000, 5, 3], [2000, 5, 9]])
    expect(parts('2020-05-12/2020-06-01')).toEqual([[2020, 5, 12], [2020, 6, 1]])
  })

  it('keeps a date with no year, or a day with no month, as written', () => {
    expect(parts('in press')).toEqual({ literal: 'in press' })
    expect(parts('5. Mai 2020')).toEqual({ literal: '5. Mai 2020' })
    expect(parts('"Easter 1916"')).toEqual({ literal: 'Easter 1916' })
  })

  // Date-parts come first: a raw date is read only without them
  it('leaves a date with date-parts as it is', () => {
    const date = { 'date-parts': [[2001]], raw: '1999' }
    expect(readDate(date)).toBe(date)
  })

  // ⛔ A raw date rendered nothing
  it('renders a raw date', () => {
    const monthYear = { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'year' }] }
    expect(formatDate({ raw: 'Spring 1999 - Summer 2001' }, monthYear)).toBe('Spring 1999\u2013Summer 2001')
    expect(formatDate({ 'date-parts': [], raw: 'Bogus Date' }, monthYear)).toBe('Bogus Date')
  })
})

