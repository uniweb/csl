import { describe, it, expect } from 'vitest'
import { compareByKeys, dateSortKey } from '../src/sort.js'

const ctx = { _L: { lang: 'en-US' } }
const sorted = (values, dir = 1) => values
  .map((k) => ({ k }))
  .sort((a, b) => compareByKeys(a, b, [[(item) => item.k, dir]], ctx))
  .map((item) => item.k)

describe('compareByKeys', () => {
  it('compares case and accents aside, word by word, numbers by their value', () => {
    expect(sorted(['ABC', 'Aaa'])).toEqual(['Aaa', 'ABC'])
    expect(sorted(['Dalebout', 'Allabout', 'Dale'])).toEqual(['Allabout', 'Dale', 'Dalebout'])
    expect(sorted(['Ab Delrahman', 'A Hansen'])).toEqual(['A Hansen', 'Ab Delrahman'])
    expect(sorted(['vol. 10', 'vol. 2'])).toEqual(['vol. 2', 'vol. 10'])
    expect(sorted(['10', '9', '1'])).toEqual(['1', '9', '10'])
  })

  // CSL: "Items with an empty sort key value are placed at the end of the sort, both for
  // ascending and descending sorts"
  it('puts an empty key last, ascending or descending', () => {
    expect(sorted(['b', '', 'a'])).toEqual(['a', 'b', ''])
    expect(sorted(['b', '', 'a'], -1)).toEqual(['b', 'a', ''])
  })

  // A CSL-JSON value's markup is not part of its key, as in citeproc-js (CSL suite sort_StripMarkup).
  // ⛔ "<" sorts before the letters: "A Full <i>Anonymous</i> Life" came first
  it('compares a value without its markup', () => {
    expect(sorted(['A Full <i>Anonymous</i> Life', 'A Full Ambition'])).toEqual(['A Full Ambition', 'A Full <i>Anonymous</i> Life'])
    expect(sorted(['<span class="nocase">Zeta</span>', 'Alpha'])).toEqual(['Alpha', '<span class="nocase">Zeta</span>'])
    expect(sorted(['x < y', 'x a'])).toEqual(['x < y', 'x a'])
  })

  it('goes to the next key when one ties, and returns 0 when all do', () => {
    const keys = [[(item) => item.name, 1], [(item) => item.year, -1]]
    const a = { name: 'Smith', year: '2020' }
    const b = { name: 'smith', year: '2021' }
    expect(compareByKeys(a, b, keys, ctx)).toBeGreaterThan(0)
    expect(compareByKeys(a, { ...a }, keys, ctx)).toBe(0)
  })
})

describe('dateSortKey', () => {
  it('pads a date\'s parts, zeros for those it lacks', () => {
    expect(dateSortKey({ 'date-parts': [[2000, 12]] })).toBe('120001200')
    expect(dateSortKey({ 'date-parts': [['1965', '6', '1']] })).toBe('119650601')
  })

  it('keeps only the parts the style renders', () => {
    expect(dateSortKey({ 'date-parts': [[2020, 3, 5]] }, ['year'])).toBe('120200000')
    expect(dateSortKey({ 'date-parts': [[2020, 3, 5]] }, ['year', 'month'])).toBe('120200300')
  })

  it('sorts a year before its months, a range after its start, and BC before AD', () => {
    const keys = [[(item) => dateSortKey(item.d), 1]]
    const dates = [[[2010], [2015]], [[2010, 5]], [[2010]], [[50]], [[-50]], [[-100]]]
    const order = dates
      .map((dp) => ({ d: { 'date-parts': dp } }))
      .sort((a, b) => compareByKeys(a, b, keys, ctx))
      .map((item) => JSON.stringify(item.d['date-parts']))
    expect(order).toEqual(['[[-100]]', '[[-50]]', '[[50]]', '[[2010]]', '[[2010],[2015]]', '[[2010,5]]'])
  })

  it('has no key for a date with no parts, a literal date, and sorts a season as no month', () => {
    expect(dateSortKey(undefined)).toBe('')
    expect(dateSortKey({ literal: 'Spring 2010' })).toBe('')
    expect(dateSortKey({ 'date-parts': [[]] })).toBe('')
    expect(dateSortKey({ 'date-parts': [[2018, 21]] })).toBe('120180000')
  })
})
