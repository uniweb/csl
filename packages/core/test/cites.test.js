import { describe, it, expect } from 'vitest'
import { joinCites } from '../src/cites.js'

describe('joinCites', () => {
  // A cite's prefix and suffix (CSL-JSON's citation-item affixes), spaced as citeproc-js spaces
  // them. ⛔ They were not rendered: "(Smith 2000)" for "(See Smith 2000)"
  it('puts each cite in its affixes, a space after a prefix and before a suffix that want one', () => {
    expect(joinCites(['Smith 2000'], [{ prefix: 'See' }], '; ')).toBe('See Smith 2000')
    expect(joinCites(['Smith 2000'], [{ prefix: 'See ', suffix: 'for details' }], '; ')).toBe('See Smith 2000 for details')
    expect(joinCites(['Smith 2000'], [{ prefix: 'e.g.,', suffix: ', p. 5' }], '; ')).toBe('e.g., Smith 2000, p. 5')
    expect(joinCites(['Smith 2000'], [{ prefix: '“' }], '; ')).toBe('“Smith 2000')
  })

  it('reads their markup and their quotes', () => {
    expect(joinCites(['Smith 2000'], [{ prefix: '<i>See</i> ', suffix: ', "quoted"' }], '; '))
      .toBe('\uE000See\uE001 Smith 2000, \uE00Equoted\uE00F')
  })

  // The delimiter before a cite is its _delim, else the layout's; after a suffix that ends in a
  // period, a comma or a semicolon only its space, and before a prefix that starts with one, none
  it('joins the cites, minding the punctuation of their affixes', () => {
    expect(joinCites(['A', 'B', 'C'], [{}, { _delim: ', ' }, {}], '; ')).toBe('A, B; C')
    expect(joinCites(['A', 'B'], [{}, { prefix: ', cited in ' }], '; ')).toBe('A, cited in B')
    expect(joinCites(['A', 'B'], [{ suffix: ', for example.' }, {}], '; ')).toBe('A, for example. B')
  })

  // ⛔ "A; ; C", and a numeric style's "[1], , ," for cites with no number
  it('leaves out a cite that renders nothing', () => {
    expect(joinCites(['A', '', 'C'], [{}, { prefix: 'See ' }, {}], '; ')).toBe('A; C')
    expect(joinCites(['', 'B'], [{}, {}], '; ')).toBe('B')
  })
})
