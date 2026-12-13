import { describe, it, expect } from 'vitest'
import { citationLabel } from '../src/label.js'

const person = (family) => ({ family, given: 'Ann' })
const year = (y) => ({ 'date-parts': [[y]] })

// CSL's citation-label, for an item whose data has none, as citeproc-js makes it (its trigraph
// "Aaaa00:AaAa00:AaAA00:AAAA00"). ⛔ There was none: DIN 1505-2 alphanumeric cited "[]"
describe('citationLabel', () => {
  it('takes letters of the first names, by how many there are, and two digits of the year', () => {
    expect(citationLabel({ author: [person('Smith')], issued: year(2020) })).toBe('Smit20')
    expect(citationLabel({ author: [person('Smith'), person('Jones')], issued: year(2020) })).toBe('SmJo20')
    expect(citationLabel({ author: [person('Smith'), person('Jones'), person('Brown')], issued: year(1998) })).toBe('SmJB98')
    expect(citationLabel({ author: ['Smith', 'Jones', 'Brown', 'Lee', 'Kim'].map(person), issued: year(1926) })).toBe('SJBL26')
    expect(citationLabel({ author: [person('Li')], issued: year(2001) })).toBe('Li01')
  })

  it('reads the family name without a particle or an article, and letters alone', () => {
    expect(citationLabel({ author: [person('von Dipheria'), person('Eczema')], issued: year(2000) })).toBe('DiEc00')
    expect(citationLabel({ author: [person('van der Vlist')], issued: year(2002) })).toBe('Vlis02')
    expect(citationLabel({ author: [person("O'Brien")], issued: year(2002) })).toBe('Obri02')
    expect(citationLabel({ author: [{ literal: 'The Lancet' }], issued: year(2019) })).toBe('Lanc19')
  })

  it('takes the first name variable the item has, else its title, and "00" without a year', () => {
    expect(citationLabel({ editor: [person('Doe')], issued: year(1965) })).toBe('Doe65')
    expect(citationLabel({ title: 'on the origin of species', issued: { raw: '1859' } })).toBe('Orig59')
    expect(citationLabel({ author: [person('Smith')] })).toBe('Smit00')
    expect(citationLabel({})).toBe('00')
  })
})
