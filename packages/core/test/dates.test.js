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
