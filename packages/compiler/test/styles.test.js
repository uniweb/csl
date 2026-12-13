import { describe, it, expect, beforeAll } from 'vitest'
import { compile } from '../src/compile.js'
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const fixturesDir = join(__dirname, '..', '..', '..', 'test', 'fixtures')

/**
 * Helper: compile a CSL string and evaluate the resulting module.
 */
async function compileAndEval(cslXml, options) {
  const { code } = compile(cslXml, options)
  const corePath = join(__dirname, '..', '..', 'core', 'src', 'index.js')
  const adjustedCode = code.replace("'@citestyle/core'", `'${corePath}'`)
  const tmpDir = join(__dirname, '..', '..', '..', 'test', '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `style-${Date.now()}-${Math.random().toString(36).slice(2)}.js`)
  writeFileSync(tmpFile, adjustedCode)
  // Imported, the module is no longer needed on disk: test/.tmp kept every one, run after run
  try { return await import(tmpFile) } finally { rmSync(tmpFile, { force: true }) }
}

// ── Test data ────────────────────────────────────────────────────────────────

const article = {
  type: 'article-journal',
  title: 'Neural correlates of consciousness',
  author: [
    { family: 'Smith', given: 'John Andrew' },
    { family: 'Jones', given: 'Barbara Carol' },
  ],
  issued: { 'date-parts': [[2024]] },
  'container-title': 'Nature Neuroscience',
  volume: '27',
  issue: '3',
  page: '45-67',
  DOI: '10.1038/nn.2024',
  'citation-number': '1',
}

const book = {
  type: 'book',
  title: 'The design of everyday things',
  author: [{ family: 'Norman', given: 'Donald Arthur' }],
  issued: { 'date-parts': [[2013]] },
  publisher: 'Basic Books',
  'publisher-place': 'New York',
  edition: '2',
  'citation-number': '2',
}

const chapter = {
  type: 'chapter',
  title: 'Deep learning fundamentals',
  author: [{ family: 'LeCun', given: 'Yann' }],
  editor: [{ family: 'Goodfellow', given: 'Ian' }],
  issued: { 'date-parts': [[2016]] },
  'container-title': 'Deep learning',
  publisher: 'MIT Press',
  page: '1-25',
  'citation-number': '3',
}

// ── MLA ──────────────────────────────────────────────────────────────────────

describe('MLA 9th edition', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'mla.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles MLA', () => {
    expect(style.meta.title).toContain('MLA')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal (full given names, title case, italic container)', () => {
    const bib = style.bibliography(article)
    // MLA uses full names, first author inverted
    expect(bib.text).toContain('Smith, John Andrew')
    expect(bib.text).toContain('and Barbara Carol Jones')
    // Title in quotes, title case — and in US English the period goes inside the closing quote
    expect(bib.text).toMatch(/\u201cNeural Correlates of Consciousness\.\u201d/)
    // Container title italic (check in HTML)
    expect(bib.html).toContain('<i>Nature Neuroscience</i>')
    // DOI as link
    expect(bib.html).toContain('<a class="csl-doi"')
  })

  it('formats book (italic title)', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, Donald Arthur')
    expect(bib.html).toContain('<i>The Design of Everyday Things</i>')
    expect(bib.text).toContain('Basic Books')
  })

  it('generates author-only citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones)')
  })

  it('generates multi-source citations', () => {
    const cit = style.citation([{ item: article }, { item: book }])
    expect(cit.text).toContain('Smith and Jones')
    expect(cit.text).toContain('Norman')
  })
})

// ── Chicago Author-Date ──────────────────────────────────────────────────────

describe('Chicago Author-Date 18th edition', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'chicago-author-date.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Chicago', () => {
    expect(style.meta.title).toContain('Chicago')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal (year after author, quoted title)', () => {
    const bib = style.bibliography(article)
    // Chicago: Author. Year. "Title." Container Volume (Issue): Pages — the period inside, US English
    expect(bib.text).toMatch(/Smith.*2024/)
    expect(bib.text).toMatch(/\u201cNeural Correlates of Consciousness\.\u201d/)
    expect(bib.html).toContain('<i>Nature Neuroscience</i>')
    // Chicago-16 page range (no abbreviation for this range)
    expect(bib.text).toContain('45\u201367')
  })

  it('formats book', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, Donald Arthur')
    expect(bib.text).toContain('2013')
    expect(bib.html).toContain('<i>The Design of Everyday Things</i>')
  })

  it('generates (author year) citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones 2024)')
  })

  it('generates multi-source citations', () => {
    const cit = style.citation([{ item: article }, { item: book }])
    expect(cit.text).toContain('Smith and Jones 2024')
    expect(cit.text).toContain('Norman 2013')
  })

  // <if locator="page"> tests the cite's locator type: Chicago cites a page by its number alone
  it('cites a page by its number, and other locators with their label', () => {
    expect(style.citation([{ item: article, locator: '42', label: 'page' }]).text).toBe('(Smith and Jones 2024, 42)')
    expect(style.citation([{ item: article, locator: '42' }]).text).toBe('(Smith and Jones 2024, 42)')
    expect(style.citation([{ item: article, locator: '3', label: 'chapter' }]).text).toBe('(Smith and Jones 2024, chap. 3)')
  })

  // Chicago sets demote-non-dropping-particle="display-and-sort": an inverted name has its
  // non-dropping particle after the given name, and a cite keeps it. ⛔ "van Gogh, Vincent. 1996."
  it('puts an inverted name\'s non-dropping particle after the given name', () => {
    const letters = { type: 'book', title: 'Letters to Theo', author: [{ family: 'Gogh', given: 'Vincent', 'non-dropping-particle': 'van' }], issued: { 'date-parts': [[1996]] }, publisher: 'Penguin Classics' }
    expect(style.bibliography(letters).text).toBe('Gogh, Vincent van. 1996. Letters to Theo. Penguin Classics.')
    expect(style.citation([{ item: letters }]).text).toBe('(van Gogh 1996)')
  })

  // The style's <substitute> puts editors in a <choose>; a <names> there with no <name> of its own
  // takes the author's (CSL). ⛔ It took none, so "J. Smith, J. Doe. 2015." and "(J. Smith, J. Doe 2015)".
  it('names the editors standing in for an author as it names authors', () => {
    const edited = { type: 'book', title: 'Edited volume', editor: [{ family: 'Smith', given: 'Jane' }, { family: 'Doe', given: 'John' }], issued: { 'date-parts': [[2015]] }, publisher: 'Oxford University Press' }
    expect(style.bibliography(edited).text).toBe('Smith, Jane, and John Doe, eds. 2015. Edited Volume. Oxford University Press.')
    expect(style.citation([{ item: edited }]).text).toBe('(Smith and Doe 2015)')
    const one = { ...edited, editor: [{ family: 'Smith', given: 'Jane' }] }
    expect(style.bibliography(one).text).toBe('Smith, Jane, ed. 2015. Edited Volume. Oxford University Press.')
  })
})

// ── IEEE ─────────────────────────────────────────────────────────────────────

describe('IEEE', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'ieee.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  // IEEE sets no page-range-format: its ranges get the locale's page-range-delimiter, an en dash in
  // English and a non-breaking hyphen in French, as citeproc-js prints them. ⛔ "pp. 45-67", "[1, pp. 42-45]".
  it('gives page ranges the locale\'s delimiter', async () => {
    expect(style.bibliography(article).text).toContain('pp. 45\u201367')
    expect(style.citation([{ item: article, locator: '42-45', label: 'page' }]).text).toBe('[1, pp. 42\u201345]')
    const french = await compileAndEval(readFileSync(join(fixturesDir, 'ieee.csl'), 'utf-8'), { locale: 'fr-FR' })
    expect(french.bibliography(article).text).toContain('45\u201167')
  })

  it('compiles IEEE', () => {
    expect(style.meta.title).toContain('IEEE')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal (initials first, quotes, italic container)', () => {
    const bib = style.bibliography(article)
    // IEEE: initials before family, no inversion
    expect(bib.text).toContain('J. A. Smith')
    expect(bib.text).toContain('B. C. Jones')
    // Quoted title, the comma inside the closing quote (US English)
    expect(bib.text).toMatch(/\u201cNeural correlates of consciousness,\u201d/)
    // Italic container
    expect(bib.html).toContain('<i>Nature Neuroscience</i>')
  })

  it('formats book (italic title)', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('D. A. Norman')
    expect(bib.html).toContain('<i>The design of everyday things</i>')
    expect(bib.text).toContain('New York')
  })

  // A conference paper's year has a space before it, for its month: with no month, that space and
  // the group's ", " are one space. ⛔ They were two, "Academic Press,  2021", and the year's span
  // began with a space.
  it('formats a conference paper with no month with one space before the year', () => {
    const paper = {
      type: 'paper-conference', title: 'A paper', author: [{ family: 'Smith', given: 'Jane' }],
      'container-title': 'Proceedings of the Rehabilitation Conference', publisher: 'Academic Press', page: '45-52', 'citation-number': '3',
    }
    const noMonth = style.bibliography({ ...paper, issued: { 'date-parts': [[2021]] } })
    expect(noMonth.text).toBe('[3] J. Smith, \u201cA paper,\u201d in Proceedings of the Rehabilitation Conference, Academic Press, 2021, pp. 45\u201352.')
    expect(noMonth.html).toContain('<span class="csl-publisher">Academic Press</span>, <span class="csl-issued">2021</span>, pp.')
    expect(style.bibliography({ ...paper, issued: { 'date-parts': [[2021, 6]] } }).text).toContain('Academic Press, Jun. 2021, pp. 45\u201352.')
  })

  it('generates numeric citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('[1]')
  })

  it('generates multi-cite numeric citations', () => {
    const cit = style.citation([{ item: article }, { item: book }])
    expect(cit.text).toBe('[1], [2]')
  })
})

// ── Vancouver ────────────────────────────────────────────────────────────────

describe('Vancouver (Elsevier)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'vancouver.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Vancouver', () => {
    expect(style.meta.title).toContain('Vancouver')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal (no-space initials, no quotes)', () => {
    const bib = style.bibliography(article)
    // Vancouver: Family + initials with no space/period
    expect(bib.text).toContain('Smith JA')
    expect(bib.text).toContain('Jones BC')
    // No title quotes or case changes
    expect(bib.text).toContain('Neural correlates of consciousness')
    // Semicolon date delimiter
    expect(bib.text).toMatch(/2024;27/)
  })

  it('formats book', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman DA')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('2nd ed')
  })

  it('generates numeric citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('[1]')
  })
})

// ── HTML output ──────────────────────────────────────────────────────────────

describe('HTML structured output', () => {
  let apaStyle

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    apaStyle = await compileAndEval(csl)
  })

  it('wraps bibliography in csl-entry div', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.html).toMatch(/^<div class="csl-entry">/)
    expect(bib.html).toMatch(/<\/div>$/)
  })

  it('wraps citation in csl-citation span', () => {
    const cit = apaStyle.citation([{ item: article }])
    expect(cit.html).toMatch(/^<span class="csl-citation">/)
    expect(cit.html).toMatch(/<\/span>$/)
  })

  // A <names> label renders for every variable, on the side of the name it sits on in the style.
  // ⛔ It rendered only for a second variable onward, after the names: APA lost its "(Eds.)".
  it('labels the editors of a chapter\'s book, and the editors standing in for an author', () => {
    expect(apaStyle.bibliography(chapter).text).toBe(
      'LeCun, Y. (2016). Deep learning fundamentals. In I. Goodfellow (Ed.), Deep learning (pp. 1\u201325). MIT Press.'
    )
    const edited = { type: 'book', title: 'Edited volume', editor: [{ family: 'Smith', given: 'Jane' }, { family: 'Doe', given: 'John' }], issued: { 'date-parts': [[2015]] }, publisher: 'Oxford University Press' }
    expect(apaStyle.bibliography(edited).text).toMatch(/^Smith, J\., & Doe, J\. \(Eds\.\)\. \(2015\)\. Edited volume/)
  })

  // What stands in for an author, the editors or the title, is not printed again (CSL substitution).
  // ⛔ It was: "Edited volume (J. Smith & J. Doe, Eds.; 1st ed.)", and an anonymous book's title twice.
  it('prints the editors or the title standing in for an author once', () => {
    const edited = { type: 'book', title: 'Edited volume', editor: [{ family: 'Smith', given: 'Jane' }, { family: 'Doe', given: 'John' }], issued: { 'date-parts': [[2015]] }, publisher: 'Oxford University Press' }
    expect(apaStyle.bibliography(edited).text).toBe('Smith, J., & Doe, J. (Eds.). (2015). Edited volume. Oxford University Press.')
    expect(apaStyle.bibliography({ ...edited, edition: '1' }).text).toBe('Smith, J., & Doe, J. (Eds.). (2015). Edited volume (1st ed.). Oxford University Press.')
    expect(apaStyle.citation([{ item: edited }]).text).toBe('(Smith & Doe, 2015)')
    const anonymous = { type: 'book', title: 'Anonymous book of things', issued: { 'date-parts': [[2020]] }, publisher: 'Basic Books' }
    expect(apaStyle.bibliography(anonymous).text).toBe('Anonymous book of things. (2020). Basic Books.')
    expect(apaStyle.citation([{ item: anonymous }]).text).toBe('(Anonymous Book of Things, 2020)')
  })

  // APA abbreviates page and paragraph locators (APA 7, 8.13): <if locator="page"> tests the cite's
  // locator type. ⛔ It tested ctx.locator, never set, so APA printed "Page 42".
  it('labels page and paragraph locators as APA does', () => {
    expect(apaStyle.citation([{ item: article, locator: '42', label: 'page' }]).text).toBe('(Smith & Jones, 2024, p. 42)')
    expect(apaStyle.citation([{ item: article, locator: '42-45', label: 'page' }]).text).toBe('(Smith & Jones, 2024, pp. 42\u201345)')
    expect(apaStyle.citation([{ item: article, locator: '12', label: 'paragraph' }]).text).toBe('(Smith & Jones, 2024, para. 12)')
    expect(apaStyle.citation([{ item: article, locator: '3', label: 'chapter' }]).text).toBe('(Smith & Jones, 2024, Chapter 3)')
  })

  it('escapes HTML entities in text content', () => {
    const itemWithHtml = {
      ...article,
      author: [{ family: 'O\'Brien', given: 'Jane' }, { literal: 'Smith & <Sons>' }],
      title: 'A < B & C > D',
    }
    const bib = apaStyle.bibliography(itemWithHtml)
    expect(bib.html).toContain('Smith &amp; &lt;Sons&gt;')
    expect(bib.html).toContain('&lt; B &amp; C &gt;')
    // Text output should NOT be escaped. A name's apostrophe is a curly one, as a title's is
    expect(bib.text).toContain('O’Brien, J., & Smith & <Sons>')
    expect(bib.html).toContain('O’Brien')
    expect(bib.text).toContain('A < B & C > D')
  })

  it('auto-links DOI URLs', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.html).toContain('<a class="csl-doi" href="https://doi.org/10.1038/nn.2024">')
    expect(bib.html).toContain('</a>')
  })

  it('applies italic formatting to container titles', () => {
    const bib = apaStyle.bibliography(article)
    // Container title gets semantic span + italic wrapping
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
    expect(bib.html).toContain('csl-container-title')
  })

  it('strips formatting tokens from text output', () => {
    const bib = apaStyle.bibliography(article)
    // Text should have no PUA characters
    expect(bib.text).not.toMatch(/[\uE000-\uE007]/)
  })

  it('returns structured parts', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.parts.title).toBe('Neural correlates of consciousness')
    expect(bib.parts.doi).toBe('10.1038/nn.2024')
    expect(bib.parts.year).toBe('2024')
    expect(bib.parts.container).toBe('Nature Neuroscience')
    expect(bib.parts.volume).toBe('27')
    expect(bib.parts.issue).toBe('3')
  })

  it('returns extracted links', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.links.doi).toBe('https://doi.org/10.1038/nn.2024')
    expect(bib.links.url).toBeNull()
  })

  it('auto-links non-DOI URLs', () => {
    const webItem = {
      type: 'webpage',
      title: 'Test page',
      author: [{ family: 'Test', given: 'A' }],
      issued: { 'date-parts': [[2024]] },
      URL: 'https://example.com/page',
    }
    const bib = apaStyle.bibliography(webItem)
    expect(bib.html).toContain('<a class="csl-url" href="https://example.com/page">')
  })

  it('adds semantic CSS classes for each variable', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.html).toContain('class="csl-author"')
    expect(bib.html).toContain('class="csl-issued"')
    expect(bib.html).toContain('class="csl-title"')
    expect(bib.html).toContain('class="csl-container-title"')
    expect(bib.html).toContain('class="csl-volume"')
    expect(bib.html).toContain('class="csl-issue"')
    expect(bib.html).toContain('class="csl-page"')
    expect(bib.html).toContain('class="csl-DOI"')
  })

  it('semantic spans do not appear in text output', () => {
    const bib = apaStyle.bibliography(article)
    expect(bib.text).not.toMatch(/csl-/)
    expect(bib.text).not.toMatch(/[\uE020-\uE022]/)
  })
})

// ── Harvard (Cite Them Right 12th edition) ──────────────────────────────────

describe('Harvard - Cite Them Right 12th edition', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'harvard.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Harvard', () => {
    expect(
      style.meta.title.includes('Harvard') || style.meta.title.includes('Cite Them Right')
    ).toBe(true)
    expect(style.meta.class).toBe('in-text')
  })

  // initialize-with=".": the initials follow each other, "J.A." ⛔ "Smith, J. A. and Jones, B. C."
  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toBe(
      'Smith, J.A. and Jones, B.C. (2024) \u201cNeural correlates of consciousness,\u201d Nature Neuroscience, 27(3), pp. 45\u201367. Available at: https://doi.org/10.1038/nn.2024.'
    )
  })

  // The style names no default locale, so it renders in the processor's: US English above. Its own
  // en-GB block, the locale's single quotes and its punctuation outside them apply in British English.
  it('a locale asked for wins over a style\'s own default-locale', async () => {
    const mla = readFileSync(join(fixturesDir, 'mla.csl'), 'utf-8') // default-locale="en-US"
    const german = await compileAndEval(mla, { locale: 'de-DE' })
    expect(german.bibliography(article).text).toContain('Smith, John Andrew, und Barbara Carol Jones')
    // An item with no language is in the locale's, German: CSL title-cases English only. The
    // article in English is. ⛔ "„Neural Correlates of Consciousness“" for both
    expect(german.bibliography(article).text).toContain('\u201eNeural correlates of consciousness\u201c')
    expect(german.bibliography({ ...article, language: 'en' }).text).toContain('\u201eNeural Correlates of Consciousness\u201c')
  })

  it('formats article-journal bibliography in British English (en-GB)', async () => {
    const csl = readFileSync(join(fixturesDir, 'harvard.csl'), 'utf-8')
    const british = await compileAndEval(csl, { locale: 'en-GB' })
    expect(british.bibliography(article).text).toBe(
      'Smith, J.A. and Jones, B.C. (2024) \u2018Neural correlates of consciousness\u2019, Nature Neuroscience, 27(3), pp. 45\u201367. Available at: https://doi.org/10.1038/nn.2024.'
    )
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toBe(
      'Norman, D.A. (2013) The design of everyday things. 2nd ed. New York: Basic Books.'
    )
  })

  it('generates author-date citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones, 2024)')
  })

  it('renders italic container title and semantic spans in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>Nature Neuroscience</i>')
    expect(bib.html).toMatch(/^<div class="csl-entry">/)
    expect(bib.html).toContain('class="csl-container-title"')
  })

  it('auto-links DOI in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<a class="csl-doi" href="https://doi.org/10.1038/nn.2024">')
  })
})

// ── AMA (American Medical Association 11th edition) ─────────────────────────

describe('AMA 11th edition', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'ama.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles AMA', () => {
    expect(style.meta.title).toContain('AMA')
  })

  // AMA's own <locale xml:lang="en"> makes the page-range delimiter a hyphen, as AMA 11 writes ranges
  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toBe(
      '1. Smith JA, Jones BC. Neural correlates of consciousness. Nature Neuroscience. 2024;27(3):45-67. doi:10.1038/nn.2024'
    )
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman DA')
    expect(bib.text).toContain('Design of Everyday Things')
    expect(bib.text).toContain('2nd ed')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('2013')
  })

  it('uses no-space initials (JA not J. A.)', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith JA')
    expect(bib.text).toContain('Jones BC')
    expect(bib.text).not.toContain('J. A.')
  })

  it('generates numeric citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('1')
  })

  it('renders italic container title in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
    expect(bib.html).toContain('class="csl-container-title"')
  })
})

// ── Nature ──────────────────────────────────────────────────────────────────

describe('Nature', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'nature.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Nature', () => {
    expect(style.meta.title).toBe('Nature')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toBe(
      '1. Smith, J. A. & Jones, B. C. Neural correlates of consciousness. Nature Neuroscience 27, 45\u201367 (2024).'
    )
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, D. A.')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('New York')
    expect(bib.text).toContain('2013')
  })

  it('generates numeric citations (superscript in HTML)', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('1')
    expect(cit.html).toMatch(/<sup>/)
  })

  it('renders italic container title and semantic spans in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
    expect(bib.html).toContain('class="csl-entry"')
  })
})

// ── Science ─────────────────────────────────────────────────────────────────

describe('Science', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'science.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Science', () => {
    expect(style.meta.title).toBe('Science')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toBe(
      '1. J. A. Smith, B. C. Jones, Neural correlates of consciousness. Nature Neuroscience 27, 45\u201367 (2024).'
    )
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('D. A. Norman')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('New York')
    expect(bib.text).toContain('ed. 2')
    expect(bib.text).toContain('2013')
  })

  it('generates numeric citations in parens', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(1)')
  })

  it('renders italic container title in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
    expect(bib.html).toMatch(/^<div class="csl-entry">/)
  })
})

// ── ACS (American Chemical Society) ─────────────────────────────────────────

describe('ACS', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'acs.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles ACS', () => {
    expect(style.meta.title).toContain('ACS')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith, J. A.; Jones, B. C.')
    expect(bib.text).toContain('Neural Correlates of Consciousness')
    expect(bib.text).toContain('Nature Neuroscience 2024')
    expect(bib.text).toContain('27 (3)')
    expect(bib.text).toContain('45\u201367')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, D. A.')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('New York')
    expect(bib.text).toContain('2013')
  })

  it('generates numeric superscript citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('1')
    expect(cit.html).toMatch(/<sup>/)
  })

  it('renders italic container title and semantic spans in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
    expect(bib.html).toContain('class="csl-container-title"')
  })

  it('uses semicolon-separated author names', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toMatch(/Smith, J\. A\.; Jones, B\. C\./)
  })
})

// ── Chicago Note-Bibliography ────────────────────────────────────────────────

describe('Chicago Notes-Bibliography 16th edition', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'chicago-note-bibliography.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Chicago Notes', () => {
    expect(style.meta.title).toContain('Chicago')
    expect(style.meta.class).toBe('note')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith, John Andrew')
    expect(bib.text).toContain('Jones')
    expect(bib.text).toContain('Neural Correlates of Consciousness')
    expect(bib.html).toContain('<i>Nature Neuroscience</i>')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, Donald Arthur')
    expect(bib.text).toContain('Design of Everyday Things')
    expect(bib.text).toContain('Basic Books')
    expect(bib.text).toContain('2013')
  })

  it('generates note-style citations (full reference in note)', () => {
    const cit = style.citation([{ item: article }])
    // Note style: citation is a full reference, not just (Author Year)
    expect(cit.text).toContain('Smith')
    expect(cit.text).toContain('Neural Correlates of Consciousness')
    expect(cit.text).toContain('Nature Neuroscience')
  })

  it('formats chapter with editor', () => {
    const bib = style.bibliography(chapter)
    expect(bib.text).toContain('LeCun')
    expect(bib.text).toContain('Deep Learning Fundamentals')
    expect(bib.text).toContain('MIT Press')
  })

  it('renders semantic CSS classes in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
    expect(bib.html).toContain('class="csl-author"')
    expect(bib.html).toContain('class="csl-title"')
  })
})

// ── Springer Basic (Author-Date) ────────────────────────────────────────────

describe('Springer Basic (author-date)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'springer-basic-author-date.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Springer Basic', () => {
    expect(style.meta.title).toContain('Springer')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith JA')
    expect(bib.text).toContain('Jones BC')
    expect(bib.text).toContain('(2024)')
    expect(bib.text).toContain('Neural correlates of consciousness')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman DA')
    expect(bib.text).toContain('(2013)')
    expect(bib.text).toContain('design of everyday things')
    expect(bib.text).toContain('Basic Books')
  })

  it('generates author-date citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones 2024)')
  })

  it('renders HTML with semantic spans', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
    expect(bib.html).toContain('class="csl-author"')
  })
})

// ── Elsevier Harvard ─────────────────────────────────────────────────────────

describe('Elsevier Harvard', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'elsevier-harvard.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Elsevier Harvard', () => {
    expect(style.meta.title).toContain('Elsevier')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    // initialize-with=".": "J.A." ⛔ "Smith, J. A."
    expect(bib.text).toContain('Smith, J.A.')
    expect(bib.text).toContain('Jones, B.C.')
    expect(bib.text).toContain('2024')
    expect(bib.text).toContain('Neural correlates of consciousness')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, D.A.')
    expect(bib.text).toContain('2013')
    expect(bib.text).toContain('design of everyday things')
    expect(bib.text).toContain('Basic Books')
  })

  it('generates author-date citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones, 2024)')
  })

  it('auto-links DOI in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<a class="csl-doi" href="https://doi.org/10.1038/nn.2024">')
  })
})

// ── ABNT (NBR 6023 — Brazilian standard) ─────────────────────────────────────

describe('ABNT (Associação Brasileira de Normas Técnicas)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'abnt.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles ABNT', () => {
    expect(style.meta.title).toContain('Brasileira')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal with uppercase authors', () => {
    const bib = style.bibliography(article)
    // ABNT uses uppercase family names
    expect(bib.text).toContain('SMITH')
    expect(bib.text).toContain('JONES')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  // The volume's prefix " v. " and the issue's " n. " follow a group's ", ": one space each.
  // ⛔ Two: "Nature Neuroscience,  v. 27,  n. 3".
  it('formats article-journal with one space after each comma', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toBe('SMITH, John Andrew; JONES, Barbara Carol. Neural correlates of consciousness. Nature Neuroscience, v. 27, n. 3, p. 45\u201367, 2024.')
    expect(bib.html).toContain('<b>Nature Neuroscience</b></span>, <span class="csl-volume">v. 27</span>, <span class="csl-issue">n. 3</span>')
  })

  // The family name-part's uppercase takes a literal name (an institution's) too, as ABNT has it;
  // not a name's suffix, nor its dropping particle, which follows the given name (CSL).
  // ⛔ "World Health Organization." and "KING JR., Martin Luther; VON HUMBOLDT, Alexander."
  it('prints an institution in uppercase, and a suffix and a dropping particle after the given name', () => {
    const report = { type: 'report', title: 'World health statistics', author: [{ literal: 'World Health Organization' }], issued: { 'date-parts': [[2022]] }, publisher: 'WHO Press', 'publisher-place': 'Geneva' }
    expect(style.bibliography(report).text).toBe('WORLD HEALTH ORGANIZATION. World health statistics. Geneva: WHO Press, 2022.')
    const letters = { type: 'book', title: 'Letters on science', author: [{ family: 'King', given: 'Martin Luther', suffix: 'Jr.' }, { family: 'Humboldt', given: 'Alexander', 'dropping-particle': 'von' }], issued: { 'date-parts': [[2001]] }, publisher: 'Particle Press' }
    expect(style.bibliography(letters).text).toBe('KING, Martin Luther, Jr.; HUMBOLDT, Alexander von. Letters on science. [S.l.]: Particle Press, 2001.')
    expect(style.citation([{ item: letters }]).text).toBe('(King; Humboldt, 2001)')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('NORMAN')
    expect(bib.text).toContain('design of everyday things')
    expect(bib.text).toContain('Basic Books')
  })

  it('generates in-text citations with semicolons', () => {
    const cit = style.citation([{ item: article }])
    // ABNT: (SMITH; JONES, 2024) — uppercase with semicolons
    expect(cit.text).toContain('Smith')
    expect(cit.text).toContain('2024')
  })

  it('uses pt-BR locale for labels', () => {
    const bib = style.bibliography(book)
    // ABNT uses Portuguese labels: "ed." for edition
    expect(bib.text).toContain('ed.')
  })

  it('renders semantic CSS classes', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
    expect(bib.html).toContain('class="csl-author"')
  })
})

// ── Cell ─────────────────────────────────────────────────────────────────────

describe('Cell', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'cell.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Cell', () => {
    expect(style.meta.title).toBe('Cell')
    expect(style.meta.class).toBe('in-text')
  })

  it('formats article-journal bibliography', () => {
    const bib = style.bibliography(article)
    // initialize-with=".": "J.A." ⛔ "Smith, J. A."
    expect(bib.text).toContain('Smith, J.A.')
    expect(bib.text).toContain('Jones, B.C.')
    expect(bib.text).toContain('(2024)')
    expect(bib.text).toContain('Neural correlates of consciousness')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, D.A.')
    expect(bib.text).toContain('(2013)')
    expect(bib.text).toContain('design of everyday things')
  })

  it('generates numeric citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('1')
  })

  it('renders DOI link in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<a class="csl-doi" href="https://doi.org/10.1038/nn.2024">')
  })

  it('renders italic container title in HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('<i>')
    expect(bib.html).toContain('Nature Neuroscience')
  })
})

// ── APSA (American Political Science Association) ────────────────────────────

describe('APSA', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'american-political-science-association.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles APSA', () => {
    expect(style.meta.title).toContain('APSA')
    expect(style.meta.class).toBe('in-text')
  })

  it('exposes disambiguation settings in meta', () => {
    expect(style.meta.disambiguateAddGivenname).toBe(true)
    expect(style.meta.disambiguateAddNames).toBe(true)
    expect(style.meta.givennameDisambiguationRule).toBe('primary-name')
    expect(style.meta.collapse).toBe('year')
  })

  it('formats article bibliography with full names', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith, John Andrew')
    expect(bib.text).toContain('Barbara Carol Jones')
    expect(bib.text).toContain('2024')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book with edition', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, Donald Arthur')
    expect(bib.text).toContain('2013')
    expect(bib.text).toContain('2nd ed')
  })

  it('generates author-date citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones 2024)')
  })

  it('renders semantic HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
    expect(bib.html).toContain('class="csl-author"')
  })
})

// ── ASA (American Sociological Association) ──────────────────────────────────

describe('ASA', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'american-sociological-association.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles ASA', () => {
    expect(style.meta.title).toContain('ASA')
    expect(style.meta.class).toBe('in-text')
  })

  it('exposes by-cite disambiguation', () => {
    expect(style.meta.disambiguateAddGivenname).toBe(true)
    expect(style.meta.givennameDisambiguationRule).toBe('by-cite')
    expect(style.meta.collapse).toBe('year')
  })

  it('formats article bibliography', () => {
    const bib = style.bibliography(article)
    expect(bib.text).toContain('Smith, John Andrew')
    expect(bib.text).toContain('Barbara Carol Jones')
    expect(bib.text).toContain('2024')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('generates author-date citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith and Jones 2024)')
  })

  it('renders DOI link', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('csl-doi')
  })
})

// ── Annual Reviews (author-date) ────────────────────────────────────────────

describe('Annual Reviews', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'annual-reviews-author-date.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles Annual Reviews', () => {
    expect(style.meta.title).toContain('Annual Review')
    expect(style.meta.class).toBe('in-text')
  })

  it('exposes year-suffix-ranged collapse', () => {
    expect(style.meta.collapse).toBe('year-suffix-ranged')
    expect(style.meta.disambiguateAddYearSuffix).toBe(true)
  })

  it('formats article with compact initials', () => {
    const bib = style.bibliography(article)
    // Annual Reviews uses "Smith JA" style initials
    expect(bib.text).toContain('Smith JA')
    expect(bib.text).toContain('Jones BC')
    expect(bib.text).toContain('2024')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman DA')
    expect(bib.text).toContain('2013')
  })

  it('generates author-date citations with ampersand', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith & Jones 2024)')
  })
})

// ── RSC (Royal Society of Chemistry) ────────────────────────────────────────

describe('RSC', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'royal-society-of-chemistry.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles RSC', () => {
    expect(style.meta.title).toContain('Royal Society of Chemistry')
    expect(style.meta.class).toBe('in-text')
  })

  it('exposes numeric collapse', () => {
    expect(style.meta.collapse).toBe('citation-number')
  })

  it('formats article with spaced initials', () => {
    const bib = style.bibliography(article)
    // RSC: "J. A. Smith and B. C. Jones"
    expect(bib.text).toContain('J. A. Smith')
    expect(bib.text).toContain('B. C. Jones')
    expect(bib.text).toContain('2024')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book bibliography', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('D. A. Norman')
    expect(bib.text).toContain('2013')
    expect(bib.text).toContain('design of everyday things')
  })

  it('generates bare numeric citations', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('1')
  })

  it('renders semantic HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
  })
})

// ── DGPs (Deutsche Gesellschaft für Psychologie) ────────────────────────────

describe('DGPs (German psychology)', () => {
  let style

  beforeAll(async () => {
    const csl = readFileSync(join(fixturesDir, 'deutsche-gesellschaft-fur-psychologie.csl'), 'utf-8')
    style = await compileAndEval(csl)
  })

  it('compiles DGPs', () => {
    expect(style.meta.title).toContain('Deutsche Gesellschaft')
    expect(style.meta.class).toBe('in-text')
  })

  it('exposes German locale and disambiguation', () => {
    expect(style.meta.disambiguateAddGivenname).toBe(true)
    expect(style.meta.disambiguateAddNames).toBe(true)
    expect(style.meta.collapse).toBe('year')
  })

  it('formats article with German locale', () => {
    const bib = style.bibliography(article)
    // DGPs uses initials: "Smith, J. A."
    expect(bib.text).toContain('Smith, J. A.')
    expect(bib.text).toContain('Jones, B. C.')
    expect(bib.text).toContain('(2024)')
    expect(bib.text).toContain('Nature Neuroscience')
  })

  it('formats book with German terms', () => {
    const bib = style.bibliography(book)
    expect(bib.text).toContain('Norman, D. A.')
    expect(bib.text).toContain('(2013)')
    // German "Auflage" for edition
    expect(bib.text).toContain('Auflage')
  })

  it('generates author-date citations with ampersand', () => {
    const cit = style.citation([{ item: article }])
    expect(cit.text).toBe('(Smith & Jones, 2024)')
  })

  it('renders semantic CSS and proper HTML', () => {
    const bib = style.bibliography(article)
    expect(bib.html).toContain('class="csl-entry"')
    expect(bib.html).toContain('class="csl-author"')
    expect(bib.html).toContain('class="csl-title"')
  })
})

// ── Bibliography order ───────────────────────────────────────────────────────

describe('bibliography order', () => {
  const styles = {}

  beforeAll(async () => {
    for (const name of ['apa', 'chicago-author-date', 'mla']) {
      styles[name] = await compileAndEval(readFileSync(join(fixturesDir, `${name}.csl`), 'utf-8'))
    }
  })

  const order = (style, items) => items.slice()
    .sort((a, b) => style.bibliographySort(a, b, {}))
    .map((item) => style.bibliography(item).text)

  const authored = { type: 'book', title: 'Patterns of thought', author: [{ family: 'Zeta', given: 'Zoe' }], issued: { 'date-parts': [[2019]] }, publisher: 'Academic Press' }
  const edited = { type: 'book', title: 'Collected essays', editor: [{ family: 'Adams', given: 'Alice' }], issued: { 'date-parts': [[2018]] }, publisher: 'Academic Press' }
  const anonymous = { type: 'book', title: 'Middle of things', issued: { 'date-parts': [[2020]] }, publisher: 'Academic Press' }

  // A key is the text its macro renders (CSL), without the markers for italics or a variable's span.
  // ⛔ They were in it, compared by code unit: APA listed "Middle of things" first and Adams's book
  // last, Chicago and MLA listed Zeta, then Adams, then "Middle of Things".
  it('sorts an edited book by its editors and a work with no author by its title, among the authored works', () => {
    expect(order(styles.apa, [authored, edited, anonymous])).toEqual([
      'Adams, A. (Ed.). (2018). Collected essays. Academic Press.',
      'Middle of things. (2020). Academic Press.',
      'Zeta, Z. (2019). Patterns of thought. Academic Press.',
    ])
    expect(order(styles['chicago-author-date'], [authored, edited, anonymous])).toEqual([
      'Adams, Alice, ed. 2018. Collected Essays. Academic Press.',
      'Middle of Things. 2020. Academic Press.',
      'Zeta, Zoe. 2019. Patterns of Thought. Academic Press.',
    ])
    expect(order(styles.mla, [authored, edited, anonymous])).toEqual([
      'Adams, Alice, editor. Collected Essays. Academic Press, 2018.',
      'Middle of Things. Academic Press, 2020.',
      'Zeta, Zoe. Patterns of Thought. Academic Press, 2019.',
    ])
  })

  // Keys compare in the locale's collation, case and accents aside, as citeproc-js compares them.
  // ⛔ By code unit: Ellis, Zola, adidas AG, Émond.
  it('sorts case and accents aside', () => {
    const items = [
      { type: 'book', title: 'Letters', author: [{ family: 'Zola', given: 'Émile' }], issued: { 'date-parts': [[2001]] }, publisher: 'Gallimard' },
      { type: 'book', title: 'Mémoires', author: [{ family: 'Émond', given: 'Louise' }], issued: { 'date-parts': [[2003]] }, publisher: 'Boréal' },
      { type: 'report', title: 'Annual report', author: [{ literal: 'adidas AG' }], issued: { 'date-parts': [[2022]] } },
      { type: 'book', title: 'Notes', author: [{ family: 'Ellis', given: 'Anne' }], issued: { 'date-parts': [[2002]] }, publisher: 'Faber' },
    ]
    expect(order(styles.apa, items)).toEqual([
      'adidas AG. (2022). Annual report.',
      'Ellis, A. (2002). Notes. Faber.',
      'Émond, L. (2003). Mémoires. Boréal.',
      'Zola, É. (2001). Letters. Gallimard.',
    ])
  })

  // A number compares by its value. ⛔ Volume 10 came before volume 2.
  it('sorts volume 2 before volume 10', () => {
    const volume = (n) => ({ type: 'book', title: 'Collected works', author: [{ family: 'Freud', given: 'Sigmund' }], volume: n, issued: { 'date-parts': [[1955]] }, publisher: 'Hogarth Press' })
    expect(order(styles.apa, [volume('10'), volume('2')])).toEqual([
      'Freud, S. (1955). Collected works (Vol. 2). Hogarth Press.',
      'Freud, S. (1955). Collected works (Vol. 10). Hogarth Press.',
    ])
  })

  // Each name sorts in full before the next, "nothing precedes something" (APA 7th ed., 9.46-9.47):
  // J. Smith before J. A. Smith, whoever follows them. citeproc-js puts J. A. Smith first: in its
  // key the names follow each other with a comma between, which its collation ignores, and "A." of
  // "Smith, J. A." sorts before "Jones" of "Smith, J., Jones". ⛔ J. A. Smith's 2024 article came
  // first, then J. Smith's, then J. A. Smith's book of 2015.
  it('sorts by the first author\'s name in full before the next author\'s', () => {
    const items = [
      { type: 'article-journal', title: 'Neural correlates of consciousness', author: [{ family: 'Smith', given: 'John Andrew' }, { family: 'Jones', given: 'Barbara Carol' }], issued: { 'date-parts': [[2024]] }, 'container-title': 'Nature Neuroscience', volume: '27' },
      { type: 'article-journal', title: 'Why do we cite?', author: [{ family: 'Smith', given: 'John' }, { family: 'Jones', given: 'Barbara' }, { family: 'Brown', given: 'Charles' }], issued: { 'date-parts': [[2019]] }, 'container-title': 'Journal of Documentation', volume: '75' },
      { type: 'book', title: 'Edited volume on methods', editor: [{ family: 'Smith', given: 'John Andrew' }, { family: 'Jones', given: 'Barbara Carol' }], issued: { 'date-parts': [[2015]] }, publisher: 'Oxford University Press' },
    ]
    expect(order(styles.apa, items)).toEqual([
      'Smith, J., Jones, B., & Brown, C. (2019). Why do we cite? Journal of Documentation, 75.',
      'Smith, J. A., & Jones, B. C. (Eds.). (2015). Edited volume on methods. Oxford University Press.',
      'Smith, J. A., & Jones, B. C. (2024). Neural correlates of consciousness. Nature Neuroscience, 27.',
    ])
  })
})

// ── Groups ───────────────────────────────────────────────────────────────────

describe('groups', () => {
  const styles = {}

  beforeAll(async () => {
    for (const name of ['elsevier-harvard', 'american-sociological-association', 'deutsche-gesellschaft-fur-psychologie']) {
      styles[name] = await compileAndEval(readFileSync(join(fixturesDir, `${name}.csl`), 'utf-8'))
    }
  })

  // Elsevier Harvard's edition is a group around a <choose> and the "ed" text: with no edition, the
  // group calls only an empty variable. ⛔ "The design of everyday things, ed. Basic Books"
  it('prints no edition for a book without one', () => {
    const { edition, ...plain } = book
    expect(styles['elsevier-harvard'].bibliography(plain).text).toBe('Norman, D.A., 2013. The design of everyday things. Basic Books, New York.')
    expect(styles['elsevier-harvard'].bibliography(book).text).toBe('Norman, D.A., 2013. The design of everyday things, 2nd ed. Basic Books, New York.')
  })

  // The "no date" term and the year suffix are a group; one the registry has not given does not
  // suppress it. ⛔ "Doe, Jane. Undated Work.", "(Doe)"; "Doe, J.Undated work.", "(Doe)"
  it('prints "n.d." for an undated work', () => {
    const undated = { type: 'book', title: 'Undated work', author: [{ family: 'Doe', given: 'Jane' }], publisher: 'Somewhere Press' }
    const asa = styles['american-sociological-association']
    expect(asa.bibliography(undated).text).toBe('Doe, Jane. n.d. Undated Work. Somewhere Press.')
    expect(asa.citation([{ item: undated }]).text).toBe('(Doe n.d.)')
    const dgps = styles['deutsche-gesellschaft-fur-psychologie']
    expect(dgps.bibliography(undated).text).toBe('Doe, J. (n. d.). Undated work. Somewhere Press.')
    expect(dgps.citation([{ item: undated }]).text).toBe('(Doe, n. d.)')
  })
})

// ── Short forms ──────────────────────────────────────────────────────────────

// A style's form="short" prints the item's short form, the long form when it has none (CSL).
describe('short forms', () => {
  const styles = {}

  beforeAll(async () => {
    for (const name of ['apa', 'ieee', 'vancouver', 'nature']) {
      styles[name] = await compileAndEval(readFileSync(join(fixturesDir, `${name}.csl`), 'utf-8'))
    }
  })

  // ⛔ "(Anonymous Book of Things: A Subtitle, 2020)"
  it('cites a work with no author by its short title in APA', () => {
    const anonymous = { type: 'book', title: 'Anonymous book of things: A subtitle', 'title-short': 'Anonymous book of things', issued: { 'date-parts': [[2020]] }, publisher: 'Basic Books' }
    expect(styles.apa.citation([{ item: anonymous }]).text).toBe('(Anonymous Book of Things, 2020)')
    expect(styles.apa.bibliography(anonymous).text).toBe('Anonymous book of things: A subtitle. (2020). Basic Books.')
  })

  // ⛔ "Nature Neuroscience", in each
  it('abbreviates the journal in IEEE, Vancouver and Nature, and not in APA', () => {
    const abbreviated = { ...article, 'container-title-short': 'Nat. Neurosci.' }
    expect(styles.ieee.bibliography(abbreviated).text).toBe('[1] J. A. Smith and B. C. Jones, \u201cNeural correlates of consciousness,\u201d Nat. Neurosci., vol. 27, no. 3, pp. 45\u201367, 2024, doi: 10.1038/nn.2024.')
    expect(styles.vancouver.bibliography(abbreviated).text).toBe('[1] Smith JA, Jones BC. Neural correlates of consciousness. Nat Neurosci 2024;27:45\u201367. https://doi.org/10.1038/nn.2024.')
    expect(styles.nature.bibliography(abbreviated).text).toBe('1. Smith, J. A. & Jones, B. C. Neural correlates of consciousness. Nat. Neurosci. 27, 45\u201367 (2024).')
    expect(styles.apa.bibliography(abbreviated).text).toContain('Nature Neuroscience, 27(3)')
  })
})

// ── Initials ─────────────────────────────────────────────────────────────────

describe('initials', () => {
  const styles = {}

  beforeAll(async () => {
    for (const name of ['ama', 'springer-basic-author-date']) {
      styles[name] = await compileAndEval(readFileSync(join(fixturesDir, `${name}.csl`), 'utf-8'))
    }
  })

  // AMA's initialize-with-hyphen="false": a hyphenated given name's initials together, as citeproc-js
  // prints them. ⛔ "Sartre J-P"
  it('joins a hyphenated given name\'s initials where the style says', () => {
    const item = { id: 'h', type: 'article-journal', title: 'Hyphenated given names', author: [{ family: 'Sartre', given: 'Jean-Paul' }, { family: 'Lévi-Strauss', given: 'Claude' }], 'container-title': 'Les Temps Modernes', volume: '15', page: '1-30', issued: { 'date-parts': [[1960]] }, 'citation-number': 1 }
    expect(styles.ama.bibliography(item).text).toBe('1. Sartre JP, Lévi-Strauss C. Hyphenated given names. Les Temps Modernes. 1960;15:1-30.')
  })

  // initialize-with="": a suffix's abbreviation has no period either, as citeproc-js prints it.
  // ⛔ "King ML Jr. (1964)"
  it('gives a suffix initialize-with', () => {
    const item = { id: 'k', type: 'book', title: 'Stride toward freedom', author: [{ family: 'King', given: 'Martin Luther', suffix: 'Jr.' }], issued: { 'date-parts': [[1958]] }, publisher: 'Harper & Row' }
    expect(styles['springer-basic-author-date'].bibliography(item).text).toBe('King ML Jr (1958) Stride toward freedom. Harper & Row')
  })
})
