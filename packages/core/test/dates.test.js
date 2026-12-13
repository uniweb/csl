import { describe, it, expect } from 'vitest'
import { formatDate } from '../src/dates.js'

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
