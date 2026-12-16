import { describe, it, expect } from 'vitest'
import { parseBibtex, convertLatex } from '../src/index.js'
import { exportBibtex } from '../src/index.js'

// ── LaTeX conversion ────────────────────────────────────────────────────────

describe('convertLatex', () => {
  it('converts common accented characters', () => {
    expect(convertLatex('\\"a')).toBe('ä')
    expect(convertLatex("\\'e")).toBe('é')
    expect(convertLatex('\\`o')).toBe('ò')
    expect(convertLatex('\\^u')).toBe('û')
    expect(convertLatex('\\~n')).toBe('ñ')
  })

  it('converts braced accent forms', () => {
    expect(convertLatex('\\"{a}')).toBe('ä')
    expect(convertLatex("\\'{e}")).toBe('é')
    expect(convertLatex('\\v{c}')).toBe('č')
    expect(convertLatex('\\c{c}')).toBe('ç')
    expect(convertLatex('\\H{o}')).toBe('ő')
  })

  it('converts named commands', () => {
    expect(convertLatex('\\ss')).toBe('ß')
    expect(convertLatex('\\o')).toBe('ø')
    expect(convertLatex('\\ae')).toBe('æ')
    expect(convertLatex('\\l')).toBe('ł')
    expect(convertLatex('\\aa')).toBe('å')
  })

  it('handles symbol escapes', () => {
    expect(convertLatex('\\&')).toBe('&')
    expect(convertLatex('\\%')).toBe('%')
    expect(convertLatex('\\#')).toBe('#')
    expect(convertLatex('\\_')).toBe('_')
  })

  it('removes braces from protected text', () => {
    expect(convertLatex('{DNA}')).toBe('DNA')
    expect(convertLatex('A study of {DNA} in the {USA}')).toBe('A study of DNA in the USA')
  })

  it('strips formatting commands', () => {
    expect(convertLatex('\\emph{important}')).toBe('important')
    expect(convertLatex('\\textit{italic}')).toBe('italic')
    expect(convertLatex('\\textbf{bold}')).toBe('bold')
  })

  it('converts tilde to non-breaking space', () => {
    expect(convertLatex('J.~Smith')).toBe('J.\u00A0Smith')
  })

  it('handles empty/null input', () => {
    expect(convertLatex('')).toBe('')
    expect(convertLatex(null)).toBe(null)
  })
})

// ── BibTeX parsing ──────────────────────────────────────────────────────────

describe('parseBibtex', () => {
  it('parses a simple article entry', () => {
    const bib = `@article{smith2024,
      author = {Smith, John and Jones, Jane},
      title = {A Study of Citations},
      journal = {Journal of Examples},
      year = {2024},
      volume = {12},
      number = {3},
      pages = {45--67},
      doi = {10.1234/example}
    }`
    const items = parseBibtex(bib)
    expect(items).toHaveLength(1)
    const item = items[0]
    expect(item.id).toBe('smith2024')
    expect(item.type).toBe('article-journal')
    expect(item.title).toBe('A Study of Citations')
    expect(item['container-title']).toBe('Journal of Examples')
    expect(item.volume).toBe('12')
    expect(item.issue).toBe('3')
    expect(item.page).toBe('45–67')
    expect(item.DOI).toBe('10.1234/example')
    expect(item.issued).toEqual({ 'date-parts': [[2024]] })
    expect(item.author).toHaveLength(2)
    expect(item.author[0]).toEqual({ family: 'Smith', given: 'John' })
    expect(item.author[1]).toEqual({ family: 'Jones', given: 'Jane' })
  })

  it('parses a book entry', () => {
    const bib = `@book{knuth1997,
      author = {Knuth, Donald E.},
      title = {The Art of Computer Programming},
      publisher = {Addison-Wesley},
      year = {1997},
      edition = {3rd},
      address = {Reading, MA}
    }`
    const items = parseBibtex(bib)
    expect(items[0].type).toBe('book')
    expect(items[0].publisher).toBe('Addison-Wesley')
    expect(items[0].edition).toBe('3rd')
    expect(items[0]['publisher-place']).toBe('Reading, MA')
  })

  it('parses inproceedings', () => {
    const bib = `@inproceedings{doe2023,
      author = {Doe, Jane},
      title = {Machine Learning in Practice},
      booktitle = {Proceedings of ICML 2023},
      year = {2023},
      pages = {100--110}
    }`
    const items = parseBibtex(bib)
    expect(items[0].type).toBe('paper-conference')
    expect(items[0]['container-title']).toBe('Proceedings of ICML 2023')
  })

  it('parses thesis types with genre', () => {
    const phd = `@phdthesis{lee2022,
      author = {Lee, Alice},
      title = {Novel Approaches},
      school = {MIT},
      year = {2022}
    }`
    const items = parseBibtex(phd)
    expect(items[0].type).toBe('thesis')
    expect(items[0].genre).toBe('PhD thesis')
    expect(items[0].publisher).toBe('MIT')
  })

  it('handles @string abbreviations', () => {
    const bib = `@string{jex = {Journal of Examples}}
    @article{smith2024,
      author = {Smith, John},
      title = {Test},
      journal = jex,
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0]['container-title']).toBe('Journal of Examples')
  })

  it('handles # concatenation', () => {
    const bib = `@string{j = {Journal}}
    @article{test,
      title = {A} # { Study},
      journal = j # { of Examples},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].title).toBe('A Study')
    expect(items[0]['container-title']).toBe('Journal of Examples')
  })

  it('handles quoted string values', () => {
    const bib = `@article{test,
      title = "A Study of Citations",
      year = "2024"
    }`
    const items = parseBibtex(bib)
    expect(items[0].title).toBe('A Study of Citations')
  })

  it('handles month abbreviations', () => {
    const bib = `@article{test,
      title = {Test},
      year = {2024},
      month = mar
    }`
    const items = parseBibtex(bib)
    expect(items[0].issued).toEqual({ 'date-parts': [[2024, 3]] })
  })

  it('handles numeric month values', () => {
    const bib = `@article{test,
      title = {Test},
      year = {2024},
      month = {6}
    }`
    const items = parseBibtex(bib)
    expect(items[0].issued).toEqual({ 'date-parts': [[2024, 6]] })
  })

  it('converts LaTeX accents in fields', () => {
    const bib = `@article{muller2024,
      author = {M\\"{u}ller, Hans},
      title = {Die Stra\\ss{}e nach Berlin},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].author[0].family).toBe('Müller')
    expect(items[0].title).toBe('Die Straße nach Berlin')
  })

  it('handles protected text in braces', () => {
    const bib = `@article{test,
      title = {A Study of {DNA} and {RNA}},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].title).toBe('A Study of DNA and RNA')
  })

  it('parses multiple entries', () => {
    const bib = `@article{a, title={First}, year={2024}}
    @book{b, title={Second}, year={2023}}
    @misc{c, title={Third}, year={2022}}`
    const items = parseBibtex(bib)
    expect(items).toHaveLength(3)
    expect(items[0].type).toBe('article-journal')
    expect(items[1].type).toBe('book')
    expect(items[2].type).toBe('article')
  })

  it('skips @comment and @preamble', () => {
    const bib = `@comment{This is a comment}
    @preamble{"Some preamble"}
    @article{test, title={Real Entry}, year={2024}}`
    const items = parseBibtex(bib)
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Real Entry')
  })

  it('handles corporate authors in braces', () => {
    const bib = `@article{who2024,
      author = {{World Health Organization}},
      title = {Health Report},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].author[0]).toEqual({ literal: 'World Health Organization' })
  })

  it('handles name particles (von, de)', () => {
    const bib = `@article{beethoven,
      author = {van Beethoven, Ludwig},
      title = {Symphony},
      year = {1800}
    }`
    const items = parseBibtex(bib)
    expect(items[0].author[0]).toEqual({
      family: 'Beethoven',
      given: 'Ludwig',
      'non-dropping-particle': 'van',
    })
  })

  it('handles name suffixes (Jr., III)', () => {
    const bib = `@article{king,
      author = {King, Jr., Martin Luther},
      title = {Letter},
      year = {1963}
    }`
    const items = parseBibtex(bib)
    expect(items[0].author[0]).toEqual({
      family: 'King',
      given: 'Martin Luther',
      suffix: 'Jr.',
    })
  })

  it('handles empty input', () => {
    expect(parseBibtex('')).toEqual([])
    expect(parseBibtex(null)).toEqual([])
  })

  it('handles howpublished URL', () => {
    const bib = `@misc{web,
      title = {A Website},
      howpublished = {https://example.com},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].URL).toBe('https://example.com')
  })

  it('handles nested braces', () => {
    const bib = `@article{test,
      title = {Outer {Inner {Deep} text} end},
      year = {2024}
    }`
    const items = parseBibtex(bib)
    expect(items[0].title).toBe('Outer Inner Deep text end')
  })

  it('parses entries with parentheses delimiters', () => {
    const bib = `@article(smith2024,
      title = {Parentheses},
      year = {2024}
    )`
    const items = parseBibtex(bib)
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Parentheses')
  })

  // biblatex's fields, as Zotero, Better BibTeX and JabRef write them. ⛔ An entry dated by its
  // date alone had no date, and one with a journaltitle no journal; a short title, a journal's
  // abbreviation, an access date and a location were dropped
  it('reads biblatex fields: journaltitle, date, urldate, location, shorttitle, shortjournal', () => {
    const [article, range, both] = parseBibtex(`@article{key,
      title = {A Long Title: With a Subtitle},
      shorttitle = {A Long Title},
      journaltitle = {Journal of Things},
      shortjournal = {J. Things},
      date = {2024-05-12},
      urldate = {2025-01-15T09:12:33},
      location = {Berlin}
    }
    @book{range, title = {T}, date = {2020/2021}}
    @online{both, title = {T}, date = {2024-05}, year = {2023}}`)
    expect(article['title-short']).toBe('A Long Title')
    expect(article['container-title']).toBe('Journal of Things')
    expect(article['container-title-short']).toBe('J. Things')
    expect(article.issued).toEqual({ 'date-parts': [[2024, 5, 12]] })
    expect(article.accessed).toEqual({ 'date-parts': [[2025, 1, 15]] })
    expect(article['publisher-place']).toBe('Berlin')
    expect(range.issued).toEqual({ 'date-parts': [[2020], [2021]] })
    // biblatex's date over BibTeX's year, as Biber reads them
    expect(both.issued).toEqual({ 'date-parts': [[2024, 5]] })
  })

  // Biber sets the year, the month and the day from the date, over BibTeX's year and month (its
  // tests L11 and L12), and the month fills in a date given as a year alone. ⛔ The year and the
  // month came first: year = {2019} and date = {2019-06-14} was 2019
  it("reads biblatex's date over BibTeX's year and month", () => {
    const [both, l11, l12, yearOnly, legacy, notADate, reprint] = parseBibtex(`
    @article{both, title = {T}, year = {2019}, date = {2019-06-14}}
    @book{L11, title = {T}, date = {1996-01-01}, year = {1998}}
    @article{L12, title = {T}, date = {1996-01-01}, month = {02}}
    @article{yearOnly, title = {T}, date = {2019}, month = jun}
    @article{legacy, title = {T}, year = {2019}, month = jun}
    @article{notADate, title = {T}, date = {forthcoming}, year = {2020}}
    @article{reprint, title = {T}, date = {2019 (reprint)}, year = {2020}}`)
    expect(both.issued).toEqual({ 'date-parts': [[2019, 6, 14]] })
    expect(l11.issued).toEqual({ 'date-parts': [[1996, 1, 1]] })
    expect(l12.issued).toEqual({ 'date-parts': [[1996, 1, 1]] })
    expect(yearOnly.issued).toEqual({ 'date-parts': [[2019, 6]] })
    expect(legacy.issued).toEqual({ 'date-parts': [[2019, 6]] })
    // A date Biber cannot read is ignored, and the year stands
    expect(notADate.issued).toEqual({ 'date-parts': [[2020]] })
    expect(reprint.issued).toEqual({ 'date-parts': [[2020]] })
    // BibTeX's year is a number as written, with no year 0: Biber gives it no era and biblatex prints
    // it as written, where a date's years are astronomical. year = {-43} is 43 BC, date = {-0043} 44 BC
    const [bc] = parseBibtex('@article{bc, title = {T}, year = {-43}}')
    expect(bc.issued).toEqual({ 'date-parts': [[-43]] })
  })

  // ISO 8601-2 with what EDTF adds, as Biber reads it (its tests' dates). ⛔ "199X" was the year 199,
  // "-0043" 43 BC and "0000" the year 0; "1996/.." was 1996, with no dash; "1034~" and "1565?" were
  // not approximate; "2002-32" was the month 32, which renders nothing; "/2004" and "Y17000002" were
  // no date, and "1996-13-01" a date
  it('reads the dates biblatex reads', () => {
    const date = (value) => parseBibtex(`@article{k, title = {T}, date = {${value}}}`)[0].issued
    // A time after the date is left out
    expect(date('2016-01-19T14:20:00.000Z')).toEqual({ 'date-parts': [[2016, 1, 19]] })
    expect(date('1995-03-30/1995-04-05')).toEqual({ 'date-parts': [[1995, 3, 30], [1995, 4, 5]] })
    // A range with no end, "1996–"; one with no start, its end alone
    expect(date('1996-01-01/..')).toEqual({ 'date-parts': [[1996, 1, 1], [0]] })
    expect(date('1034/')).toEqual({ 'date-parts': [[1034], [0]] })
    expect(date('../2004-01-01')).toEqual({ 'date-parts': [[2004, 1, 1]] })
    expect(date('/2004-01-01')).toEqual({ 'date-parts': [[2004, 1, 1]] })
    // Approximate, uncertain
    expect(date('1034~')).toEqual({ 'date-parts': [[1034]], circa: true })
    expect(date('1565?')).toEqual({ 'date-parts': [[1565]], circa: true })
    expect(date('1487~/1490')).toEqual({ 'date-parts': [[1487], [1490]], circa: true })
    // Seasons as CSL's months 13 to 16, a hemisphere's too; a quarter, the year
    expect(date('2003-21')).toEqual({ 'date-parts': [[2003, 13]] })
    expect(date('2002-23')).toEqual({ 'date-parts': [[2002, 15]] })
    expect(date('2002-32')).toEqual({ 'date-parts': [[2002, 16]] })
    expect(date('2002-33')).toEqual({ 'date-parts': [[2002]] })
    // A decade, a century; an unspecified month or day, the parts given
    expect(date('199X')).toEqual({ 'date-parts': [[1990], [1999]] })
    expect(date('19XX')).toEqual({ 'date-parts': [[1900], [1999]] })
    expect(date('1999-XX')).toEqual({ 'date-parts': [[1999]] })
    expect(date('1999-01-XX')).toEqual({ 'date-parts': [[1999, 1]] })
    // ISO 8601's year 0 is 1 BC: -0043 is 44 BC, CSL-JSON's -44, as biblatex prints it
    expect(date('-0043-03-15')).toEqual({ 'date-parts': [[-44, 3, 15]] })
    expect(date('0000')).toEqual({ 'date-parts': [[-1]] })
    expect(date('0250-03-02')).toEqual({ 'date-parts': [[250, 3, 2]] })
    expect(date('Y17000002')).toEqual({ 'date-parts': [[17000002]] })
    // A month or a day out of its range is no date
    expect(date('1996-13-01')).toBeUndefined()
    expect(date('1996-10-35')).toBeUndefined()
  })

  // ⛔ origdate and eventdate were dropped
  it("reads biblatex's other dates: urldate, origdate, eventdate", () => {
    const [item] = parseBibtex(`@inproceedings{k, title = {T}, date = {2019},
      urldate = {2025-01-15T09:12:33}, origdate = {1951}, eventdate = {2018-06-11/2018-06-14}}`)
    expect(item.accessed).toEqual({ 'date-parts': [[2025, 1, 15]] })
    expect(item['original-date']).toEqual({ 'date-parts': [[1951]] })
    expect(item['event-date']).toEqual({ 'date-parts': [[2018, 6, 11], [2018, 6, 14]] })
  })

  // A language biblatex names as babel does, as a code: a style title-cases English items only, and
  // "american" as written is not English. ⛔ langid dropped, "american" and "langgerman" as written
  it('reads the language as a code, from language or langid', () => {
    const items = parseBibtex(`@book{a, title = {T}, language = {english}}
    @book{b, title = {T}, langid = {american}}
    @book{c, title = {T}, language = {British}}
    @book{d, title = {T}, language = {langgerman}}
    @book{e, title = {T}, language = {french}, langid = {english}}
    @book{f, title = {T}, language = {pt-BR}}
    @book{g, title = {T}, language = {Klingon}}
    @book{h, title = {T}}`)
    expect(items.map((item) => item.language)).toEqual(['en', 'en-US', 'en-GB', 'de', 'fr', 'pt-BR', 'Klingon', undefined])
  })
})

// ── BibTeX serialization ────────────────────────────────────────────────────

describe('exportBibtex', () => {
  it('serializes a basic article', () => {
    const items = [{
      id: 'smith2024',
      type: 'article-journal',
      title: 'A Study',
      author: [{ family: 'Smith', given: 'John' }],
      'container-title': 'Journal of Examples',
      issued: { 'date-parts': [[2024, 3]] },
      volume: '12',
      issue: '3',
      page: '45–67',
      DOI: '10.1234/example',
    }]
    const bib = exportBibtex(items)
    expect(bib).toContain('@article{smith2024,')
    expect(bib).toContain('author = {Smith, John}')
    expect(bib).toContain('title = {A Study}')
    expect(bib).toContain('journal = {Journal of Examples}')
    expect(bib).toContain('year = {2024}')
    expect(bib).toContain('month = mar')
    expect(bib).toContain('pages = {45--67}')
    expect(bib).toContain('doi = {10.1234/example}')
  })

  it('serializes multiple authors', () => {
    const items = [{
      id: 'test',
      type: 'article-journal',
      author: [
        { family: 'Smith', given: 'John' },
        { family: 'Jones', given: 'Jane' },
      ],
    }]
    const bib = exportBibtex(items)
    expect(bib).toContain('author = {Smith, John and Jones, Jane}')
  })

  it('serializes corporate authors', () => {
    const items = [{
      id: 'who',
      type: 'article-journal',
      author: [{ literal: 'World Health Organization' }],
    }]
    const bib = exportBibtex(items)
    expect(bib).toContain('author = {{World Health Organization}}')
  })

  it('serializes thesis with genre', () => {
    const items = [{
      id: 'thesis',
      type: 'thesis',
      genre: "Master's thesis",
      title: 'My Thesis',
    }]
    const bib = exportBibtex(items)
    expect(bib).toContain('@mastersthesis{thesis,')
  })

  it('serializes name particles', () => {
    const items = [{
      id: 'test',
      type: 'article-journal',
      author: [{ family: 'Beethoven', given: 'Ludwig', 'non-dropping-particle': 'van' }],
    }]
    const bib = exportBibtex(items)
    expect(bib).toContain('author = {van Beethoven, Ludwig}')
  })

  it('handles empty input', () => {
    expect(exportBibtex([])).toBe('')
    expect(exportBibtex(null)).toBe('')
  })

  // ⛔ They were dropped
  it('serializes a short title, a journal abbreviation and an access date', () => {
    const out = exportBibtex([{
      id: 'k', type: 'article-journal', title: 'A Long Title: With a Subtitle', 'title-short': 'A Long Title',
      'container-title': 'Journal of Things', 'container-title-short': 'J. Things', accessed: { 'date-parts': [[2025, 1, 5]] },
    }])
    expect(out).toContain('shorttitle = {A Long Title}')
    expect(out).toContain('shortjournal = {J. Things}')
    expect(out).toContain('urldate = {2025-01-05}')
    const [item] = parseBibtex(out)
    expect(item['title-short']).toBe('A Long Title')
    expect(item['container-title-short']).toBe('J. Things')
    expect(item.accessed).toEqual({ 'date-parts': [[2025, 1, 5]] })
  })

  // A date with more than a year and a month also as biblatex's date, which Biber reads over them
  // and parseBibtex too; the original's and the event's dates as biblatex's. ⛔ The day, a range's
  // end and circa were dropped, and the original's and the event's dates
  it('serializes a date whole, as biblatex writes it', () => {
    const out = (issued, more = {}) => exportBibtex([{ id: 'k', type: 'book', title: 'T', issued, ...more }])
    const day = out({ 'date-parts': [[2019, 6, 14]] })
    expect(day).toContain('year = {2019}')
    expect(day).toContain('month = jun')
    expect(day).toContain('date = {2019-06-14}')
    expect(out({ 'date-parts': [[2019, 6]] })).not.toContain('date =')
    expect(out({ 'date-parts': [['2019']] })).not.toContain('date =')
    expect(out({ 'date-parts': [[2020], [2021]] })).toContain('date = {2020/2021}')
    expect(out({ 'date-parts': [[1996], [0]] })).toContain('date = {1996/..}')
    expect(out({ 'date-parts': [[1034]], circa: true })).toContain('date = {1034~}')
    expect(out({ 'date-parts': [[2003, 13]] })).toContain('date = {2003-21}')
    expect(out({ 'date-parts': [[-44, 3, 15]] })).toContain('date = {-0043-03-15}')
    // A literal date has none
    expect(out({ literal: 'in press' })).not.toContain('date =')
    const more = out({ 'date-parts': [[2019]] }, {
      'original-date': { 'date-parts': [[1951]] },
      'event-date': { 'date-parts': [[2018, 6, 11], [2018, 6, 14]] },
    })
    expect(more).toContain('origdate = {1951}')
    expect(more).toContain('eventdate = {2018-06-11/2018-06-14}')
  })

  it('writes each date so that it comes back whole when parsed', () => {
    for (const value of ['2019-06-14', '1996-01-01/..', '1988~/..', '-0043-03-15', '1034~', '2003-21', '199X', '0079', '0000', 'Y17000002']) {
      const [item] = parseBibtex(`@book{k, title = {T}, date = {${value}}, urldate = {${value}}, origdate = {${value}}, eventdate = {${value}}}`)
      const [again] = parseBibtex(exportBibtex([item]))
      for (const variable of ['issued', 'accessed', 'original-date', 'event-date']) {
        expect(again[variable], `${value}: ${variable}`).toEqual(item[variable])
      }
    }
  })
})

// ── Round-trip tests ────────────────────────────────────────────────────────

describe('BibTeX round-trip', () => {
  it('preserves core fields through parse → export → parse', () => {
    const original = `@article{smith2024,
      author = {Smith, John and Jones, Jane},
      title = {A Study of Citations},
      journal = {Journal of Examples},
      year = {2024},
      volume = {12},
      number = {3},
      pages = {45--67},
      doi = {10.1234/example}
    }`
    const items1 = parseBibtex(original)
    const exported = exportBibtex(items1)
    const items2 = parseBibtex(exported)

    expect(items2[0].title).toBe(items1[0].title)
    expect(items2[0]['container-title']).toBe(items1[0]['container-title'])
    expect(items2[0].volume).toBe(items1[0].volume)
    expect(items2[0].issue).toBe(items1[0].issue)
    expect(items2[0].page).toBe(items1[0].page)
    expect(items2[0].DOI).toBe(items1[0].DOI)
    expect(items2[0].author).toEqual(items1[0].author)
  })
})

// ── $-sigil field preservation (content-sync identity) ──────────────────────

describe('$-sigil field round-trip', () => {
  it('preserves a $uuid field on parse (not dropped like unknown fields)', () => {
    const [item] = parseBibtex('@article{smith2026,\n  $uuid = {0192-7f3c},\n  title = {On Rust},\n  year = {2026}\n}')
    expect(item.$uuid).toBe('0192-7f3c')
    expect(item.title).toBe('On Rust') // known fields unaffected
  })

  it('emits $-sigil fields on export, as the leading field', () => {
    const out = exportBibtex([{ $uuid: '0192-abcd', id: 'x', type: 'article-journal', title: 'T' }])
    expect(out).toContain('$uuid = {0192-abcd}')
    expect(out).toMatch(/@\w+\{x,\n\s+\$uuid = \{0192-abcd\}/) // leads the entry
  })

  it('round-trips a $uuid through parse → export → parse, idempotently', () => {
    const src = exportBibtex([{ $uuid: 'u-1', id: 'k', type: 'article-journal', title: 'T', issued: { 'date-parts': [[2026]] } }])
    const reparsed = parseBibtex(src)
    expect(reparsed[0].$uuid).toBe('u-1')
    expect(exportBibtex(reparsed)).toBe(src) // fixpoint
  })

  it('still drops genuinely unknown (non-$) fields', () => {
    const [item] = parseBibtex('@article{k, frobnicate = {nope}, title = {T}}')
    expect(item.frobnicate).toBeUndefined()
  })
})
