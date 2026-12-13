import { describe, it, expect, beforeAll } from 'vitest'
import { createRegistry } from '../src/registry.js'
import { formatAll } from '../src/format.js'
import { compile } from '../../compiler/src/compile.js'
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const fixturesDir = join(__dirname, '..', '..', '..', 'test', 'fixtures')
const corePath = join(__dirname, '..', '..', 'core', 'src', 'index.js')
const tmpDir = join(__dirname, '..', '..', '..', 'test', '.tmp')

async function compileStyle(cslXml) {
  const { code } = compile(cslXml)
  const adjusted = code.replace("'@citestyle/core'", `'${corePath}'`)
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `reg-${Date.now()}-${Math.random().toString(36).slice(2)}.js`)
  writeFileSync(tmpFile, adjusted)
  // Imported, the module is no longer needed on disk: test/.tmp kept every one, run after run
  try { return await import(tmpFile) } finally { rmSync(tmpFile, { force: true }) }
}

// ── Test items ──────────────────────────────────────────────────────────────

const smith2024 = {
  id: 'smith2024',
  type: 'article-journal',
  title: 'First article',
  author: [{ family: 'Smith', given: 'John' }],
  issued: { 'date-parts': [[2024]] },
  'container-title': 'Nature',
  volume: '1',
}

const smith2024b = {
  id: 'smith2024b',
  type: 'article-journal',
  title: 'Second article',
  author: [{ family: 'Smith', given: 'John' }],
  issued: { 'date-parts': [[2024]] },
  'container-title': 'Science',
  volume: '2',
}

const jones2023 = {
  id: 'jones2023',
  type: 'book',
  title: 'A great book',
  author: [{ family: 'Jones', given: 'Jane' }],
  issued: { 'date-parts': [[2023]] },
  publisher: 'MIT Press',
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('createRegistry', () => {
  it('throws if no valid style provided', () => {
    expect(() => createRegistry(null)).toThrow()
    expect(() => createRegistry({})).toThrow()
  })

  it('creates a registry with basic API', () => {
    const registry = createRegistry({ bibliography: () => ({}), citation: () => ({}) })
    expect(registry.addItems).toBeTypeOf('function')
    expect(registry.getItem).toBeTypeOf('function')
    expect(registry.cite).toBeTypeOf('function')
    expect(registry.getBibliography).toBeTypeOf('function')
  })
})

describe('Registry with APA style', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    style = await compileStyle(csl)
  })

  // An item's citation number is its place in the bibliography (CSL), which APA sorts by author
  it('adds items and assigns citation numbers', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    expect(reg.size).toBe(2)
    expect(jones2023['citation-number']).toBe(1)
    expect(smith2024['citation-number']).toBe(2)
  })

  it('getItem retrieves by ID', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024])
    expect(reg.getItem('smith2024')).toBe(smith2024)
    expect(reg.getItem('nonexistent')).toBeUndefined()
  })

  it('cite() formats author-date citations', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    const cit = reg.cite([{ id: 'smith2024' }])
    expect(cit.text).toContain('Smith')
    expect(cit.text).toContain('2024')
  })

  it('cite() handles multiple cites', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    const cit = reg.cite([{ id: 'smith2024' }, { id: 'jones2023' }])
    expect(cit.text).toContain('Smith')
    expect(cit.text).toContain('Jones')
  })

  it('cite() passes locator data through', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024])
    const cit = reg.cite([{ id: 'smith2024', locator: '42', label: 'page' }])
    expect(cit.text).toContain('42')
  })

  it('cite() suppresses author when ctx.mode is suppress-author', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024])
    const cit = reg.cite([{ id: 'smith2024' }], { mode: 'suppress-author' })
    expect(cit.text).not.toContain('Smith')
    expect(cit.text).toContain('2024')
    expect(cit.html).not.toContain('csl-author')
  })

  it('cite() suppresses author when CiteRef.suppressAuthor is true', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024])
    const cit = reg.cite([{ id: 'smith2024', suppressAuthor: true }])
    expect(cit.text).not.toContain('Smith')
    expect(cit.text).toContain('2024')
  })

  it('cite() author-suppression preserves locator', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024])
    const cit = reg.cite(
      [{ id: 'smith2024', locator: '42', label: 'page', suppressAuthor: true }],
    )
    expect(cit.text).not.toContain('Smith')
    expect(cit.text).toContain('2024')
    expect(cit.text).toContain('42')
  })

  it('getBibliography() returns formatted entries', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    const bib = reg.getBibliography()
    expect(bib).toHaveLength(2)
    expect(bib[0].text).toBeTruthy()
    expect(bib[0].html).toBeTruthy()
    expect(bib[0].parts).toBeTruthy()
    expect(bib[0].links).toBeTruthy()
  })

  it('getBibliography() sorts entries', () => {
    const reg = createRegistry(style)
    // Add in non-alphabetical order
    reg.addItems([smith2024, jones2023])
    const bib = reg.getBibliography()
    // APA sorts alphabetically by author — Jones before Smith
    expect(bib[0].text).toContain('Jones')
    expect(bib[1].text).toContain('Smith')
  })
})

describe('Registry with IEEE style (numeric)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'ieee.csl'), 'utf-8')
    style = await compileStyle(csl)
  })

  it('generates numeric citations', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    const cit1 = reg.cite([{ id: 'smith2024' }])
    expect(cit1.text).toBe('[1]')
    const cit2 = reg.cite([{ id: 'jones2023' }])
    expect(cit2.text).toBe('[2]')
  })

  it('assigns stable citation numbers', () => {
    const reg = createRegistry(style)
    reg.addItems([smith2024, jones2023])
    // IEEE's bibliography is not sorted: its numbers are in the order the items were added
    expect(smith2024['citation-number']).toBe(1)
    expect(jones2023['citation-number']).toBe(2)
  })
})

// The style renders the substitute in the first names an entry renders, as its rule says (CSL), as
// citeproc-js renders it: the names' label and affixes stay, and the text and the HTML agree
describe('subsequent-author-substitute', () => {
  const style = (attrs, layout) => compileStyle(`<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><id/><title/><updated>2009-08-10T04:49:00+09:00</updated></info>
<citation><layout><text value="x"/></layout></citation>
<bibliography ${attrs}><layout>${layout}</layout></bibliography></style>`)
  const bib = (s, items) => {
    const reg = createRegistry(s)
    reg.addItems(items)
    return reg.getBibliography()
  }
  // The American Meteorological Society's names and year
  const AMS = '<group delimiter=": "><group delimiter=", "><names variable="author"><name name-as-sort-order="first" initialize-with=". " and="text" delimiter=", " delimiter-precedes-last="always"/><label form="short" prefix=", "/><substitute><names variable="editor"/></substitute></names><date variable="issued"><date-part name="year"/></date></group><text variable="title"/></group>'
  const ams = (rule) => style(`subsequent-author-substitute="——"${rule ? ` subsequent-author-substitute-rule="${rule}"` : ''}`, AMS)
  const norman = { family: 'Norman', given: 'Donald A.' }
  const lee = { family: 'Lee', given: 'Ann' }
  const book = (id, title, year, names, role = 'author') => ({ id, type: 'book', title, [role]: names, issued: { 'date-parts': [[year]] } })
  const works = () => [
    book('n2004', 'Emotional design', 2004, [norman]),
    book('n2013', 'The design of everyday things', 2013, [norman]),
    book('nl1993', 'Things that make us smart', 1993, [norman, lee]),
    book('nl1995', 'Turn signals', 1995, [norman, lee]),
    book('ne2010', 'An edited book', 2010, [norman, lee], 'editor'),
  ]

  // ⛔ The registry cut the substitute into the text from the first family name to a period, the
  // HTML apart: "——. A., 2013: The design of everyday things", "——. A., and A. Lee, eds., 2010: An
  // edited book" (its HTML "Norman, D. A., and A. Lee, eds.")
  it('replaces the names that match the entry before\'s, their label kept', async () => {
    const entries = bib(await ams(), works())
    expect(entries.map((e) => e.text)).toEqual([
      'Norman, D. A., 2004: Emotional design',
      '——, 2013: The design of everyday things',
      'Norman, D. A., and A. Lee, 1993: Things that make us smart',
      '——, 1995: Turn signals',
      '——, eds., 2010: An edited book',
    ])
    expect(entries[1].html).toBe('<div class="csl-entry"><span class="csl-author">——</span>, <span class="csl-issued">2013</span>: <span class="csl-title">The design of everyday things</span></div>')
    expect(entries[4].html).toBe('<div class="csl-entry"><span class="csl-editor">——, eds.</span>, <span class="csl-issued">2010</span>: <span class="csl-title">An edited book</span></div>')
  })

  // ⛔ Every rule was complete-all's
  it('replaces each name, as its rule says', async () => {
    const texts = async (rule) => bib(await ams(rule), works()).map((e) => e.text.replace(/: .*/, ''))
    expect(await texts('complete-each')).toEqual(['Norman, D. A., 2004', '——, 2013', 'Norman, D. A., and A. Lee, 1993', '——, and ——, 1995', '——, and ——, eds., 2010'])
    expect(await texts('partial-each')).toEqual(['Norman, D. A., 2004', '——, 2013', '——, and A. Lee, 1993', '——, and ——, 1995', '——, and ——, eds., 2010'])
    expect(await texts('partial-first')).toEqual(['Norman, D. A., 2004', '——, 2013', '——, and A. Lee, 1993', '——, and A. Lee, 1995', '——, and A. Lee, eds., 2010'])
  })

  // What a <substitute> renders in place of the names takes the substitute too, and a substitute
  // "" leaves nothing in their place, not the <substitute>. ⛔ Neither had one: "Book X (2001)",
  // and with "", "Warren Smith (2003) Book Z"
  it('replaces a title in place of the names, and leaves nothing for ""', async () => {
    const layout = '<group delimiter=" "><names variable="author"><name/><substitute><text variable="title" font-style="italic"/></substitute></names><date variable="issued" prefix="(" suffix=")"><date-part name="year"/></date><text variable="title" font-style="italic"/></group>'
    const items = () => [
      book('x2000', 'Book X', 2000),
      book('x2001', 'Book X', 2001),
      book('s2002', 'Book Y', 2002, [{ family: 'Smith', given: 'Warren' }]),
      book('s2003', 'Book Z', 2003, [{ family: 'Smith', given: 'Warren' }]),
    ]
    const dashes = bib(await style('subsequent-author-substitute="-----"', layout), items())
    expect(dashes.map((e) => e.text)).toEqual(['Book X (2000)', '----- (2001)', 'Warren Smith (2002) Book Y', '----- (2003) Book Z'])
    const none = bib(await style('subsequent-author-substitute=""', layout), items())
    expect(none.map((e) => e.text)).toEqual(['Book X (2000)', '(2001)', 'Warren Smith (2002) Book Y', '(2003) Book Z'])
    expect(none[3].html).toBe('<div class="csl-entry"><span class="csl-issued">(2003)</span> <span class="csl-title"><i>Book Z</i></span></div>')
  })

  // MLA: "———, editor." for the same person as editor (MLA Handbook), and names that end in "et
  // al." match only names that do: citeproc-js has "Smith, John, editor." and "———." for "Smith,
  // John, et al." after it. ⛔ "———. An Edited Book." (its HTML "Smith, John, editor"), and
  // the HTML "<span class="csl-author">———</span> <span class="csl-title">", the period gone
  it('MLA: an editor\'s label, and names with et al.', async () => {
    const mla = await compileStyle(readFileSync(join(fixturesDir, 'mla.csl'), 'utf-8'))
    const three = [{ family: 'Smith', given: 'John' }, { family: 'Jones', given: 'Ann' }, { family: 'Brown', given: 'Bo' }]
    const entries = bib(mla, [
      { id: 'm1', type: 'article-journal', title: 'First article', author: three, issued: { 'date-parts': [[2024]] }, 'container-title': 'Nature', volume: '1' },
      { id: 'm2', type: 'article-journal', title: 'Second article', author: three, issued: { 'date-parts': [[2024]] }, 'container-title': 'Science', volume: '2' },
      { ...book('m3', 'A book', 2020, [three[0]]), publisher: 'Press' },
      { ...book('m4', 'An edited book', 2021, [three[0]], 'editor'), publisher: 'Press' },
    ])
    expect(entries.map((e) => e.text)).toEqual([
      'Smith, John. A Book. Press, 2020.',
      '———, editor. An Edited Book. Press, 2021.',
      'Smith, John, et al. “First Article.” Nature, vol. 1, 2024.',
      '———. “Second Article.” Science, vol. 2, 2024.',
    ])
    expect(entries[1].html).toBe('<div class="csl-entry"><span class="csl-editor">———, editor</span>. <span class="csl-title"><i>An Edited Book</i></span>. <span class="csl-publisher">Press</span>, <span class="csl-issued">2021</span>.</div>')
    expect(entries[3].html).toBe('<div class="csl-entry"><span class="csl-author">———</span>. <span class="csl-title">“Second Article.”</span> <span class="csl-container-title"><i>Science</i></span>, vol. <span class="csl-volume">2</span>, <span class="csl-issued">2024</span>.</div>')
  })
})

// An item the style renders nothing for has no entry, as in citeproc-js, and the entry after it
// takes the subsequent-author-substitute from the one before it. ⛔ It had an empty one, a blank line
describe('an entry with nothing in it', () => {
  it('is left out of the bibliography', async () => {
    const style = await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>In Text Only</title><id>in-text-only</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography subsequent-author-substitute="———"><sort><key variable="issued"/></sort>
    <layout suffix="."><choose><if type="interview"/><else>
      <group delimiter=". "><names variable="author"><name/></names><text variable="title"/></group>
    </else></choose></layout>
  </bibliography>
</style>`)
    const author = [{ family: 'Smith', given: 'Ann' }]
    const reg = createRegistry(style)
    reg.addItems([
      { id: 'a', type: 'book', title: 'Alpha', author, issued: { 'date-parts': [[2019]] } },
      { id: 'i', type: 'interview', title: 'On writing', author, issued: { 'date-parts': [[2020]] } },
      { id: 'b', type: 'book', title: 'Beta', author, issued: { 'date-parts': [[2021]] } },
    ])
    expect(reg.getBibliography().map((e) => e.text)).toEqual(['Ann Smith. Alpha.', '———. Beta.'])
    const chicago = await compileStyle(readFileSync(join(fixturesDir, 'chicago-author-date.csl'), 'utf-8'))
    const reg2 = createRegistry(chicago)
    reg2.addItems([{ id: 'i', type: 'interview', title: 'On writing', author, issued: { 'date-parts': [[2020]] } }])
    expect(reg2.getBibliography()).toEqual([])
  })
})

// A date given as written ("raw") is read as citeproc-js reads it, for the year suffixes, the
// collapsing, the sort and is-uncertain-date. ⛔ It rendered nothing: "(Smith a, b)", "(Jones;
// Adams)", "Smith, Ann. a. Alpha. P."
describe('a raw date', () => {
  it('renders, sorts, disambiguates and collapses as date-parts do', async () => {
    const chicago = await compileStyle(readFileSync(join(fixturesDir, 'chicago-author-date.csl'), 'utf-8'))
    const smith = [{ family: 'Smith', given: 'Ann' }]
    const reg = createRegistry(chicago)
    reg.addItems([
      { id: 'raw-a', type: 'book', title: 'Alpha', author: smith, issued: { raw: '2020' }, publisher: 'P' },
      { id: 'raw-b', type: 'book', title: 'Beta', author: smith, issued: { raw: 'May 2020' }, publisher: 'P' },
      { id: 'raw-c', type: 'book', title: 'Gamma', author: [{ family: 'Jones', given: 'Bo' }], issued: { raw: 'circa 1900' }, publisher: 'P' },
      { id: 'raw-d', type: 'book', title: 'Delta', author: [{ family: 'Adams', given: 'Cy' }], issued: { raw: 'in press' }, publisher: 'P' },
    ])
    expect(reg.cite([{ id: 'raw-a' }, { id: 'raw-b' }]).text).toBe('(Smith 2020a, 2020b)')
    expect(reg.cite([{ id: 'raw-c' }, { id: 'raw-d' }]).text).toBe('(Jones [1900?]; Adams in press)')
    expect(reg.getBibliography().map((e) => e.text)).toEqual([
      'Adams, Cy. in press. Delta. P.',
      'Jones, Bo. [1900?]. Gamma. P.',
      'Smith, Ann. 2020a. Alpha. P.',
      'Smith, Ann. 2020b. Beta. P.',
    ])
  })
})

describe('year-suffix disambiguation', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    style = await compileStyle(csl)
  })

  // Cites that render alike take year suffixes, whatever makes them alike, as citeproc-js gives
  // them. ⛔ Only works of the same author names and year did: two reports of no author, one title
  // and one year cited as "(Annual Report, 2020)" twice.
  it('gives suffixes to cites that render alike', () => {
    const report = (id, publisher) => ({ id, type: 'report', title: 'Annual report', issued: { 'date-parts': [[2020]] }, publisher })
    const reg = createRegistry(style)
    reg.addItems([report('ar-1', 'Agency'), report('ar-2', 'Bureau')])
    expect(reg.cite([{ id: 'ar-1' }]).text).toBe('(Annual Report, 2020a)')
    expect(reg.cite([{ id: 'ar-2' }]).text).toBe('(Annual Report, 2020b)')
  })

  // APSA, whose cites add given names (by-cite) to tell apart those that render alike: the
  // same authors' works can't be, and have suffixes. ⛔ "(Jane Smith and Doe 2015)" twice
  it('gives suffixes where given names do not tell the cites apart', async () => {
    const apsa = await compileStyle(readFileSync(join(fixturesDir, 'american-political-science-association.csl'), 'utf-8'))
    const paper = (id, title) => ({ id, type: 'article-journal', title, 'container-title': 'J', author: [{ family: 'Smith', given: 'Jane' }, { family: 'Doe', given: 'John' }], issued: { 'date-parts': [[2015]] } })
    const reg = createRegistry(apsa)
    reg.addItems([paper('sd-1', 'First'), paper('sd-2', 'Second')])
    expect(reg.cite([{ id: 'sd-1' }]).text).toBe('(Smith and Doe 2015a)')
    expect(reg.cite([{ id: 'sd-2' }]).text).toBe('(Smith and Doe 2015b)')
  })

  it('assigns year-suffix when two items share author+year', () => {
    // Use fresh copies to avoid cross-test pollution
    const item1 = { ...smith2024, id: 'ys-smith2024a' }
    const item2 = { ...smith2024b, id: 'ys-smith2024b' }
    const reg = createRegistry(style)
    reg.addItems([item1, item2])

    const bib = reg.getBibliography()
    // APA year-suffix: Smith (2024a), Smith (2024b)
    expect(item1['year-suffix']).toBe('a')
    expect(item2['year-suffix']).toBe('b')
  })

  it('includes year-suffix in bibliography text', () => {
    const item1 = { ...smith2024, id: 'ys2-smith2024a' }
    const item2 = { ...smith2024b, id: 'ys2-smith2024b' }
    const reg = createRegistry(style)
    reg.addItems([item1, item2])

    const bib = reg.getBibliography()
    // Bibliography entries should include the suffix
    const texts = bib.map(e => e.text)
    expect(texts.some(t => t.includes('2024a'))).toBe(true)
    expect(texts.some(t => t.includes('2024b'))).toBe(true)
  })

  it('includes year-suffix in citations', () => {
    const item1 = { ...smith2024, id: 'ys3-smith2024a' }
    const item2 = { ...smith2024b, id: 'ys3-smith2024b' }
    const reg = createRegistry(style)
    reg.addItems([item1, item2])

    // Need to trigger year-suffix assignment
    reg.getBibliography()

    const cit1 = reg.cite([{ id: 'ys3-smith2024a' }])
    const cit2 = reg.cite([{ id: 'ys3-smith2024b' }])
    expect(cit1.text).toContain('2024a')
    expect(cit2.text).toContain('2024b')
  })

  it('does not assign suffix when items have different years', () => {
    const item1 = { ...smith2024, id: 'ys4-smith2024' }
    const item2 = { ...jones2023, id: 'ys4-jones2023' }
    const reg = createRegistry(style)
    reg.addItems([item1, item2])

    reg.getBibliography()
    expect(item1['year-suffix']).toBeUndefined()
    expect(item2['year-suffix']).toBeUndefined()
  })

  it('does not assign suffix when items have different authors', () => {
    const item1 = { ...smith2024, id: 'ys5-smith2024' }
    const item2 = {
      ...smith2024b, id: 'ys5-other2024',
      author: [{ family: 'Other', given: 'Person' }],
    }
    const reg = createRegistry(style)
    reg.addItems([item1, item2])

    reg.getBibliography()
    expect(item1['year-suffix']).toBeUndefined()
    expect(item2['year-suffix']).toBeUndefined()
  })

  // CSL: the suffixes follow the bibliography's order, APA's by title here, whatever order the items
  // were added in. As citeproc-js gives them. ⛔ "Second thoughts", added first, was 2020a, and the
  // bibliography listed "Smith, J. (2020b). After the fact." first.
  it('gives the suffixes in the bibliography\'s order', () => {
    const book = (id, title) => ({ id, type: 'book', title, author: [{ family: 'Smith', given: 'Jane' }], issued: { 'date-parts': [[2020]] }, publisher: 'Basic Books' })
    const reg = createRegistry(style)
    reg.addItems([book('yo-1', 'Second thoughts'), book('yo-2', 'After the fact'), book('yo-3', 'Middle matters')])
    expect(reg.getBibliography().map((e) => e.text)).toEqual([
      'Smith, J. (2020a). After the fact. Basic Books.',
      'Smith, J. (2020b). Middle matters. Basic Books.',
      'Smith, J. (2020c). Second thoughts. Basic Books.',
    ])
  })

  // An accessed date tells no cites apart, as citeproc-js reads them: a reader finds the work in the
  // bibliography by its author and date. ⛔ No suffixes, the accessed dates telling the cites apart
  it('gives suffixes to cites that differ in their accessed dates only', async () => {
    const accessedStyle = await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Accessed</title><id>accessed</id></info>
  <citation disambiguate-add-year-suffix="true">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=" ">
        <names variable="author"><name form="short"/></names>
        <group><text term="no date" form="short"/><text variable="year-suffix" prefix="-"/></group>
        <date variable="accessed" form="text" prefix="[" suffix="]"/>
      </group>
    </layout>
  </citation>
</style>`)
    const page = (id, year) => ({ id, type: 'webpage', title: 'Page', author: [{ family: 'Doe', given: 'John' }], accessed: { 'date-parts': [[year, 6, 1]] } })
    const reg = createRegistry(accessedStyle)
    reg.addItems([page('acc-1', 1965), page('acc-2', 2065)])
    expect(reg.cite([{ id: 'acc-1' }, { id: 'acc-2' }]).text).toBe('(Doe n.d.-a [June 1, 1965]; Doe n.d.-b [June 1, 2065])')
  })

  // CSL: after "z", "aa", "ab", ... ⛔ "{" and "|" came after "z"
  it('goes on with "aa" after "z"', () => {
    const items = Array.from({ length: 28 }, (_, i) => ({ id: `yz-${i}`, type: 'book', title: `Work ${String(i).padStart(2, '0')}`, author: [{ family: 'Smith', given: 'Jane' }], issued: { 'date-parts': [[2020]] } }))
    const reg = createRegistry(style)
    reg.addItems(items)
    reg.getBibliography()
    expect(items.slice(24).map((item) => item['year-suffix'])).toEqual(['y', 'z', 'aa', 'ab'])
  })
})

describe('the disambiguate condition', () => {
  // disambiguate="true" is true for cites alike once names, given names and year suffixes are
  // added, as citeproc-js renders it: MLA's short title for two works of one author's, the cites
  // of a group whose titles are alike too. ⛔ It was false: "(Smith)" twice
  it('renders it for cites alike, in MLA', async () => {
    const mla = await compileStyle(readFileSync(join(fixturesDir, 'mla.csl'), 'utf-8'))
    const book = (id, family, title) => ({ id, type: 'book', title, author: [{ family, given: 'Ann' }], issued: { 'date-parts': [[2020]] }, publisher: 'Press' })
    const reg = createRegistry(mla)
    reg.addItems([book('dc-1', 'Smith', 'Book One'), book('dc-2', 'Smith', 'Book Two'), book('dc-3', 'Doe', 'Other'),
      book('dc-4', 'Roe', 'Same'), book('dc-5', 'Roe', 'Same')])
    expect(reg.cite([{ id: 'dc-1' }, { id: 'dc-2' }, { id: 'dc-3' }]).text).toBe('(Smith, Book One; Smith, Book Two; Doe)')
    expect(reg.cite([{ id: 'dc-4' }, { id: 'dc-5' }]).text).toBe('(Roe, Same; Roe, Same)')
  })

  // And for their entries in the bibliography, as citeproc-js renders them
  it('renders it for their entries', async () => {
    const style = await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Condition</title><id>condition</id></info>
  <macro name="text"><group delimiter=", "><names variable="author"><name form="short"/></names><choose><if disambiguate="true"><text variable="title"/></if></choose></group></macro>
  <citation><layout delimiter="; "><text macro="text"/></layout></citation>
  <bibliography><layout><text macro="text"/></layout></bibliography>
</style>`)
    const book = (id, family, title) => ({ id, type: 'book', title, author: [{ family, given: 'Ann' }] })
    const reg = createRegistry(style)
    reg.addItems([book('de-1', 'Smith', 'Book One'), book('de-2', 'Smith', 'Book Two'), book('de-3', 'Brown', 'Book X')])
    expect(reg.getBibliography().map((e) => e.text)).toEqual(['Smith, Book One', 'Smith, Book Two', 'Brown'])
  })

  // A test at a time, as citeproc-js tries them (CSL suite, disambiguate_IncrementalExtraText): a
  // first test adds the title, a second the edition; the cites the title tells apart take the
  // first alone, in the citation and in the bibliography. ⛔ Every test was true: "John Smith, Book
  // One, ed. 3"
  it('makes its tests true a test at a time, until the cites render apart', async () => {
    const style = await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">
  <info><title>Incremental</title><id>incremental</id></info>
  <macro name="text"><group delimiter=", "><names variable="author"><name/></names>
    <choose><if disambiguate="true"><text variable="title"/></if></choose>
    <choose><if disambiguate="true"><group delimiter=" "><label variable="edition" form="short"/><number variable="edition"/></group></if></choose>
  </group></macro>
  <citation><layout><text macro="text"/></layout></citation>
  <bibliography><layout><text macro="text"/></layout></bibliography>
</style>`)
    const book = (id, title, edition) => ({ id, type: 'book', title, edition, author: [{ family: 'Smith', given: 'John' }] })
    const reg = createRegistry(style)
    reg.addItems([{ id: 'in-0', type: 'book', title: 'Book One', author: [{ family: 'Trisk', given: 'Yost' }] },
      book('in-1', 'Book One', '3'), book('in-2', 'Book Two', '4'), book('in-3', 'Complete Works', '5'), book('in-4', 'Complete Works', '6')])
    expect(['in-0', 'in-1', 'in-2', 'in-3', 'in-4'].map((id) => reg.cite([{ id }]).text)).toEqual([
      'Yost Trisk', 'John Smith, Book One', 'John Smith, Book Two', 'John Smith, Complete Works, ed. 5', 'John Smith, Complete Works, ed. 6',
    ])
    expect(reg.getBibliography().map((e) => e.text)).toEqual([
      'Yost Trisk', 'John Smith, Book One', 'John Smith, Book Two', 'John Smith, Complete Works, ed. 5', 'John Smith, Complete Works, ed. 6',
    ])
  })
})

describe('citation labels', () => {
  // A citation label for an item whose data has none, as citeproc-js makes it, with the year suffix
  // that tells two alike apart after it, in the cites and the bibliography, which sorts by it: DIN
  // 1505-2 alphanumeric's way. An item's own label is kept. ⛔ None: "[]"
  it('makes one where the item has none, its year suffix after it', async () => {
    const style = await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Labels</title><id>labels</id></info>
  <citation disambiguate-add-year-suffix="true">
    <sort><key variable="citation-label"/></sort>
    <layout prefix="[" suffix="]" delimiter="; "><text variable="citation-label"/></layout>
  </citation>
  <bibliography>
    <sort><key variable="citation-label"/></sort>
    <layout><text variable="citation-label" prefix="[" suffix="] "/><text variable="title"/></layout>
  </bibliography>
</style>`)
    const book = (id, family, title, y, label) => ({ id, type: 'book', title, author: [{ family, given: 'Ann' }], issued: { 'date-parts': [[y]] }, ...(label ? { 'citation-label': label } : {}) })
    const reg = createRegistry(style)
    reg.addItems([book('cl-1', 'Smith', 'First', 2020), book('cl-2', 'Jones', 'Second', 2021), book('cl-3', 'Smith', 'Third', 2020), book('cl-4', 'Brown', 'Fourth', 2019, 'Own1')])
    expect(reg.cite([{ id: 'cl-1' }, { id: 'cl-2' }, { id: 'cl-3' }, { id: 'cl-4' }]).text).toBe('[Jone21; Own1; Smit20a; Smit20b]')
    expect(reg.getBibliography().map((e) => e.text)).toEqual(['[Jone21] Second', '[Own1] Fourth', '[Smit20a] First', '[Smit20b] Third'])
  })
})

describe('year suffix after the year', () => {
  // Springer Basic adds year suffixes and renders no year-suffix variable: CSL puts the suffix after
  // the first year a date renders, in the cite and in the entry. As citeproc-js prints them.
  // ⛔ No suffix: "(Smith 2020)" twice, and "Smith J (2020) Second thoughts" and "Smith J (2020)
  // After the fact"
  it('prints the suffix after the year, in the cite and the entry', async () => {
    const style = await compileStyle(readFileSync(join(fixturesDir, 'springer-basic-author-date.csl'), 'utf-8'))
    const book = (id, title) => ({ id, type: 'book', title, author: [{ family: 'Smith', given: 'Jane' }], issued: { 'date-parts': [[2020]] }, publisher: 'Basic Books', 'publisher-place': 'New York' })
    const reg = createRegistry(style)
    reg.addItems([book('ya-1', 'Second thoughts'), book('ya-2', 'After the fact')])
    expect(reg.cite([{ id: 'ya-1' }]).text).toBe('(Smith 2020a)')
    expect(reg.cite([{ id: 'ya-2' }]).text).toBe('(Smith 2020b)')
    expect(reg.getBibliography().map((e) => e.text)).toEqual([
      'Smith J (2020a) Second thoughts. Basic Books, New York',
      'Smith J (2020b) After the fact. Basic Books, New York',
    ])
  })
})

// An item's citation-number is its place in the bibliography (CSL 1.0.2), as citeproc-js numbers it
describe('citation numbers, as CSL has them', () => {
  const numeric = (sort) => compileStyle(`<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><id/><title/><updated>2009-08-10T04:49:00+09:00</updated></info>
<citation><layout prefix="[" suffix="]" delimiter=","><text variable="citation-number"/></layout></citation>
<bibliography>${sort}<layout><text variable="citation-number" suffix=". "/><names variable="author"><name/></names></layout></bibliography></style>`)
  const items = () => ['Smith', 'Jones', 'Brown'].map((family) => ({ id: family, type: 'book', author: [{ family, given: 'A' }] }))
  const entries = (list) => list.map((entry) => entry.text)

  // ⛔ They were numbered in the order they came in: "3. A Brown", "2. A Jones", "1. A Smith", and
  // Smith cited as [1]
  it('numbers them in the order of a bibliography sorted by author', async () => {
    const reg = createRegistry(await numeric('<sort><key variable="author"/></sort>'))
    reg.addItems(items())
    expect(entries(reg.getBibliography())).toEqual(['1. A Brown', '2. A Jones', '3. A Smith'])
    expect(reg.cite([{ id: 'Smith' }, { id: 'Jones' }]).text).toBe('[3,2]')
  })

  it('numbers them in the order they came in, with no sort or sorted by citation-number', async () => {
    for (const sort of ['', '<sort><key variable="citation-number"/></sort>']) {
      const reg = createRegistry(await numeric(sort))
      reg.addItems(items())
      expect(entries(reg.getBibliography())).toEqual(['1. A Smith', '2. A Jones', '3. A Brown'])
    }
  })

  // As citeproc-js lists them: the last first, each with the number it came in with
  it('lists them last first, sorted by citation-number descending', async () => {
    const reg = createRegistry(await numeric('<sort><key variable="citation-number" sort="descending"/></sort>'))
    reg.addItems(items())
    expect(entries(reg.getBibliography())).toEqual(['3. A Brown', '2. A Jones', '1. A Smith'])
    expect(reg.cite([{ id: 'Smith' }]).text).toBe('[1]')
  })

  // ⛔ formatAll listed them last first sorted by citation-number descending, numbered 1, 2, 3
  it('formatAll numbers them as a registry does', async () => {
    expect(entries(formatAll(await numeric('<sort><key variable="author"/></sort>'), items())))
      .toEqual(['1. A Brown', '2. A Jones', '3. A Smith'])
    expect(entries(formatAll(await numeric('<sort><key variable="citation-number" sort="descending"/></sort>'), items())))
      .toEqual(['3. A Brown', '2. A Jones', '1. A Smith'])
  })

  // An item a cite gives is added before the cites are told apart and numbered
  it('numbers an item a cite gives with the others', async () => {
    const reg = createRegistry(await numeric('<sort><key variable="author"/></sort>'))
    reg.addItems(items().slice(0, 2))
    expect(reg.cite([{ id: 'Adams', item: { id: 'Adams', type: 'book', author: [{ family: 'Adams', given: 'A' }] } }]).text).toBe('[1]')
    expect(entries(reg.getBibliography())).toEqual(['1. A Adams', '2. A Jones', '3. A Smith'])
  })
})

describe('cite collapsing (citation-number)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'vancouver.csl'), 'utf-8')
    style = await compileStyle(csl)
  })

  it('exposes collapse in meta', () => {
    expect(style.meta.collapse).toBe('citation-number')
  })

  it('collapses consecutive numbers into range', () => {
    const items = [
      { id: 'a', type: 'article-journal', title: 'A', author: [{ family: 'A', given: 'A' }], issued: { 'date-parts': [[2020]] } },
      { id: 'b', type: 'article-journal', title: 'B', author: [{ family: 'B', given: 'B' }], issued: { 'date-parts': [[2021]] } },
      { id: 'c', type: 'article-journal', title: 'C', author: [{ family: 'C', given: 'C' }], issued: { 'date-parts': [[2022]] } },
      { id: 'd', type: 'article-journal', title: 'D', author: [{ family: 'D', given: 'D' }], issued: { 'date-parts': [[2023]] } },
    ]
    const reg = createRegistry(style)
    reg.addItems(items)
    // Cite items 1, 2, 3, 4 (all consecutive)
    const cit = reg.cite([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }])
    expect(cit.text).toBe('[1\u20134]')
  })

  it('collapses with gaps', () => {
    const items = [
      { id: 'e1', type: 'article-journal', title: 'E1', author: [{ family: 'E', given: 'E' }], issued: { 'date-parts': [[2020]] } },
      { id: 'e2', type: 'article-journal', title: 'E2', author: [{ family: 'F', given: 'F' }], issued: { 'date-parts': [[2021]] } },
      { id: 'e3', type: 'article-journal', title: 'E3', author: [{ family: 'G', given: 'G' }], issued: { 'date-parts': [[2022]] } },
      { id: 'e4', type: 'article-journal', title: 'E4', author: [{ family: 'H', given: 'H' }], issued: { 'date-parts': [[2023]] } },
      { id: 'e5', type: 'article-journal', title: 'E5', author: [{ family: 'I', given: 'I' }], issued: { 'date-parts': [[2024]] } },
    ]
    const reg = createRegistry(style)
    reg.addItems(items)
    // Cite 1, 2, 3, 5 (gap between 3 and 5) — all inside one bracket group
    const cit = reg.cite([{ id: 'e1' }, { id: 'e2' }, { id: 'e3' }, { id: 'e5' }])
    expect(cit.text).toBe('[1\u20133,5]')
  })

  it('does not collapse pairs (only ranges of 3+)', () => {
    const items = [
      { id: 'p1', type: 'article-journal', title: 'P1', author: [{ family: 'P', given: 'P' }], issued: { 'date-parts': [[2020]] } },
      { id: 'p2', type: 'article-journal', title: 'P2', author: [{ family: 'Q', given: 'Q' }], issued: { 'date-parts': [[2021]] } },
      { id: 'p3', type: 'article-journal', title: 'P3', author: [{ family: 'R', given: 'R' }], issued: { 'date-parts': [[2022]] } },
    ]
    const reg = createRegistry(style)
    reg.addItems(items)
    // Cite 1, 3 — gap, no range possible — still inside one bracket group
    const cit = reg.cite([{ id: 'p1' }, { id: 'p3' }])
    expect(cit.text).toBe('[1,3]')
  })

  it('does not collapse single cite', () => {
    const items = [
      { id: 's1', type: 'article-journal', title: 'S', author: [{ family: 'S', given: 'S' }], issued: { 'date-parts': [[2020]] } },
    ]
    const reg = createRegistry(style)
    reg.addItems(items)
    const cit = reg.cite([{ id: 's1' }])
    expect(cit.text).toBe('[1]')
  })

  // A cite with a suffix of its own is in no range; one with a prefix of its own may start one, as
  // citeproc-js collapses them. ⛔ Its affixes were not rendered; then "[see 1,2,3]"
  it('does not collapse a cite with affixes, and renders them', () => {
    const items = ['x1', 'x2', 'x3'].map((id, i) => ({ id, type: 'article-journal', title: id, author: [{ family: id }], issued: { 'date-parts': [[2020 + i]] } }))
    const reg = createRegistry(style)
    reg.addItems(items)
    expect(reg.cite([{ id: 'x1' }, { id: 'x2', suffix: 'for details' }, { id: 'x3' }]).text).toBe('[1,2 for details,3]')
    expect(reg.cite([{ id: 'x1', prefix: 'see' }, { id: 'x2' }, { id: 'x3' }]).text).toBe('[see 1–3]')
  })

  // A locator Vancouver does not render keeps no cite from a range. ⛔ "[1,2,3,4]"
  it('collapses a cite whose locator the style does not render', () => {
    const items = ['v1', 'v2', 'v3', 'v4'].map((id) => ({ id, type: 'book', title: id }))
    const reg = createRegistry(style)
    reg.addItems(items)
    expect(reg.cite([{ id: 'v1' }, { id: 'v2', locator: '7' }, { id: 'v3' }, { id: 'v4' }]).text).toBe('[1\u20134]')
  })
})

// The style renders the cites of a numeric citation, as citeproc-js collapses them: a range is its
// first cite and its last apart by an en dash, each in its own affixes, and a cite in it renders its
// number alone
describe('cite collapsing (citation-number), each number in its own affixes', () => {
  const affixed = () => compileStyle(`<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><id/><title/><updated>2009-08-10T04:49:00+09:00</updated></info>
<citation collapse="citation-number"><sort><key variable="citation-number"/></sort>
<layout delimiter=", "><group prefix="[" suffix="]" delimiter=", "><text variable="citation-number"/><group delimiter=" "><label variable="locator" form="short"/><text variable="locator"/></group></group></layout></citation>
<bibliography><layout><text variable="title"/></layout></bibliography></style>`)
  const registry = async () => {
    const reg = createRegistry(await affixed())
    reg.addItems(['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, type: 'book', title: id })))
    return reg
  }

  // ⛔ "[1–3, 5]": the number's affixes were taken for the layout's
  it('keeps each number in its affixes', async () => {
    const reg = await registry()
    expect(reg.cite([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'e' }]).text).toBe('[1]\u2013[3], [5]')
    expect(reg.cite([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'e' }]).html)
      .toBe('<span class="csl-citation">[<span class="csl-citation-number">1</span>]\u2013[<span class="csl-citation-number">3</span>], [<span class="csl-citation-number">5</span>]</span>')
  })

  // ⛔ A cite with a locator kept the citation from collapsing: "[1], [2, p. 7], [3], [4], [5]"
  it('leaves a cite that renders its locator out of a range, and collapses the others', async () => {
    const reg = await registry()
    expect(reg.cite([{ id: 'a' }, { id: 'b', locator: '7' }, { id: 'c' }, { id: 'd' }, { id: 'e' }]).text).toBe('[1], [2, p. 7], [3]\u2013[5]')
    expect(reg.cite([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd', locator: '7' }, { id: 'e' }]).text).toBe('[1]\u2013[3], [4, p. 7], [5]')
  })

  // ⛔ "[1] etc, [2], [3], [4]", "[1], see [2], [3], [4], [5]"
  it('starts a range after a cite with a suffix, and at one with a prefix', async () => {
    const reg = await registry()
    expect(reg.cite([{ id: 'a', suffix: 'etc' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]).text).toBe('[1] etc, [2]\u2013[4]')
    expect(reg.cite([{ id: 'a' }, { id: 'b', prefix: 'see' }, { id: 'c' }, { id: 'd' }, { id: 'e' }]).text).toBe('[1], see [2]\u2013[5]')
  })
})

// ── Name disambiguation ────────────────────────────────────────────────────

describe('name disambiguation (add-givenname)', () => {
  let apaStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    apaStyle = await compileStyle(csl)
  })

  it('APA exposes disambiguation meta', () => {
    expect(apaStyle.meta.disambiguateAddGivenname).toBe(true)
    expect(apaStyle.meta.disambiguateAddNames).toBe(true)
    expect(apaStyle.meta.givennameDisambiguationRule).toBe('primary-name-with-initials')
  })

  it('disambiguates same-surname authors by adding initials', () => {
    // Two different authors with same surname, different given names
    const itemA = {
      id: 'disambig-a', type: 'article-journal', title: 'Alpha study',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Nature',
    }
    const itemB = {
      id: 'disambig-b', type: 'article-journal', title: 'Beta study',
      author: [{ family: 'Smith', given: 'Jane' }],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Science',
    }
    const reg = createRegistry(apaStyle)
    reg.addItems([itemA, itemB])

    const citA = reg.cite([{ id: 'disambig-a' }])
    const citB = reg.cite([{ id: 'disambig-b' }])

    // APA primary-name-with-initials: both would be "J. Smith", which tells them no more apart, so
    // their names stay as they are and the year suffix tells them apart, as citeproc-js cites them.
    // ⛔ "(J. Smith, 2024)" twice: initials added that did not help, and no year suffix, as the
    // given names differ.
    expect(citA.text).toBe('(Smith, 2024a)')
    expect(citB.text).toBe('(Smith, 2024b)')
  })

  it('adds no given name to the cites of one author', () => {
    const lee = (id, title, year) => ({ id, type: 'article-journal', title, author: [{ family: 'Lee', given: 'Amy' }], issued: { 'date-parts': [[year]] }, 'container-title': 'N' })
    const reg = createRegistry(apaStyle)
    reg.addItems([lee('lee-1', 'A', 2020), lee('lee-2', 'B', 2020), lee('lee-3', 'C', 2021)])
    // ⛔ "(A. Lee, 2020a)", "(A. Lee, 2020b)": her initial, added to tell her two 2020 works
    // apart, which it cannot
    expect(reg.cite([{ id: 'lee-1' }]).text).toBe('(Lee, 2020a)')
    expect(reg.cite([{ id: 'lee-2' }]).text).toBe('(Lee, 2020b)')
    expect(reg.cite([{ id: 'lee-3' }]).text).toBe('(Lee, 2021)')
  })

  it('disambiguates with distinct initials', () => {
    // Two authors with same surname but different initials
    const itemA = {
      id: 'init-a', type: 'article-journal', title: 'Study A',
      author: [{ family: 'Johnson', given: 'Amy' }],
      issued: { 'date-parts': [[2023]] }, 'container-title': 'Nature',
    }
    const itemB = {
      id: 'init-b', type: 'article-journal', title: 'Study B',
      author: [{ family: 'Johnson', given: 'Brian' }],
      issued: { 'date-parts': [[2023]] }, 'container-title': 'Science',
    }
    const reg = createRegistry(apaStyle)
    reg.addItems([itemA, itemB])

    const citA = reg.cite([{ id: 'init-a' }])
    const citB = reg.cite([{ id: 'init-b' }])

    // Initials are different → "(A. Johnson, 2023)" vs "(B. Johnson, 2023)"
    expect(citA.text).toContain('A.')
    expect(citB.text).toContain('B.')
    expect(citA.text).not.toBe(citB.text)
  })

  it('no disambiguation needed for different surnames', () => {
    const itemA = {
      id: 'diff-a', type: 'article-journal', title: 'Study A',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Nature',
    }
    const itemB = {
      id: 'diff-b', type: 'article-journal', title: 'Study B',
      author: [{ family: 'Jones', given: 'Jane' }],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Science',
    }
    const reg = createRegistry(apaStyle)
    reg.addItems([itemA, itemB])

    const citA = reg.cite([{ id: 'diff-a' }])
    const citB = reg.cite([{ id: 'diff-b' }])

    // No disambiguation — family names are different
    expect(citA.text).toBe('(Smith, 2024)')
    expect(citB.text).toBe('(Jones, 2024)')
  })
})

describe('name disambiguation (add-names)', () => {
  let chicagoStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'chicago-author-date.csl'), 'utf-8')
    chicagoStyle = await compileStyle(csl)
  })

  it('Chicago exposes primary-name rule', () => {
    expect(chicagoStyle.meta.disambiguateAddGivenname).toBe(true)
    expect(chicagoStyle.meta.disambiguateAddNames).toBe(true)
    expect(chicagoStyle.meta.givennameDisambiguationRule).toBe('primary-name')
  })

  it('disambiguates by expanding et-al truncated names', () => {
    // Chicago uses et-al-min=3, et-al-use-first=1
    // Two papers by different teams but same first author → same truncated citation
    const itemA = {
      id: 'etn-a', type: 'article-journal', title: 'Study A',
      author: [
        { family: 'Smith', given: 'John' },
        { family: 'Jones', given: 'Amy' },
        { family: 'Brown', given: 'Bob' },
      ],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Nature',
    }
    const itemB = {
      id: 'etn-b', type: 'article-journal', title: 'Study B',
      author: [
        { family: 'Smith', given: 'John' },
        { family: 'White', given: 'Carol' },
        { family: 'Green', given: 'Dan' },
      ],
      issued: { 'date-parts': [[2024]] }, 'container-title': 'Science',
    }
    const reg = createRegistry(chicagoStyle)
    reg.addItems([itemA, itemB])

    const citA = reg.cite([{ id: 'etn-a' }])
    const citB = reg.cite([{ id: 'etn-b' }])

    // Default: both would be "(Smith et al. 2024)"
    // After add-names: should show more names to disambiguate
    // "(Smith, Jones, et al. 2024)" vs "(Smith, White, et al. 2024)" or fully expanded
    expect(citA.text).not.toBe(citB.text)
    // Both should contain their distinguishing second author
    expect(citA.text).toContain('Jones')
    expect(citB.text).toContain('White')
  })
})

describe('name disambiguation (by-cite rule, ASA)', () => {
  let asaStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'american-sociological-association.csl'), 'utf-8')
    asaStyle = await compileStyle(csl)
  })

  it('ASA uses by-cite rule', () => {
    expect(asaStyle.meta.givennameDisambiguationRule).toBe('by-cite')
  })

  // The first expansion that tells the cites apart: ASA's short names have initialize-with, so the
  // initials, as citeproc-js cites them. ⛔ "(Alice Chen 2023)" and "(Bob Chen 2023)"
  it('progressively expands names for by-cite disambiguation', () => {
    const itemA = {
      id: 'bc-a', type: 'article-journal', title: 'Study A',
      author: [{ family: 'Chen', given: 'Alice' }],
      issued: { 'date-parts': [[2023]] }, 'container-title': 'ASR',
    }
    const itemB = {
      id: 'bc-b', type: 'article-journal', title: 'Study B',
      author: [{ family: 'Chen', given: 'Bob' }],
      issued: { 'date-parts': [[2023]] }, 'container-title': 'AJS',
    }
    const reg = createRegistry(asaStyle)
    reg.addItems([itemA, itemB])

    const citA = reg.cite([{ id: 'bc-a' }])
    const citB = reg.cite([{ id: 'bc-b' }])

    expect(citA.text).toBe('(A. Chen 2023)')
    expect(citB.text).toBe('(B. Chen 2023)')
  })
})

// ── Name disambiguation, as CSL 1.0.2 has it ─────────────────────────────────

// Given names first, then names, each kept where it tells cites apart; with all-names and
// primary-name, first the names of the document that render like another person's. Each cite
// here is citeproc-js's.
describe('name disambiguation, as CSL 1.0.2 has it', () => {
  const book = (id, year, ...names) => ({
    id, type: 'book', title: id, publisher: 'P', issued: { 'date-parts': [[year]] },
    author: names.map((n) => { const [given, family] = n.split('|'); return { family, given } }),
  })
  const cites = async (csl, items) => {
    const reg = createRegistry(await compileStyle(csl))
    reg.addItems(items)
    return items.map((it) => reg.cite([{ id: it.id }]).text)
  }
  const fixture = (name) => readFileSync(join(fixturesDir, name + '.csl'), 'utf-8')
  const inline = (citationAttrs, nameAttrs) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Inline</title><id>inline</id><updated>2020-01-01T00:00:00+00:00</updated></info>
  <citation ${citationAttrs}>
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=" ">
        <names variable="author"><name form="short" and="text" delimiter=", " ${nameAttrs}/></names>
        <date variable="issued"><date-part name="year"/></date>
      </group>
    </layout>
  </citation>
</style>`

  // ⛔ "(Smith, 2020)" and "(Smith, 2019)": names were expanded only in cites that rendered alike
  it('expands a first name that renders like another person\'s, wherever each is cited (primary-name)', async () => {
    const items = [book('js', 2020, 'John|Smith'), book('as', 2019, 'Alice|Smith')]
    expect(await cites(fixture('apa'), items)).toEqual(['(J. Smith, 2020)', '(A. Smith, 2019)'])
    expect(await cites(fixture('chicago-author-date'), items)).toEqual(['(J. Smith 2020)', '(A. Smith 2019)'])
  })

  // As far as it takes to tell it from each person an expansion tells apart: John and Jane Smith,
  // whose initials are one, beside John Andrew Smith. ⛔ "(Smith, 2020b)", "(Smith, 2020a)" and
  // "(Smith & Jones, 2021)"
  it('expands a name as far as it takes to tell it from each person it can be told from', async () => {
    const items = [book('john', 2020, 'John|Smith'), book('jane', 2020, 'Jane|Smith'), book('ja', 2021, 'John Andrew|Smith', 'Barbara|Jones')]
    expect(await cites(fixture('apa'), items)).toEqual(['(J. Smith, 2020b)', '(J. Smith, 2020a)', '(J. A. Smith & Jones, 2021)'])
  })

  // ⛔ "(A. Lee, Kim, et al., 2021)" and "(A. Lee, Cho, et al., 2021)": one person's name, expanded
  it('leaves the name of the same person in each cite as it is', async () => {
    const items = [book('kim', 2021, 'Ann|Lee', 'Bo|Kim', 'Cy|Park'), book('cho', 2021, 'Ann|Lee', 'Di|Cho', 'Cy|Park')]
    expect(await cites(fixture('apa'), items)).toEqual(['(Lee, Kim, et al., 2021)', '(Lee, Cho, et al., 2021)'])
  })

  // by-cite: the shown names' given names, then names one at a time, an added one expanded where
  // that tells the cites apart. ⛔ "(T. S. Baines, H. W. Lightfoot, O. Benedettini, and Dan Whitney
  // 2009)" and "(Albert Asthma, Bosworth Bronchitis, et al. 2009)"
  it('adds names, and expands one where that tells the cites apart (by-cite)', async () => {
    const asa = fixture('american-sociological-association')
    expect(await cites(asa, [
      book('w', 2009, 'T. S.|Baines', 'H. W.|Lightfoot', 'O.|Benedettini', 'Dan|Whitney'),
      book('k', 2009, 'T. S.|Baines', 'H. W.|Lightfoot', 'O.|Benedettini', 'J. M.|Kay'),
    ])).toEqual(['(Baines, Lightfoot, Benedettini, and Whitney 2009)', '(Baines, Lightfoot, Benedettini, and Kay 2009)'])
    expect(await cites(asa, [
      book('bo', 2009, 'Albert|Asthma', 'Bosworth|Bronchitis', 'Crispin|Cold', 'Dee|Dropsy'),
      book('be', 2009, 'Albert|Asthma', 'Beauregarde|Bronchitis', 'Crispin|Cold', 'Dee|Dropsy'),
    ])).toEqual(['(Asthma, Bosworth Bronchitis, et al. 2009)', '(Asthma, Beauregarde Bronchitis, et al. 2009)'])
  })

  // all-names: each name that renders like another person's, in initials or in full; a given name
  // written two ways, "J. J." and "J.J.", is one person's. ⛔ "(Asthma, Bronchitis and Cold 1980)"
  // and "(Asthma, Bronchitis and Cold 1995)", and "(J. J. Doe 2005)" and "(J.J. Doe 2005)"
  it('expands every name that renders like another person\'s (all-names)', async () => {
    const style = inline('disambiguate-add-givenname="true" disambiguate-add-year-suffix="true" givenname-disambiguation-rule="all-names"', 'initialize-with=". " delimiter-precedes-last="never"')
    expect(await cites(style, [
      book('a', 1980, 'Albert|Asthma', 'Bosworth|Bronchitis', 'Crispin|Cold'),
      book('b', 1995, 'Albert|Asthma', 'Beauregarde|Bronchitis', 'Odeous|Cold'),
      book('jj1', 2005, 'J. J.|Doe'),
      book('jj2', 2005, 'J.J.|Doe'),
    ])).toEqual(['(Asthma, Bosworth Bronchitis and C. Cold 1980)', '(Asthma, Beauregarde Bronchitis and O. Cold 1995)', '(Doe 2005a)', '(Doe 2005b)'])
  })

  // A "-with-initials" rule: the long form alone, in initials where the style has no
  // initialize-with, in full where its initialize is "false"; names whose initials are one stay as
  // they are. ⛔ "(Smith 2020)" and "(Smith 2019)"
  it('expands a name to its long form alone with a -with-initials rule', async () => {
    const citation = 'disambiguate-add-givenname="true" disambiguate-add-year-suffix="true" givenname-disambiguation-rule="primary-name-with-initials"'
    const items = [book('js', 2020, 'John|Smith'), book('as', 2019, 'Alice|Smith'), book('ma', 2016, 'María|García'), book('mo', 2016, 'Marco|García')]
    expect(await cites(inline(citation, ''), items)).toEqual(['(J Smith 2020)', '(A Smith 2019)', '(García 2016a)', '(García 2016b)'])
    expect(await cites(inline(citation, 'initialize="false" initialize-with=". "'), items)).toEqual(['(John Smith 2020)', '(Alice Smith 2019)', '(García 2016a)', '(García 2016b)'])
  })
})

// ── Author-date cite collapsing ─────────────────────────────────────────────

describe('cite collapsing (year)', () => {
  let apaStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    apaStyle = await compileStyle(csl)
  })

  it('APA exposes year collapsing', () => {
    expect(apaStyle.meta.collapse).toBe('year')
    expect(apaStyle.meta.citationLayoutPrefix).toBe('(')
    expect(apaStyle.meta.citationLayoutSuffix).toBe(')')
  })

  it('collapses consecutive same-author cites by year', () => {
    const items = [
      { id: 'cy-1', type: 'article-journal', title: 'Study 1',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'Nature' },
      { id: 'cy-2', type: 'article-journal', title: 'Study 2',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2021]] }, 'container-title': 'Science' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'cy-1' }, { id: 'cy-2' }])
    // Should be "(Smith, 2020, 2021)" not "(Smith, 2020; Smith, 2021)"
    expect(cit.text).toBe('(Smith, 2020, 2021)')
  })

  it('does not collapse different authors', () => {
    const items = [
      { id: 'nc-1', type: 'article-journal', title: 'Study 1',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'Nature' },
      { id: 'nc-2', type: 'article-journal', title: 'Study 2',
        author: [{ family: 'Jones', given: 'Jane' }],
        issued: { 'date-parts': [[2021]] }, 'container-title': 'Science' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'nc-1' }, { id: 'nc-2' }])
    // Different authors — no collapsing
    expect(cit.text).toContain('Smith')
    expect(cit.text).toContain('Jones')
    expect(cit.text).toContain('2020')
    expect(cit.text).toContain('2021')
  })

  it('collapses same-author with different-author between groups', () => {
    const items = [
      { id: 'mg-1', type: 'article-journal', title: 'S1',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'N' },
      { id: 'mg-2', type: 'article-journal', title: 'S2',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2021]] }, 'container-title': 'N' },
      { id: 'mg-3', type: 'article-journal', title: 'S3',
        author: [{ family: 'Jones', given: 'Jane' }],
        issued: { 'date-parts': [[2019]] }, 'container-title': 'S' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'mg-1' }, { id: 'mg-2' }, { id: 'mg-3' }])
    // Smith group collapses, Jones separate
    expect(cit.text).toContain('Smith, 2020, 2021')
    expect(cit.text).toContain('Jones, 2019')
  })

  // APA's citation sorts its cites, by author, then date, before they collapse: Smith's two cites
  // end up together. As citeproc-js prints it. ⛔ "(Smith, 2020; Adams, 2019; Smith, 2021)"
  it('sorts the cites before collapsing them', () => {
    const items = [
      { id: 'so-1', type: 'book', title: 'Second thoughts', author: [{ family: 'Smith', given: 'Jane' }], issued: { 'date-parts': [[2020]] }, publisher: 'Basic Books' },
      { id: 'so-2', type: 'book', title: 'Early work', author: [{ family: 'Adams', given: 'Bea' }], issued: { 'date-parts': [[2019]] }, publisher: 'Basic Books' },
      { id: 'so-3', type: 'book', title: 'Later work', author: [{ family: 'Smith', given: 'Jane' }], issued: { 'date-parts': [[2021]] }, publisher: 'Basic Books' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)
    expect(reg.cite([{ id: 'so-1' }, { id: 'so-2' }, { id: 'so-3' }]).text).toBe('(Adams, 2019; Smith, 2020, 2021)')
  })

  // A cite after the first of its group renders all it renders but its names: its locator too. Its
  // HTML is the style's, as any citation's. As citeproc-js cites it.
  // ⛔ "(Kim, 2020, 2021)": the locators dropped, and the HTML the text, escaped, with no spans
  it('keeps each cite but its names, and their HTML', () => {
    const kim = (id, title, year) => ({ id, type: 'book', title, author: [{ family: 'Kim', given: 'Lee' }], issued: { 'date-parts': [[year]] }, publisher: 'Press' })
    const reg = createRegistry(apaStyle)
    reg.addItems([kim('kim-1', 'One', 2020), kim('kim-2', 'Two', 2021)])
    const cit = reg.cite([{ id: 'kim-1', locator: '5', label: 'page' }, { id: 'kim-2', locator: '7', label: 'page' }])
    expect(cit.text).toBe('(Kim, 2020, p. 5, 2021, p. 7)')
    expect(cit.html).toBe('<span class="csl-citation">(<span class="csl-author">Kim</span>, <span class="csl-issued">2020</span>, p. <span class="csl-locator">5</span>, <span class="csl-issued">2021</span>, p. <span class="csl-locator">7</span>)</span>')
    // Its author is suppressed as any citation's. ⛔ "(Kim, 2020, 2021)": no span to remove
    expect(reg.cite([{ id: 'kim-1', locator: '5', label: 'page', suppressAuthor: true }, { id: 'kim-2', suppressAuthor: true }]).text).toBe('(2020, p. 5, 2021)')
  })

  it('single cite does not trigger collapsing', () => {
    const items = [
      { id: 'sc-1', type: 'article-journal', title: 'Solo',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2024]] }, 'container-title': 'N' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'sc-1' }])
    expect(cit.text).toBe('(Smith, 2024)')
  })
})

describe('cite grouping', () => {
  const book = (id, family, given, year, title = id) => ({ id, type: 'book', title, author: [{ family, given }], issued: { 'date-parts': [[year]] }, publisher: 'Press' })
  const paper = (id, given, title, journal) => ({ id, type: 'article-journal', title, 'container-title': journal, volume: '1', author: [{ family: 'Smith', given }], issued: { 'date-parts': [[2024]] } })
  const load = async (name) => compileStyle(readFileSync(join(fixturesDir, name + '.csl'), 'utf-8'))
  const inline = (citation, layout = '<layout delimiter="; ">') => compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Grouping</title><id>grouping</id></info>
  <macro name="author"><names variable="author"><name form="short"/></names></macro>
  <citation disambiguate-add-year-suffix="true" ${citation}>
    <sort><key variable="issued"/></sort>
    ${layout}<group delimiter=" "><text macro="author"/><date variable="issued"><date-part name="year"/></date><group delimiter=" "><label variable="locator" form="short"/><text variable="locator"/></group></group></layout>
  </citation>
</style>`)

  // In a citation that sorts its cites, a cite moves next to the first of its names (CSL), as
  // citeproc-js groups them; Harvard sorts its cites by year. Chicago's citation does not sort, and
  // they stay where they are, as in citeproc-js.
  // ⛔ Harvard: "(Doe, 1999; Roe, 2002; Doe, 2006)"
  it('groups the cites of a sorted citation by their names', async () => {
    const items = [book('g-doe99', 'Doe', 'Ann', 1999), book('g-roe02', 'Roe', 'Bea', 2002), book('g-doe06', 'Doe', 'Ann', 2006)]
    const cites = [{ id: 'g-doe99' }, { id: 'g-roe02' }, { id: 'g-doe06' }]
    const harvard = createRegistry(await load('harvard'))
    harvard.addItems(items)
    expect(harvard.cite(cites).text).toBe('(Doe, 1999, 2006; Roe, 2002)')
    const chicago = createRegistry(await load('chicago-author-date'))
    chicago.addItems(items)
    expect(chicago.cite(cites).text).toBe('(Doe 1999; Roe 2002; Doe 2006)')
  })

  // Cites are grouped by the names they render, not their family names: John and Jane Smith's, told
  // apart by their given names, are not one group. As citeproc-js cites them.
  // ⛔ "(John Smith 2024a, 2024b, 2024)": Jane Smith's under John's names
  it('groups by the names a cite renders', async () => {
    const reg = createRegistry(await load('chicago-author-date'))
    reg.addItems([paper('n-1', 'John', 'First article', 'Nature'), paper('n-2', 'John', 'Second article', 'Science'), paper('n-3', 'Jane', 'Third article', 'Cell')])
    expect(reg.cite([{ id: 'n-1' }, { id: 'n-2' }, { id: 'n-3' }]).text).toBe('(John Smith 2024a, 2024b; Jane Smith 2024)')
  })

  // collapse="year-suffix-ranged": three suffixes or more in a row are a range (CSL), Annual Reviews'
  // "2024a–c". ⛔ "(Smith 2024a,b,c)"
  it('makes a range of three year suffixes', async () => {
    const reg = createRegistry(await load('annual-reviews-author-date'))
    reg.addItems([paper('r-1', 'John', 'First article', 'Nature'), paper('r-2', 'John', 'Second article', 'Science'), paper('r-3', 'Jane', 'Third article', 'Cell')])
    expect(reg.cite([{ id: 'r-1' }, { id: 'r-2' }, { id: 'r-3' }]).text).toBe('(Smith 2024a' + '\u2013' + 'c)')
  })

  // The delimiters as the CSL test suite has them (punctuation_DefaultYearSuffixDelimiter,
  // sort_CiteGroupDelimiter, collapse_ChicagoAfterCollapse)
  // ⛔ "(Aalto 2000a, b, c)": the year suffixes' delimiter was the cite-group-delimiter's default
  it('puts the layout delimiter between year suffixes, by default', async () => {
    const reg = createRegistry(await inline('collapse="year-suffix"', '<layout prefix="(" suffix=")" delimiter="; ">'))
    reg.addItems([book('d-1', 'Aalto', 'Al', 2000, 'One'), book('d-2', 'Aalto', 'Al', 2000, 'Two'), book('d-3', 'Aalto', 'Al', 2000, 'Three')])
    expect(reg.cite([{ id: 'd-1' }, { id: 'd-2' }, { id: 'd-3' }]).text).toBe('(Aalto 2000a; b; c)')
  })

  // ⛔ "Banda 1999; Aalto 2000; Aalto 2001": a cite-group-delimiter with no collapse did nothing
  it('groups cites with a cite-group-delimiter and no collapse, each with its names', async () => {
    const reg = createRegistry(await inline('cite-group-delimiter=", "'))
    reg.addItems([book('c-1', 'Aalto', 'Al', 2000), book('c-2', 'Banda', 'Bo', 1999), book('c-3', 'Aalto', 'Al', 2001)])
    expect(reg.cite([{ id: 'c-1' }, { id: 'c-2' }, { id: 'c-3' }]).text).toBe('Banda 1999; Aalto 2000, Aalto 2001')
  })

  // A citation that renders no names: its cites render the same names, none, and are one group (the
  // CSL test suite's magic_ImplicitYearSuffixExplicitDelimiter), as citeproc-js cites them.
  // ⛔ "(1965a; 1965b; 1970)": grouped by their authors, which it does not render
  it('groups the cites of a citation that renders no names', async () => {
    const reg = createRegistry(await compileStyle(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Years</title><id>years</id></info>
  <citation disambiguate-add-year-suffix="true" collapse="year-suffix" year-suffix-delimiter=",">
    <layout prefix="(" suffix=")" delimiter="; "><date variable="issued"><date-part name="year"/></date></layout>
  </citation>
</style>`))
    reg.addItems([book('y-1', 'Doe', 'Al', 1965, 'One'), book('y-2', 'Roe', 'Bo', 1965, 'Two'), book('y-3', 'Poe', 'Cy', 1970, 'Three')])
    expect(reg.cite([{ id: 'y-1' }, { id: 'y-2' }, { id: 'y-3' }]).text).toBe('(1965a,b, 1970)')
  })

  // ⛔ "(Garcia 1998 p. 67; Wong 1999, 2000)": the locators dropped
  it('puts the after-collapse-delimiter after a cite with a locator', async () => {
    const reg = createRegistry(await inline('collapse="year" after-collapse-delimiter="; "', '<layout prefix="(" suffix=")" delimiter=", ">'))
    reg.addItems([book('a-1', 'Wong', 'Wu', 1999), book('a-2', 'Wong', 'Wu', 2000), book('a-3', 'Garcia', 'Gil', 1998)])
    const cites = [{ id: 'a-1', locator: '328' }, { id: 'a-2', locator: '475' }, { id: 'a-3', locator: '67' }]
    expect(reg.cite(cites).text).toBe('(Garcia 1998 p. 67; Wong 1999 p. 328; 2000 p. 475)')
  })
})

describe('cite collapsing (year-suffix)', () => {
  let springerStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'springer-basic-author-date.csl'), 'utf-8')
    springerStyle = await compileStyle(csl)
  })

  it('Springer exposes year-suffix collapse', () => {
    expect(springerStyle.meta.collapse).toBe('year-suffix')
    expect(springerStyle.meta.citeGroupDelimiter).toBe(', ')
  })
})

describe('cite collapsing (year with year-suffixes, APA)', () => {
  let apaStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    apaStyle = await compileStyle(csl)
  })

  it('collapses same-author cites with year-suffixes', () => {
    const items = [
      { id: 'ysapa-1', type: 'article-journal', title: 'Study A',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'Nature' },
      { id: 'ysapa-2', type: 'article-journal', title: 'Study B',
        author: [{ family: 'Smith', given: 'John' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'Science' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'ysapa-1' }, { id: 'ysapa-2' }])
    // APA: year-suffixed cites should collapse: "(Smith, 2020a, 2020b)"
    expect(cit.text).toContain('2020a')
    expect(cit.text).toContain('2020b')
    // Should be collapsed — only one mention of "Smith"
    const smithCount = (cit.text.match(/Smith/g) || []).length
    expect(smithCount).toBe(1)
  })

  it('collapses mixed years with year-suffixes', () => {
    const items = [
      { id: 'mys-1', type: 'article-journal', title: 'A',
        author: [{ family: 'Lee', given: 'Amy' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'N' },
      { id: 'mys-2', type: 'article-journal', title: 'B',
        author: [{ family: 'Lee', given: 'Amy' }],
        issued: { 'date-parts': [[2020]] }, 'container-title': 'S' },
      { id: 'mys-3', type: 'article-journal', title: 'C',
        author: [{ family: 'Lee', given: 'Amy' }],
        issued: { 'date-parts': [[2021]] }, 'container-title': 'N' },
    ]
    const reg = createRegistry(apaStyle)
    reg.addItems(items)

    const cit = reg.cite([{ id: 'mys-1' }, { id: 'mys-2' }, { id: 'mys-3' }])
    // Should collapse all under Lee: "(Lee, 2020a, 2020b, 2021)"
    expect(cit.text).toContain('2020a')
    expect(cit.text).toContain('2020b')
    expect(cit.text).toContain('2021')
    const leeCount = (cit.text.match(/Lee/g) || []).length
    expect(leeCount).toBe(1)
  })
})
