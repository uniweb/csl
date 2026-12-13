import { describe, it, expect } from 'vitest'
import { formatNames, subsequentAuthor } from '../src/names.js'
import { stripFormatting, toHtml } from '../src/html.js'

describe('formatNames', () => {
  it('returns empty string for null/empty input', () => {
    expect(formatNames(null)).toBe('')
    expect(formatNames([])).toBe('')
    expect(formatNames(undefined)).toBe('')
  })

  it('formats a single name (given first)', () => {
    const names = [{ family: 'Smith', given: 'John' }]
    expect(formatNames(names)).toBe('John Smith')
  })

  it('formats a single name inverted (family first)', () => {
    const names = [{ family: 'Smith', given: 'John' }]
    expect(formatNames(names, { nameAsSortOrder: 'all' })).toBe('Smith, John')
  })

  it('initializes given names', () => {
    const names = [{ family: 'Smith', given: 'John Andrew' }]
    expect(formatNames(names, {
      initialize: true,
      initializeWith: '. ',
      nameAsSortOrder: 'all',
    })).toBe('Smith, J. A.')
  })

  it('handles hyphenated given names', () => {
    const names = [{ family: 'Dupont', given: 'Jean-Pierre' }]
    expect(formatNames(names, {
      initialize: true,
      initializeWith: '. ',
    })).toBe('J.-P. Dupont')
  })

  it('joins two names with "and" text', () => {
    const names = [
      { family: 'Smith', given: 'John' },
      { family: 'Jones', given: 'Jane' },
    ]
    expect(formatNames(names, { and: 'text', andTerm: 'and' }))
      .toBe('John Smith and Jane Jones')
  })

  it('joins two names with "&" symbol', () => {
    const names = [
      { family: 'Smith', given: 'John' },
      { family: 'Jones', given: 'Jane' },
    ]
    expect(formatNames(names, { and: 'symbol' }))
      .toBe('John Smith & Jane Jones')
  })

  it('joins three names with delimiter and &', () => {
    const names = [
      { family: 'Smith', given: 'J.' },
      { family: 'Jones', given: 'B.' },
      { family: 'Chen', given: 'W.' },
    ]
    expect(formatNames(names, {
      and: 'symbol',
      delimiter: ', ',
      delimiterPrecedesLast: 'always',
    })).toBe('J. Smith, B. Jones, & W. Chen')
  })

  it('applies et-al truncation', () => {
    const names = [
      { family: 'A', given: 'X' },
      { family: 'B', given: 'Y' },
      { family: 'C', given: 'Z' },
    ]
    expect(formatNames(names, {
      etAlMin: 3,
      etAlUseFirst: 1,
    })).toBe('X A et al.')
  })

  it('handles form="short" (family name only)', () => {
    const names = [
      { family: 'Smith', given: 'John Andrew' },
      { family: 'Jones', given: 'Barbara' },
    ]
    expect(formatNames(names, {
      form: 'short',
      and: 'symbol',
    })).toBe('Smith & Jones')
  })

  it('handles literal (institutional) names', () => {
    const names = [{ literal: 'World Health Organization' }]
    expect(formatNames(names)).toBe('World Health Organization')
  })

  it('handles non-dropping particles', () => {
    const names = [{ family: 'Beethoven', given: 'Ludwig', 'non-dropping-particle': 'van' }]
    expect(formatNames(names, { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'never' }))
      .toBe('van Beethoven, Ludwig')
  })

  it('handles APA-style formatting', () => {
    const names = [
      { family: 'Smith', given: 'John Andrew' },
      { family: 'Jones', given: 'Barbara Carol' },
    ]
    expect(formatNames(names, {
      and: 'symbol',
      delimiter: ', ',
      delimiterPrecedesLast: 'always',
      initialize: true,
      initializeWith: '. ',
      nameAsSortOrder: 'all',
      sortSeparator: ', ',
    })).toBe('Smith, J. A., & Jones, B. C.')
  })

  it('handles et-al-use-last (ellipsis pattern without "and")', () => {
    const names = Array.from({ length: 25 }, (_, i) => ({
      family: 'Author' + (i + 1),
      given: 'A',
    }))
    const result = formatNames(names, {
      etAlMin: 21,
      etAlUseFirst: 19,
      etAlUseLast: true,
      and: 'symbol',
      delimiter: ', ',
      delimiterPrecedesLast: 'always',
    })
    expect(result).toContain('\u2026')
    expect(result).toContain('Author25')
    expect(result).toContain('Author19')
    expect(result).not.toContain('Author20')
    // Should NOT have "and" or "&" before last name
    expect(result).not.toContain('& A Author25')
    expect(result).toMatch(/\u2026 A Author25$/)
  })

  // ── delimiter-precedes-et-al ────────────────────────────────────────────

  it('delimiter-precedes-et-al="always" adds delimiter before et al.', () => {
    const names = [{ family: 'Smith', given: 'J.' }, { family: 'Jones', given: 'B.' }]
    const result = formatNames(names, {
      etAlMin: 1,
      etAlUseFirst: 1,
      delimiterPrecedesEtAl: 'always',
      delimiter: ', ',
    })
    // Single name + delimiter + et al.
    expect(result).toBe('J. Smith, et al.')
  })

  // An "and" term that starts with neither a letter nor "&" is joined as it is written, as
  // citeproc-js joins it: szociologiai-szemle's en dash, ABNT's "; ". ⛔ "Doe – Roe", "Lee–Kim–– Park"
  // and "Doe ; Roe"
  it('joins an "and" term of punctuation as it is written', () => {
    const two = [{ family: 'Doe' }, { family: 'Roe' }]
    const three = [{ family: 'Lee' }, { family: 'Kim' }, { family: 'Park' }]
    const dash = { form: 'short', and: 'text', andTerm: '\u2013', delimiter: '\u2013' }
    expect(formatNames(two, dash)).toBe('Doe\u2013Roe')
    expect(formatNames(three, dash)).toBe('Lee\u2013Kim\u2013Park')
    expect(formatNames(two, { form: 'short', and: 'text', andTerm: '; ', delimiter: '; ' })).toBe('Doe; Roe')
  })

  // The registry's disambiguation: each name's given name expanded a level, as CSL expands one,
  // the long form as the style has it and then the full given name; with a "-with-initials" rule,
  // the long form alone, in initials where the style has no initialize-with (citeproc-js). It
  // records the names a call shows, each unexpanded, at level 1 and in full. ⛔ The levels were not
  // read: "Smith and Doe" for each
  it('expands a name a level at a time, for the registry', () => {
    const names = [{ family: 'Smith', given: 'John' }, { family: 'Doe', given: 'Jack' }]
    const short = { form: 'short', initializeWith: '. ', and: 'text' }
    expect(formatNames(names, { ...short, _disambig: { givens: [1] } })).toBe('J. Smith and Doe')
    expect(formatNames(names, { ...short, _disambig: { givens: [2, 1] } })).toBe('John Smith and J. Doe')
    expect(formatNames(names, { initializeWith: '. ', and: 'text', _disambig: { givens: [0, 1] } })).toBe('J. Smith and Jack Doe')
    expect(formatNames(names, { form: 'short', and: 'text', _disambig: { givens: [1] } })).toBe('John Smith and Doe')
    expect(formatNames(names, { form: 'short', and: 'text', _disambig: { givens: [1], initialsOnly: true } })).toBe('J Smith and Doe')
    expect(formatNames(names, { form: 'short', and: 'text', initialize: false, initializeWith: '. ', _disambig: { givens: [1], initialsOnly: true } })).toBe('John Smith and Doe')
    const record = []
    expect(formatNames(names, { ...short, etAlMin: 2, etAlUseFirst: 1, _disambig: { record } })).toBe('Smith et al.')
    expect(record).toEqual([{ total: 2, shown: 1, names: [['Smith', 'J. Smith', 'John Smith']] }])
  })

  // No "et al." where no name is left out, as citeproc-js truncates (the suite's
  // disambiguate_BasedOnEtAlSubsequent); et-al-use-last's ellipsis where two names or more are (CSL).
  // ⛔ "J. Smith, et al." for one name of an et-al-use-first of one, and "A, … B" for three names of
  // an et-al-use-first of two
  it('truncates where names are left out', () => {
    expect(formatNames([{ family: 'Smith', given: 'J.' }], { etAlMin: 1, etAlUseFirst: 1 })).toBe('J. Smith')
    const three = [{ family: 'Baur', given: 'B' }, { family: 'Schileyko', given: 'A' }, { family: 'Baur', given: 'A' }]
    expect(formatNames(three, { etAlMin: 3, etAlUseFirst: 3 })).toBe('B Baur, A Schileyko, A Baur')
    expect(formatNames(three, { etAlMin: 2, etAlUseFirst: 2, etAlUseLast: true })).toBe('B Baur, A Schileyko, et al.')
  })

  it('delimiter-precedes-et-al="never" uses space before et al.', () => {
    const names = [
      { family: 'Smith', given: 'J.' },
      { family: 'Jones', given: 'B.' },
      { family: 'Chen', given: 'W.' },
    ]
    const result = formatNames(names, {
      etAlMin: 3,
      etAlUseFirst: 2,
      delimiterPrecedesEtAl: 'never',
      delimiter: ', ',
    })
    expect(result).toBe('J. Smith, B. Jones et al.')
  })

  it('delimiter-precedes-et-al="contextual" (default): delimiter only for 2+ shown names', () => {
    const one = [{ family: 'Smith', given: 'J.' }, { family: 'Jones', given: 'B.' }]
    // 1 shown name — no delimiter before et al.
    expect(formatNames(one, { etAlMin: 2, etAlUseFirst: 1, delimiter: ', ' }))
      .toBe('J. Smith et al.')

    const three = [
      { family: 'Smith', given: 'J.' },
      { family: 'Jones', given: 'B.' },
      { family: 'Chen', given: 'W.' },
    ]
    // 2 shown names — delimiter before et al.
    expect(formatNames(three, { etAlMin: 3, etAlUseFirst: 2, delimiter: ', ' }))
      .toBe('J. Smith, B. Jones, et al.')
  })

  it('delimiter-precedes-et-al="after-inverted-name"', () => {
    const names = [{ family: 'Smith', given: 'John' }, { family: 'Jones', given: 'Jane' }]
    // With name-as-sort-order — inverted names get delimiter
    expect(formatNames(names, {
      etAlMin: 2,
      etAlUseFirst: 1,
      delimiterPrecedesEtAl: 'after-inverted-name',
      nameAsSortOrder: 'first',
      delimiter: ', ',
    })).toBe('Smith, John, et al.')

    // Without name-as-sort-order — no delimiter
    expect(formatNames(names, {
      etAlMin: 2,
      etAlUseFirst: 1,
      delimiterPrecedesEtAl: 'after-inverted-name',
      delimiter: ', ',
    })).toBe('John Smith et al.')
  })

  // The delimiter follows an inverted name only (CSL): with name-as-sort-order="first", "Doe, J., S.
  // Smith and T. Williams". An institution's name is not inverted. ⛔ After any name, with three
  // or more names or before "et al.", and after an institution's
  // As citeproc-js joins them, a term in Chinese or Japanese has no spaces around it, and the
  // delimiter before "and" only where delimiter-precedes-last is "always". ⛔ "张三 和 李四",
  // "Ziggy Zither 等"
  it('puts no spaces around a term in Chinese or Japanese', () => {
    const zh = [{ family: '张', given: '三' }, { family: '李', given: '四' }, { family: '王', given: '五' }]
    const and = { and: 'text', andTerm: '和', delimiter: '、' }
    expect(formatNames(zh.slice(0, 2), and)).toBe('张三和李四')
    expect(formatNames(zh, and)).toBe('张三、李四和王五')
    expect(formatNames(zh, { ...and, delimiterPrecedesLast: 'always' })).toBe('张三、李四、和王五')
    expect(formatNames(zh.slice(0, 2), { and: 'text', andTerm: 'と' })).toBe('张三と李四')
    const etAl = { etAlMin: 3, etAlTerm: '等', delimiter: '、' }
    const four = [{ family: 'Zither', given: 'Ziggy' }, ...zh]
    expect(formatNames(four, { ...etAl, etAlUseFirst: 1 })).toBe('Ziggy Zither等')
    expect(formatNames(four, { ...etAl, etAlUseFirst: 2 })).toBe('Ziggy Zither、张三、等')
    // Korean puts spaces between words
    expect(formatNames(four, { etAlMin: 3, etAlUseFirst: 1, etAlTerm: '외' })).toBe('Ziggy Zither 외')
  })

  // As citeproc-js reads it, a given name's suffix after a comma, where the name has none: Zotero
  // has no field for one. ⛔ "John, Jr. Doe", "Doe, J. J."
  it('reads a suffix after a comma in the given name', () => {
    const jr = [{ family: 'Doe', given: 'John, Jr.' }]
    expect(formatNames(jr, {})).toBe('John Doe Jr.')
    expect(formatNames(jr, { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('Doe, J., Jr.')
    expect(formatNames([{ family: 'Doe', given: 'John,! Jr.' }], {})).toBe('John Doe, Jr.')
    expect(formatNames([{ family: 'Doe', given: 'John Paul , III' }], {})).toBe('John Paul Doe III')
    // Not where the name has a suffix, or is not to be parsed
    expect(formatNames([{ family: 'Doe', given: 'John, III', suffix: 'IV' }], {})).toBe('John, III Doe IV')
    expect(formatNames([{ family: 'Doe', given: 'John, Jr.', 'parse-names': false }], {})).toBe('John, Jr. Doe')
  })

  // As citeproc-js reads it, a family name in double quotes is as written, without them.
  // ⛔ 'Dick "Van Dyke"'
  it('takes a family name in double quotes as written, without them', () => {
    const names = [{ family: '"Van Dyke"', given: 'Dick' }]
    expect(formatNames(names, {})).toBe('Dick Van Dyke')
    expect(formatNames(names, { nameAsSortOrder: 'all' })).toBe('Van Dyke, Dick')
    expect(formatNames([{ family: '"Doe', given: 'A' }], {})).toBe('A "Doe')
  })

  it('after-inverted-name puts the delimiter after an inverted name only', () => {
    const doe = { family: 'Doe', given: 'John' }
    const roe = { family: 'Roe', given: 'Jane' }
    const poe = { family: 'Poe', given: 'Bob' }
    const opts = { and: 'text', delimiter: ', ', delimiterPrecedesLast: 'after-inverted-name', delimiterPrecedesEtAl: 'after-inverted-name' }
    const first = { ...opts, nameAsSortOrder: 'first' }
    const all = { ...opts, nameAsSortOrder: 'all' }
    expect(formatNames([doe, roe], first)).toBe('Doe, John, and Jane Roe')
    expect(formatNames([doe, roe, poe], first)).toBe('Doe, John, Jane Roe and Bob Poe')
    expect(formatNames([doe, roe, poe], all)).toBe('Doe, John, Roe, Jane, and Poe, Bob')
    expect(formatNames([doe, roe, poe], opts)).toBe('John Doe, Jane Roe and Bob Poe')
    expect(formatNames([doe, roe, poe, doe], { ...first, etAlMin: 4, etAlUseFirst: 2 })).toBe('Doe, John, Jane Roe et al.')
    expect(formatNames([doe, roe, poe, doe], { ...all, etAlMin: 4, etAlUseFirst: 2 })).toBe('Doe, John, Roe, Jane, et al.')
    expect(formatNames([{ literal: 'Acme Inc' }, { literal: 'Beta Corp' }], all)).toBe('Acme Inc and Beta Corp')
    expect(formatNames([doe, { literal: 'Beta Corp' }], all)).toBe('Doe, John, and Beta Corp')
    expect(formatNames([{ family: '王', given: '小明' }, roe], all)).toBe('王小明 and Roe, Jane')
  })

  // ── name-part formatting ────────────────────────────────────────────────

  it('applies name-part text-case="uppercase" to family names', () => {
    const names = [{ family: 'Smith', given: 'John' }]
    expect(formatNames(names, {
      nameParts: [{ name: 'family', textCase: 'uppercase' }],
    })).toBe('John SMITH')
  })

  it('applies name-part text-case to given names', () => {
    const names = [{ family: 'Smith', given: 'john andrew' }]
    expect(formatNames(names, {
      nameParts: [{ name: 'given', textCase: 'capitalize-all' }],
    })).toBe('John Andrew Smith')
  })

  it('applies name-part font-variant="small-caps" using PUA tokens', () => {
    const names = [{ family: 'Smith', given: 'John' }]
    const result = formatNames(names, {
      nameParts: [{ name: 'family', fontVariant: 'small-caps' }],
    })
    // Should contain PUA small-caps tokens around family name
    expect(result).toContain('\uE004Smith\uE005')
  })

  it('applies name-part formatting in form="short"', () => {
    const names = [{ family: 'Smith', given: 'John' }]
    expect(formatNames(names, {
      form: 'short',
      nameParts: [{ name: 'family', textCase: 'uppercase' }],
    })).toBe('SMITH')
  })
})

// A name's parts go where CSL puts them ("Name-part Order"): the suffix after the given name when
// the name is inverted, the dropping particle with the given name, and neither in the short form.
// ⛔ Both were part of the family name, where they stayed: "King Jr., M. L.", "von Humboldt,
// Alexander", "(King Jr., 2001)"; the family name-part's formatting took them with it.
// The <name> element's formatting inside its affixes, on each name and on a substitute in a name's
// place, as in citeproc-js. ⛔ "John Doe and Jane Roe"
describe('the name element\'s affixes and formatting', () => {
  const names = [{ family: 'Doe', given: 'John' }, { family: 'Roe', given: 'Jane' }]
  const format = { prefix: '[', suffix: ']', fontStyle: 'italic' }

  it('go on each name', () => {
    expect(formatNames(names, { and: 'text', andTerm: 'and', format })).toBe('[\uE000John Doe\uE001] and [\uE000Jane Roe\uE001]')
    expect(formatNames(names, { etAlMin: 2, etAlUseFirst: 1, format })).toBe('[\uE000John Doe\uE001] et al.')
  })

  // ⛔ "John Doe et al." in roman, and "John Doe et al." for an empty term
  it('leave the et-al term to the et-al element\'s formatting', () => {
    const etAl = { etAlMin: 2, etAlUseFirst: 1 }
    expect(formatNames(names, { ...etAl, etAlFormat: { fontStyle: 'italic' } })).toBe('John Doe \uE000et al.\uE001')
    expect(formatNames(names, { ...etAl, etAlTerm: '' })).toBe('John Doe')
  })

  it('go on a substitute for each name, not one for the whole list', () => {
    const prev = { names: ['John Doe', 'Jane Roe'], etAl: false }
    const each = { sub: '———', rule: 'complete-each', prev }
    expect(formatNames(names, { format, _sas: each })).toBe('[\uE000———\uE001], [\uE000———\uE001]')
    expect(formatNames(names, { format, _sas: { sub: '———', prev } })).toBe('———')
  })
})

describe('a name\'s parts', () => {
  const king = { family: 'King', given: 'Martin Luther', suffix: 'Jr.' }
  const humboldt = { family: 'Humboldt', given: 'Alexander', 'dropping-particle': 'von', suffix: 'Jr.' }
  const gogh = { family: 'Gogh', given: 'Vincent', 'non-dropping-particle': 'van', suffix: 'III' }

  it('puts the suffix after the given name, and the sort separator before it, when inverted', () => {
    expect(formatNames([king], { nameAsSortOrder: 'all' })).toBe('King, Martin Luther, Jr.')
    expect(formatNames([king], { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('King, M. L., Jr.')
    expect(formatNames([gogh], { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'never' })).toBe('van Gogh, Vincent, III')
    expect(formatNames([{ family: 'King', suffix: 'Jr.' }], { nameAsSortOrder: 'all' })).toBe('King, Jr.')
  })

  it('puts the suffix after the family name, with a comma when the name has comma-suffix', () => {
    expect(formatNames([king])).toBe('Martin Luther King Jr.')
    expect(formatNames([{ ...king, 'comma-suffix': true }])).toBe('Martin Luther King, Jr.')
    expect(formatNames([{ ...king, 'comma-suffix': true }], { nameAsSortOrder: 'all' })).toBe('King, Martin Luther, Jr.')
  })

  it('puts the dropping particle after the given name when inverted, and the non-dropping one before the family name', () => {
    expect(formatNames([humboldt])).toBe('Alexander von Humboldt Jr.')
    expect(formatNames([humboldt], { nameAsSortOrder: 'all' })).toBe('Humboldt, Alexander von, Jr.')
    expect(formatNames([{ family: 'Humboldt', 'dropping-particle': 'von' }], { nameAsSortOrder: 'all' })).toBe('Humboldt, von')
    expect(formatNames([{ family: 'Meer', given: 'Gerard', 'dropping-particle': 'van', 'non-dropping-particle': 'der' }])).toBe('Gerard van der Meer')
  })

  it('makes the short form the family name and its non-dropping particle', () => {
    expect(formatNames([gogh, humboldt, king], { form: 'short', and: 'text', andTerm: 'and' })).toBe('van Gogh, Humboldt, and King')
  })

  // The particles in a family and a given name, as Zotero writes them and citeproc-js parses them:
  // the words in lowercase at the start of the family name, at the end of the given name. Shown and
  // sorted as the style demotes them, CSL's default display-and-sort. ⛔ "van Gogh, Vincent", sorted
  // under V
  it('reads the particles in the family name and the given name', () => {
    const gogh = { family: 'van Gogh', given: 'Vincent' }
    expect(formatNames([gogh], { nameAsSortOrder: 'all' })).toBe('Gogh, Vincent van')
    expect(formatNames([gogh])).toBe('Vincent van Gogh')
    expect(formatNames([gogh], { form: 'short' })).toBe('van Gogh')
    expect(formatNames([gogh], { sortKey: true })).toBe('Gogh|van|Vincent|')
    expect(formatNames([gogh], { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'never' })).toBe('van Gogh, Vincent')
    expect(formatNames([gogh], { sortKey: true, demoteNonDroppingParticle: 'never' })).toBe('van Gogh||Vincent|')
    expect(formatNames([{ family: 'van der Vlist', given: 'Eric' }], { nameAsSortOrder: 'all' })).toBe('Vlist, Eric van der')
    expect(formatNames([{ family: 'Humboldt', given: 'Alexander von' }], { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('Humboldt, A. von')
    expect(formatNames([{ family: 'Humboldt', given: 'Alexander von' }], { sortKey: true })).toBe('Humboldt|von|Alexander|')
    // After an apostrophe or a hyphen, no space, but one written after it is kept
    expect(formatNames([{ family: "d'Alembert", given: 'Jean' }], { nameAsSortOrder: 'all' })).toBe('Alembert, Jean d’')
    expect(formatNames([{ family: "d'Alembert", given: 'Jean' }])).toBe('Jean d’Alembert')
    expect(formatNames([{ family: "d' Alembert", given: 'Jean' }])).toBe('Jean d’ Alembert')
    expect(formatNames([{ family: "d' Alembert", given: 'Jean' }], { nameAsSortOrder: 'all' })).toBe('Alembert, Jean d’')
    expect(formatNames([{ family: "'t Hooft", given: 'Gerard' }], { sortKey: true })).toBe('Hooft|t|Gerard|')
    expect(formatNames([{ family: 'al-Farabi', given: 'Abu Nasr' }], { sortKey: true })).toBe('Farabi|al-|Abu Nasr|')
  })

  // Not in a name with no given name, or a particle of its own, or "parse-names": false, nor a
  // word in capitals: "Van Dyke" is a family name
  it('reads no particles where the name says how it is written', () => {
    expect(formatNames([{ family: 'van Gogh' }], { nameAsSortOrder: 'all' })).toBe('van Gogh')
    expect(formatNames([{ family: 'van Gogh', given: 'Vincent', 'parse-names': false }], { nameAsSortOrder: 'all' })).toBe('van Gogh, Vincent')
    expect(formatNames([{ family: '"van Gogh"', given: 'Vincent' }], { nameAsSortOrder: 'all' })).toBe('van Gogh, Vincent')
    expect(formatNames([{ family: 'van Gogh', given: 'Vincent', 'non-dropping-particle': 'de' }], { nameAsSortOrder: 'all' })).toBe('van Gogh, Vincent de')
    expect(formatNames([{ family: 'Van Dyke', given: 'Dick' }], { nameAsSortOrder: 'all' })).toBe('Van Dyke, Dick')
    expect(formatNames([{ family: "O'Brien", given: 'Pat' }], { nameAsSortOrder: 'all' })).toBe('O’Brien, Pat')
    expect(formatNames([{ family: 'Humboldt', given: 'Alexander von', 'dropping-particle': 'de' }], { nameAsSortOrder: 'all' })).toBe('Humboldt, Alexander von de')
  })

  // A name's markup, as citeproc-js reads it: the CSL test suite's institution, and its bold family
  // and given names. A given name that is initialized has its initials without it.
  // ⛔ Its tags printed: "Center <sup>for</sup> History", "&lt;sup&gt;" in HTML, and "<b>John</b>" stayed whole
  it('reads the markup in each part, but in the initials of a given name', () => {
    const center = formatNames([{ family: 'Center <sup>for</sup> History <sub>and</sub> New Media', given: '', isInstitution: 1 }])
    expect(stripFormatting(center)).toBe('Center for History and New Media')
    expect(toHtml(center)).toBe('Center <sup>for</sup> History <sub>and</sub> New Media')
    expect(toHtml(formatNames([{ literal: '<i>Nature</i> Editors' }]))).toBe('<i>Nature</i> Editors')
    const doe = { family: '<b>Doe</b>', given: '<b>John</b> Quiggly' }
    expect(toHtml(formatNames([doe], { nameAsSortOrder: 'all' }))).toBe('<b>Doe</b>, <b>John</b> Quiggly')
    expect(toHtml(formatNames([doe], { nameAsSortOrder: 'all', initializeWith: '. ' }))).toBe('<b>Doe</b>, J. Q.')
    expect(toHtml(formatNames([{ ...doe, given: '<b>John</b>-Quiggly' }], { nameAsSortOrder: 'all', initializeWith: '. ' }))).toBe('<b>Doe</b>, J.-Q.')
    // A nocase span is not kept, and a "<" that is no tag stays text
    expect(formatNames([{ family: '<span class="nocase">de</span> Gaulle', given: 'Charles' }])).toBe('Charles de Gaulle')
    expect(formatNames([{ literal: 'A<B Corp' }])).toBe('A<B Corp')
  })

  // A name's quotes and apostrophes, as a value's (readQuotes) and as citeproc-js reads them: a
  // curly apostrophe, a nickname's quotes in the quotation tokens the style sets in its locale's
  // quotes. ⛔ "O'Brien" beside a publisher's "O’Reilly"
  it('reads the quotes and the apostrophes in each part', () => {
    expect(formatNames([{ family: "O'Brien", given: 'Pat' }, { literal: "McDonald's" }], { and: 'text', andTerm: 'and' })).toBe('Pat O’Brien and McDonald’s')
    const jack = formatNames([{ family: 'Doe', given: 'John "Jack"' }], { nameAsSortOrder: 'all', initializeWith: '. ' })
    expect(jack).toBe('Doe, J. \uE00EJack\uE00F')
    expect(stripFormatting(jack)).toBe('Doe, J. “Jack”')
    expect(formatNames([{ family: 'Doe', given: 'John "Jack"' }], { sortKey: true })).toBe('Doe||John Jack|')
    // A family name in double quotes is taken as written, without them
    expect(formatNames([{ family: '"Van Dyke"', given: 'Dick' }], { nameAsSortOrder: 'all' })).toBe('Van Dyke, Dick')
  })

  it('joins a particle that ends in an apostrophe or a hyphen with no space, but Italian de\'', () => {
    const alembert = { family: 'Alembert', given: 'Jean', 'non-dropping-particle': 'd\u2019' }
    expect(formatNames([alembert])).toBe('Jean d\u2019Alembert')
    expect(formatNames([alembert], { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'never' })).toBe('d\u2019Alembert, Jean')
    expect(formatNames([{ family: 'One', given: 'Alan', 'non-dropping-particle': 'al-' }], { form: 'short' })).toBe('al-One')
    expect(formatNames([{ family: 'Urbino', given: 'Raffaello', 'dropping-particle': "d'" }])).toBe('Raffaello d’Urbino')
    expect(formatNames([{ family: 'Medici', given: 'Lorenzo', 'non-dropping-particle': "de'" }])).toBe('Lorenzo de’ Medici')
  })

  it('writes a name in a script that puts the family name first that way, with no space', () => {
    const mao = { family: '毛', given: '泽东' }
    expect(formatNames([mao])).toBe('毛泽东')
    expect(formatNames([mao], { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('毛泽东')
    expect(formatNames([mao], { form: 'short' })).toBe('毛')
    // ⛔ "泽东 毛", and "毛, 泽." with initials
  })

  it('writes a given name alone whole, with nothing before it', () => {
    expect(formatNames([{ given: 'Plato' }], { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('Plato')
    // ⛔ ", P."
  })

  // The family name-part's formatting covers the non-dropping particle; the given's, the dropping
  // particle; nothing formats the suffix. A literal name takes the family's.
  it('formats each part with its own name-part, and not the suffix', () => {
    const upper = { nameParts: [{ name: 'family', textCase: 'uppercase' }] }
    expect(formatNames([{ family: 'Doe', given: 'John', 'dropping-particle': 'de', 'non-dropping-particle': 'la' }], { ...upper, nameAsSortOrder: 'all', demoteNonDroppingParticle: 'never' })).toBe('LA DOE, John de')
    expect(formatNames([king], { ...upper, nameAsSortOrder: 'all' })).toBe('KING, Martin Luther, Jr.')
    expect(formatNames([{ literal: 'World Health Organization' }], upper)).toBe('WORLD HEALTH ORGANIZATION')
    // ⛔ "DE LA DOE, John", "KING JR., Martin Luther", "World Health Organization"
  })

  // demote-non-dropping-particle "display-and-sort", CSL's default, puts an inverted name's
  // non-dropping particle after its given name and dropping particle, with the family's formatting
  // and within the given's affixes; "never" and "sort-only" keep it before the family name. Neither
  // touches the long and short forms. ⛔ It was never read: every style displayed as "never".
  it('demotes the non-dropping particle of an inverted name as demote-non-dropping-particle says', () => {
    expect(formatNames([gogh], { nameAsSortOrder: 'all' })).toBe('Gogh, Vincent van, III')
    expect(formatNames([gogh], { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'display-and-sort' })).toBe('Gogh, Vincent van, III')
    expect(formatNames([gogh], { nameAsSortOrder: 'all', demoteNonDroppingParticle: 'sort-only' })).toBe('van Gogh, Vincent, III')
    expect(formatNames([gogh])).toBe('Vincent van Gogh III')
    expect(formatNames([gogh], { form: 'short' })).toBe('van Gogh')
    expect(formatNames([{ family: 'Martinière', given: 'Gérard', 'dropping-particle': 'de', 'non-dropping-particle': 'la' }], { nameAsSortOrder: 'all', initializeWith: '. ' })).toBe('Martinière, G. de la')
    expect(formatNames([{ family: 'Gogh', 'non-dropping-particle': 'van' }], { nameAsSortOrder: 'all' })).toBe('Gogh, van')
    const nameParts = [{ name: 'family', textCase: 'uppercase', prefix: '(', suffix: ')' }, { name: 'given', prefix: '[', suffix: ']' }]
    expect(formatNames([gogh], { nameAsSortOrder: 'all', nameParts })).toBe('(GOGH), [Vincent VAN], III')
  })

  // A name-part's affixes enclose its part: the family's, the particles before it and, when the
  // name is not inverted, the suffix; the given's, the particles after it when it is.
  it('puts each name-part\'s affixes around its part', () => {
    const nameParts = [{ name: 'family', prefix: '[', suffix: ']' }, { name: 'given', prefix: '<', suffix: '>' }]
    expect(formatNames([humboldt], { nameParts })).toBe('<Alexander> [von Humboldt Jr.]')
    expect(formatNames([humboldt], { nameParts, nameAsSortOrder: 'all' })).toBe('[Humboldt], <Alexander von>, Jr.')
    expect(formatNames([{ family: 'Doe', given: 'John' }], { nameParts: [{ name: 'given', suffix: '\u00a0' }] })).toBe('John\u00a0Doe')
    // ⛔ They were not printed: "Alexander von Humboldt Jr."
  })
})

// Initials as citeproc-js makes them (CSL suite name_Initials*, name_CeltsAndToffs*, name_SplitInitials)
describe('initials', () => {
  const name = (given, cfg, extra = {}) => formatNames([{ family: 'Doe', given, ...extra }], { nameAsSortOrder: 'all', ...cfg })

  // Each initial, then initialize-with; the space at the end dropped. ⛔ "Doe, J. A." with "."
  it('follows each initial with initialize-with', () => {
    expect(name('John Andrew', { initializeWith: '.' })).toBe('Doe, J.A.')
    expect(name('John Andrew', { initializeWith: '. ' })).toBe('Doe, J. A.')
    expect(name('John Andrew', { initializeWith: '' })).toBe('Doe, JA')
  })

  // A hyphen stays, unless the style's initialize-with-hyphen is "false". ⛔ "Doe, J-P" with "false"
  it('keeps a hyphen between initials, unless initialize-with-hyphen is false', () => {
    expect(name('Jean-Paul', { initializeWith: '' })).toBe('Doe, J-P')
    expect(name('Jean-Paul', { initializeWith: '', initializeWithHyphen: false })).toBe('Doe, JP')
  })

  // Initials written together are initials apart; an abbreviation stays whole; a word in capitals is
  // its first letter; a word in lowercase stays. ⛔ "Doe, P. A.", "Doe, P.", "Doe, M.", "Doe, J. D."
  it('reads initials, abbreviations and words in capitals as citeproc-js does', () => {
    expect(name('Peter A.B.', { initializeWith: '. ' })).toBe('Doe, P. A. B.')
    expect(name('Ph.M.E.', { initializeWith: '. ' })).toBe('Doe, Ph. M. E.')
    expect(name('ME.', { initializeWith: '.' })).toBe('Doe, ME.')
    expect(name('ME', { initializeWith: '.' })).toBe('Doe, M.')
    expect(name('John de', { initializeWith: '. ' })).toBe('Doe, J. de')
  })

  // CSL: with initialize="false", initialize-with still follows the initials in the full name.
  // ⛔ "Doe, James T", "Doe, J R R"
  it('adds initialize-with to the initials of a name it does not initialize', () => {
    expect(name('James T', { initialize: false, initializeWith: '. ' })).toBe('Doe, James T.')
    expect(name('J R R', { initialize: false, initializeWith: '.' })).toBe('Doe, J.R.R.')
  })

  // A suffix's abbreviation takes initialize-with, as in citeproc-js: Vancouver's "King ML Jr".
  // ⛔ "Doe, ML, Jr."
  it('gives a suffix\'s abbreviation initialize-with', () => {
    expect(name('Martin Luther', { initializeWith: '' }, { suffix: 'Jr.' })).toBe('Doe, ML, Jr')
    expect(name('Martin Luther', { initializeWith: '. ' }, { suffix: 'Jr.' })).toBe('Doe, M. L., Jr.')
  })
})

describe('a name list as a sort key', () => {
  const gogh = { family: 'Gogh', given: 'Vincent', 'non-dropping-particle': 'van', suffix: 'III' }
  const humboldt = { family: 'Humboldt', given: 'Alexander', 'dropping-particle': 'von' }

  // CSL, "Name-part Order": the family name, the particles, the given name, the suffix, each apart.
  // With the non-dropping particle demoted (CSL's default), the family name alone comes first.
  it('has each name\'s parts apart, in the order they sort in', () => {
    expect(formatNames([gogh, humboldt], { sortKey: true })).toBe('Gogh|van|Vincent|III|Humboldt|von|Alexander|')
    expect(formatNames([gogh, humboldt], { sortKey: true, demoteNonDroppingParticle: 'never' })).toBe('van Gogh||Vincent|III|Humboldt|von|Alexander|')
    expect(formatNames([gogh], { sortKey: true, form: 'short' })).toBe('Gogh|van||')
    expect(formatNames([{ family: 'Smith', given: 'John Andrew' }], { sortKey: true, initializeWith: '. ' })).toBe('Smith||J. A.|')
  })

  // A particle sorts without its apostrophe, a word of its own, as citeproc-js sorts it
  it('sorts a particle without its apostrophe', () => {
    expect(formatNames([{ family: 'Wander', given: 'William', 'non-dropping-particle': 'd\u2019' }], { sortKey: true, demoteNonDroppingParticle: 'never' })).toBe('d Wander||William|')
  })

  // CSL: a sort key has no "and" and no et-al term
  it('has the names et-al leaves, without "and" or "et al."', () => {
    const names = [{ family: 'Smith', given: 'Jo' }, { family: 'Doe', given: 'Al' }, { family: 'Roe', given: 'Bo' }]
    expect(formatNames(names, { sortKey: true, and: 'text', andTerm: 'and' })).toBe('Smith||Jo||Doe||Al||Roe||Bo|')
    expect(formatNames(names, { sortKey: true, etAlMin: 3, etAlUseFirst: 1 })).toBe('Smith||Jo|')
  })

  // A literal name as it is written, an article included, and a name with no family name by its
  // given name: so citeproc-js sorts them, "The Lancet" under T and "Madonna" under M
  it('sorts a literal name as written and a name with only a given name by it', () => {
    expect(formatNames([{ literal: 'The Lancet' }, { given: 'Madonna' }], { sortKey: true })).toBe('The Lancet||||Madonna|||')
  })

  // A name's markup is not in its sort key
  it('sorts a name without its markup', () => {
    expect(formatNames([{ family: '<b>Doe</b>', given: '<i>John</i>' }, { literal: 'Center <sup>for</sup> Media' }], { sortKey: true })).toBe('Doe||John||Center for Media|||')
  })
})

// The first names each bibliography entry renders, in order, as the registry gives them a record
describe('subsequentAuthor', () => {
  const run = (rule, entries) => {
    let prev = null
    return entries.map(([names, etAl]) => {
      const sas = { sub: '—', rule, prev }
      const out = subsequentAuthor(sas, names, etAl)
      prev = { names: sas.names, etAl: sas.etAl }
      return out
    })
  }
  const entries = [[['A', 'B']], [['A', 'B']], [['A', 'C']], [['A']], [['B']]]

  it('replaces the whole list when all its names match (complete-all, the default)', () => {
    expect(run(undefined, entries)).toEqual([['A', 'B'], '—', ['A', 'C'], ['A'], ['B']])
  })

  it('replaces each name when all match (complete-each)', () => {
    expect(run('complete-each', entries)).toEqual([['A', 'B'], ['—', '—'], ['A', 'C'], ['A'], ['B']])
  })

  it('replaces each name that matches, from the first (partial-each), or the first (partial-first)', () => {
    expect(run('partial-each', entries)).toEqual([['A', 'B'], ['—', '—'], ['—', 'C'], ['—'], ['B']])
    expect(run('partial-first', entries)).toEqual([['A', 'B'], ['—', 'B'], ['—', 'C'], ['—'], ['B']])
  })

  // "A, et al." is not "A": the same names rendered, and both or neither with et al.
  it('matches names that end in et al. with names that do', () => {
    expect(run(undefined, [[['A']], [['A'], true], [['A'], true]])).toEqual([['A'], ['A'], '—'])
  })

  // What a <substitute> rendered, a title, is one name
  it('takes a string as one name', () => {
    expect(run(undefined, [['Book X'], ['Book X'], [['Book X']]])).toEqual(['Book X', '—', '—'])
    expect(run('partial-each', [['Book X'], ['Book X']])).toEqual(['Book X', '—'])
  })

  // Once, in the first names that render
  it('records the names for the entry after, once', () => {
    const sas = { sub: '—', prev: { names: ['C'], etAl: false } }
    expect(subsequentAuthor(sas, [])).toEqual([])
    expect(subsequentAuthor(sas, '')).toBe('')
    expect(subsequentAuthor(sas, [''])).toEqual([''])
    expect(sas.done).toBe(undefined)
    subsequentAuthor(sas, ['A', 'B'], true)
    expect(sas).toEqual({ sub: '—', prev: { names: ['C'], etAl: false }, done: true, names: ['A', 'B'], etAl: true })
    expect(subsequentAuthor(sas, ['C'])).toEqual(['C'])
    expect(sas.names).toEqual(['A', 'B'])
    expect(subsequentAuthor(undefined, ['C'])).toEqual(['C'])
  })
})
