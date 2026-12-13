import { describe, it, expect, beforeAll } from 'vitest'
import { compile } from '../src/compile.js'
import { readFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const fixturesDir = join(__dirname, '..', '..', '..', 'test', 'fixtures')

/**
 * Helper: compile a CSL string and evaluate the resulting module.
 * Returns the module's exports (meta, bibliography, citation).
 */
async function compileAndEval(cslXml) {
  const { code } = compile(cslXml)
  // Replace the import to point to the local core package using absolute path
  const corePath = join(__dirname, '..', '..', 'core', 'src', 'index.js')
  const adjustedCode = code.replace(
    "'@citestyle/core'",
    `'${corePath}'`
  )
  // Write to a temp file and import
  const { writeFileSync, mkdirSync } = await import('node:fs')
  const tmpDir = join(__dirname, '..', '..', '..', 'test', '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `test-${Date.now()}-${Math.random().toString(36).slice(2)}.js`)
  writeFileSync(tmpFile, adjustedCode)
  // Imported, the module is no longer needed on disk: test/.tmp kept every one, run after run
  try { return await import(tmpFile) } finally { rmSync(tmpFile, { force: true }) }
}

const simpleStyle = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"
       initialize-with=". " names-delimiter=", ">
  <info>
    <title>Simple Test Style</title>
    <id>http://example.com/simple</id>
  </info>
  <macro name="author">
    <names variable="author">
      <name and="symbol" delimiter-precedes-last="always" name-as-sort-order="all"/>
    </names>
  </macro>
  <macro name="issued">
    <date variable="issued">
      <date-part name="year"/>
    </date>
  </macro>
  <citation>
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=", ">
        <names variable="author">
          <name and="symbol" form="short"/>
        </names>
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </group>
    </layout>
  </citation>
  <bibliography>
    <layout>
      <group delimiter=". ">
        <text macro="author"/>
        <text macro="issued" prefix="(" suffix=")"/>
        <text variable="title" font-style="italic"/>
      </group>
    </layout>
  </bibliography>
</style>`

describe('compile', () => {
  it('compiles a simple style and returns code + meta', () => {
    const { code, meta } = compile(simpleStyle)
    expect(meta.id).toBe('simple')
    expect(meta.title).toBe('Simple Test Style')
    expect(meta.class).toBe('in-text')
    expect(code).toContain('export function bibliography')
    expect(code).toContain('export function citation')
    expect(code).toContain('export const meta')
  })

  it('generates working bibliography function', async () => {
    const style = await compileAndEval(simpleStyle)
    const item = {
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] },
    }
    const result = style.bibliography(item)
    expect(result.text).toContain('Smith, J.')
    expect(result.text).toContain('2024')
    expect(result.text).toContain('Test Article')
    expect(result).toHaveProperty('html')
    expect(result).toHaveProperty('parts')
    expect(result).toHaveProperty('links')
  })

  it('generates working citation function', async () => {
    const style = await compileAndEval(simpleStyle)
    const item = {
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] },
    }
    const result = style.citation([{ item }])
    expect(result.text).toBe('(Smith, 2024)')
  })

  it('handles group suppression (empty variables)', async () => {
    const style = await compileAndEval(simpleStyle)
    const item = {
      type: 'article-journal',
      title: 'No Author Article',
      issued: { 'date-parts': [[2024]] },
    }
    const result = style.bibliography(item)
    // Should not have empty segments or dangling delimiters
    expect(result.text).not.toContain('. .')
    expect(result.text).toContain('2024')
  })

  it('handles multiple authors with et-al', async () => {
    const csl = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"
       initialize-with=". ">
  <info><title>Et Al Test</title><id>test</id></info>
  <bibliography et-al-min="3" et-al-use-first="1">
    <layout>
      <names variable="author">
        <name and="symbol" name-as-sort-order="all"/>
      </names>
    </layout>
  </bibliography>
</style>`
    const style = await compileAndEval(csl)
    const item = {
      type: 'article-journal',
      author: [
        { family: 'A', given: 'X' },
        { family: 'B', given: 'Y' },
        { family: 'C', given: 'Z' },
      ],
    }
    const result = style.bibliography(item)
    expect(result.text).toContain('A, X.')
    expect(result.text).toContain('et al.')
    expect(result.text).not.toContain('B')
  })
})

// CSL 1.0.2: "Substituted variables are suppressed in the rest of the output to prevent duplication."
// ⛔ They were not: an edited book printed its editors as its author and again as its editors, and an
// anonymous work printed its title twice.
describe('substitution', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Substitution Test</title><id>substitution</id></info>
  <locale>
    <terms>
      <term name="editor"></term>
      <term name="author">Author Term Value</term>
    </terms>
  </locale>
  <macro name="author">
    <names variable="author">
      <name/>
      <substitute>
        <names variable="editor"/>
        <text variable="title" font-style="italic"/>
      </substitute>
    </names>
  </macro>
  <citation>
    <layout delimiter="; ">
      <group delimiter=" ">
        <text value="by"/>
        <names variable="author">
          <name/>
          <substitute>
            <names variable="editor"/>
            <text variable="title" font-style="italic"/>
          </substitute>
        </names>
      </group>
      <text variable="title" quotes="true" prefix=", "/>
    </layout>
  </citation>
  <bibliography>
    <layout suffix=".">
      <group delimiter=". ">
        <text macro="author"/>
        <text variable="title"/>
        <names variable="editor">
          <label form="verb" suffix=" "/>
          <name/>
        </names>
        <group delimiter=" ">
          <text value="Title:"/>
          <text variable="title"/>
        </group>
        <group delimiter=" ">
          <group><text value="Content:"/></group>
          <names variable="translator">
            <substitute>
              <text term="editor"/>
              <text term="author"/>
            </substitute>
          </names>
        </group>
      </group>
    </layout>
  </bibliography>
</style>`
  const edited = { type: 'book', title: 'Edited volume', editor: [{ family: 'Smith', given: 'Jane' }] }
  const authored = { type: 'book', title: 'Authored book', author: [{ family: 'Doe', given: 'John' }], editor: [{ family: 'Smith', given: 'Jane' }] }
  const anonymous = { type: 'book', title: 'Anonymous book' }
  let s

  beforeAll(async () => {
    s = await compileAndEval(style)
  })

  it('prints the editors standing in for the author once', () => {
    expect(s.bibliography(edited).text).toBe('Jane Smith. Edited volume. Title: Edited volume. Content:.')
    expect(s.bibliography(authored).text).toBe('John Doe. Authored book. edited by Jane Smith. Title: Authored book. Content:.')
  })

  // A group with a term or a value and the substituted variable alone is left empty, so dropped
  it('prints a title standing in for the author once, and drops a group it leaves empty', () => {
    expect(s.bibliography(anonymous).text).toBe('Anonymous book. Content:.')
    expect(s.bibliography(anonymous).html).toBe('<div class="csl-entry"><span class="csl-title"><i>Anonymous book</i></span>. Content:.</div>')
  })

  it('suppresses within each cite of a citation, not across them', () => {
    expect(s.citation([{ item: anonymous }, { item: authored }]).text).toBe('by Anonymous book; by John Doe, “Authored book”')
  })

  // ⛔ A group dropped a <names> whose own variable was empty, even when its substitute rendered
  it('counts what a <names> substituted for the group around it', () => {
    expect(s.citation([{ item: edited }]).text).toBe('by Jane Smith, “Edited volume”')
  })

  // CSL test suite, substitute_SubstituteOnlyOnceTermEmpty: the empty "editor" term ends the
  // substitution, without the "author" term. "Content:" is in a group of its own, as in the suite:
  // that group renders, so the one around it does; beside the <names> alone, the value would go
  // with it, the group's only variable empty (citeproc-js).
  it('ends the substitution at a term the locale defines, even an empty one', () => {
    expect(s.bibliography(anonymous).text).toMatch(/Content:\.$/)
    expect(s.bibliography(anonymous).text).not.toContain('Author Term Value')
  })
})

// Where two elements meet, a space twice is one space and a period twice one period, as citeproc-js
// has them. Every variable is in a semantic span with its affixes inside, so they meet across the
// span's close and the next one's open, which carries its class. ⛔ Spaces were made one only side
// by side, and periods seen only across a close: "Pub,  2021", "Pub  C", "Pub.. C".
describe('where two elements meet', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Junction Test</title><id>junction</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography>
    <layout>
      <choose>
        <if type="paper-conference">
          <group delimiter=", ">
            <text variable="publisher"/>
            <date variable="issued">
              <date-part name="month" form="short"/>
              <date-part name="year" prefix=" "/>
            </date>
          </group>
        </if>
        <else-if type="book">
          <text variable="publisher" suffix=" "/>
          <text variable="container-title" prefix=" " font-style="italic"/>
        </else-if>
        <else>
          <text variable="publisher" suffix="."/>
          <text variable="container-title" prefix=". "/>
        </else>
      </choose>
    </layout>
  </bibliography>
</style>`
  let s

  beforeAll(async () => {
    s = await compileAndEval(style)
  })

  // A delimiter's ", " and a date part's prefix " ", its earlier part missing (IEEE's conference papers)
  it('makes a delimiter\'s space and a prefix\'s one space, outside the spans', () => {
    const paper = { type: 'paper-conference', publisher: 'Pub', issued: { 'date-parts': [[2021]] } }
    expect(s.bibliography(paper).text).toBe('Pub, 2021')
    expect(s.bibliography(paper).html).toBe('<div class="csl-entry"><span class="csl-publisher">Pub</span>, <span class="csl-issued">2021</span></div>')
    expect(s.bibliography({ ...paper, issued: { 'date-parts': [[2021, 12]] } }).text).toBe('Pub, Dec. 2021')
  })

  // A suffix's space and the next element's prefix space, across a close, an open and an italic
  it('makes a suffix\'s space and a prefix\'s one space, between the spans', () => {
    const book = { type: 'book', publisher: 'Pub', 'container-title': 'C' }
    expect(s.bibliography(book).text).toBe('Pub C')
    expect(s.bibliography(book).html).toBe('<div class="csl-entry"><span class="csl-publisher">Pub</span> <span class="csl-container-title"><i>C</i></span></div>')
    // A value's own spaces are one, as they were
    expect(s.bibliography({ ...book, 'container-title': 'C  D' }).text).toBe('Pub C D')
  })

  it('makes a suffix\'s period and a prefix\'s one period, across the next span\'s open', () => {
    expect(s.bibliography({ type: 'report', publisher: 'Pub', 'container-title': 'C' }).text).toBe('Pub. C')
  })
})

describe('the layout\'s affixes', () => {
  // A bibliography layout's prefix goes before what it renders, and neither affix goes around
  // nothing, as citeproc-js has them. ⛔ Both went after it: "T> .", and "> ." for an entry with
  // nothing in it (Chicago's interview with no archive or link, cited in the text only)
  it('puts them around the entry, and not around nothing', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Layout Affixes</title><id>layout-affixes</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout prefix="&gt; " suffix="."><text variable="title"/></layout></bibliography>
</style>`)
    expect(s.bibliography({ type: 'book', title: 'T' }).text).toBe('> T.')
    expect(s.bibliography({ type: 'book' }).text).toBe('')
  })

  // An entry and a cite have no space at either end, one inside a span too (the suite's
  // bugreports_LegislationCrash). ⛔ "T. ", the suffix's space before the span's close
  it('leaves no space at either end of an entry or a cite', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Ends</title><id>ends</id></info>
  <citation><layout><text variable="title" prefix=" " suffix=" "/></layout></citation>
  <bibliography><layout><text variable="title" font-style="italic" suffix=". "/></layout></bibliography>
</style>`)
    const entry = s.bibliography({ type: 'book', title: 'T' })
    expect(entry.text).toBe('T.')
    expect(entry.html).toBe('<div class="csl-entry"><span class="csl-title"><i>T</i>.</span></div>')
    expect(s.citation([{ item: { type: 'book', title: 'T' } }]).text).toBe('T')
  })

  // A layout's formatting goes around what it renders, its affixes in it, as citeproc-js sets it:
  // Science Translational Medicine's italic citations. ⛔ Only a citation's vertical-align="sup" was
  // read: "(1, 2)" in roman, and an empty <sup> for a citation that rendered nothing
  it('formats what the layout renders, its affixes in it', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Layout Formatting</title><id>layout-formatting</id></info>
  <citation><layout prefix="(" suffix=")" delimiter=", " font-style="italic"><text variable="title"/></layout></citation>
  <bibliography><layout suffix="." font-weight="bold" vertical-align="sup"><text variable="title"/></layout></bibliography>
</style>`)
    const book = (title) => ({ item: { type: 'book', title } })
    expect(s.citation([book('A'), book('B')]).html).toBe('<span class="csl-citation"><i>(<span class="csl-title">A</span>, <span class="csl-title">B</span>)</i></span>')
    expect(s.bibliography({ type: 'book', title: 'T' }).html).toBe('<div class="csl-entry"><sup><b><span class="csl-title">T</span>.</b></sup></div>')
    const sup = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Superscript</title><id>superscript</id></info>
  <citation><layout vertical-align="sup"><text variable="citation-number"/></layout></citation>
</style>`)
    expect(sup.citation([{ item: { type: 'book', 'citation-number': 1 } }]).html).toBe('<span class="csl-citation"><sup><span class="csl-citation-number">1</span></sup></span>')
    expect(sup.citation([{ item: { type: 'book' } }]).html).toBe('<span class="csl-citation"></span>')
  })
})

describe('name-parts', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Name-part Test</title><id>name-part</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography>
    <layout>
      <names variable="author">
        <name name-as-sort-order="all">
          <name-part name="family" text-case="uppercase" prefix="(" suffix=")"/>
          <name-part name="given" text-decoration="underline"/>
        </name>
      </names>
    </layout>
  </bibliography>
</style>`

  // A name-part's affixes and underline reach the formatter. ⛔ Only its case and font did.
  it('prints a name-part\'s affixes and underline', async () => {
    const s = await compileAndEval(style)
    const bib = s.bibliography({ type: 'book', author: [{ family: 'Humboldt', given: 'Alexander', 'dropping-particle': 'von' }] })
    expect(bib.text).toBe('(HUMBOLDT), Alexander von')
    expect(bib.html).toBe('<div class="csl-entry"><span class="csl-author">(HUMBOLDT), <span class="csl-ul">Alexander</span> <span class="csl-ul">von</span></span></div>')
  })

  // The <name> element's own affixes and formatting go on each name, as in citeproc-js (ABNT's
  // translators, DIN 1505-2's small caps). ⛔ They were dropped: "João Silva; Maria Souza"
  it('puts the name element\'s affixes and formatting on each name', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Name Test</title><id>name</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography>
    <layout delimiter=". ">
      <names variable="author"><name name-as-sort-order="all" initialize-with=". " delimiter=" ; " font-variant="small-caps"/></names>
      <names variable="translator"><name delimiter="; " prefix="Tradução: "/></names>
    </layout>
  </bibliography>
</style>`)
    const bib = s.bibliography({
      type: 'book',
      author: [{ family: 'Doe', given: 'John' }, { family: 'Roe', given: 'Jane' }],
      translator: [{ family: 'Silva', given: 'João' }, { family: 'Souza', given: 'Maria' }],
    })
    expect(bib.text).toBe('Doe, J. ; Roe, J. Tradução: João Silva; Tradução: Maria Souza')
    expect(bib.html).toContain('<span class="csl-author"><span class="csl-sc">Doe, J.</span> ; <span class="csl-sc">Roe, J.</span></span>')
  })
})

describe('a <names> with several variables', () => {
  const style = (names, attrs = '', locale = '') => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"${attrs}>
  <info><title>Names</title><id>names</id></info>${locale}
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout>${names}</layout></bibliography>
</style>`
  const ed = [{ family: 'Editor', given: 'Ed' }]
  const tr = [{ family: 'Translator', given: 'Tom' }]
  const render = async (s, items) => {
    const st = await compileAndEval(s)
    return items.map((item) => st.bibliography({ type: 'book', ...item }).text)
  }

  // Each variable renders its names and its label, in order, apart by the names' delimiter, as
  // citeproc-js has them. ⛔ The first that had names rendered alone: "Edited by Ed Editor"
  it('renders each variable\'s names, apart by the delimiter', async () => {
    const names = '<names variable="editor translator" delimiter=". "><label form="verb" text-case="capitalize-first" suffix=" "/><name/></names>'
    expect(await render(style(names), [{ editor: ed, translator: tr }, { translator: tr }, {}]))
      .toEqual(['Edited by Ed Editor. Translated by Tom Translator', 'Translated by Tom Translator', ''])
    // With no delimiter on the <names>, the inherited names-delimiter
    const inherited = '<names variable="editor translator"><name/></names>'
    expect(await render(style(inherited, ' names-delimiter=" + "'), [{ editor: ed, translator: tr }])).toEqual(['Ed Editor + Tom Translator'])
  })

  // Two variables with the same names render once with their common term, when the locale has one
  // and there is a label; else each (CSL test suite: name_EditorTranslatorSameWithTerm,
  // name_EditorTranslatorSameEmptyTerm)
  it('renders the same names once, in the common term', async () => {
    const names = '<names variable="editor translator" delimiter="; "><name/><label form="short" prefix=" (" suffix=")"/></names>'
    expect(await render(style(names), [{ editor: ed, translator: [...ed] }, { editor: ed, translator: tr }]))
      .toEqual(['Ed Editor (ed. & trans.)', 'Ed Editor (ed.); Tom Translator (trans.)'])
    const empty = '<locale><terms><term name="editortranslator" form="short"></term></terms></locale>'
    expect(await render(style(names, '', empty), [{ editor: ed, translator: [...ed] }])).toEqual(['Ed Editor (ed.); Ed Editor (trans.)'])
  })

  // Each list is cut by et-al on its own, a count adds them up, and the <substitute> runs only when
  // every variable is empty (CSL test suite: name_AuthorCountWithMultipleVariables)
  it('cuts each list on its own, counts them all, and substitutes for none', async () => {
    const authors = [{ family: 'A', given: 'Al' }, { family: 'B', given: 'Bo' }]
    const editors = [{ family: 'C', given: 'Cy' }, { family: 'D', given: 'Di' }, { family: 'E', given: 'Ev' }]
    const names = '<names variable="author editor" delimiter="; "><name et-al-min="2" et-al-use-first="1"/><substitute><text value="NONE"/></substitute></names>'
    expect(await render(style(names), [{ author: authors, editor: editors }, { editor: editors }, {}]))
      .toEqual(['Al A et al.; Cy C et al.', 'Cy C et al.', 'NONE'])
    const count = '<names variable="author editor"><name form="count"/></names>'
    expect(await render(style(count), [{ author: authors, editor: editors }])).toEqual(['5'])
  })
})

describe('name options a <name> inherits', () => {
  // A <name> element that leaves out delimiter, sort-separator or et-al-use-last takes its
  // section's or its style's (name-delimiter, sort-separator, et-al-use-last): APA's bibliography
  // lists 19 of 25 authors, "…" and the last. ⛔ The element's defaults hid them: "…, Person18, P.,
  // et al.", and ", " between names and in each
  it('takes delimiter, sort-separator and et-al-use-last from its section or its style', async () => {
    const apa = await compileAndEval(readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8'))
    const author = Array.from({ length: 25 }, (_, i) => ({ family: 'Person' + i, given: 'Pat' }))
    const entry = apa.bibliography({ type: 'article-journal', title: 'A paper', author, issued: { 'date-parts': [[2018]] } })
    expect(entry.text).toContain('Person17, P., Person18, P., … Person24, P. (2018).')
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" name-delimiter="; " sort-separator=" ">
  <info><title>Inherited</title><id>inherited</id></info>
  <citation><layout><names variable="author"><name name-as-sort-order="all" initialize-with=""/></names></layout></citation>
</style>`)
    const authors = [{ family: 'Smith', given: 'Jane' }, { family: 'Jones', given: 'Bob' }]
    expect(s.citation([{ item: { type: 'book', author: authors } }]).text).toBe('Smith J; Jones B')
  })
})

describe('et-al', () => {
  const style = (etAl, locale = '') => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Et-al Test</title><id>et-al</id></info>${locale}
  <citation et-al-min="3" et-al-use-first="1"><layout><names variable="author"><name/>${etAl}</names></layout></citation>
</style>`
  const authors = [{ family: 'Doe', given: 'John' }, { family: 'Roe', given: 'Jane' }, { family: 'Poe', given: 'Ed' }]
  const cite = (s) => s.citation([{ item: { id: 'a', type: 'book', author: authors } }])

  // The <et-al> element's term and its formatting, as in citeproc-js (IEEE, Nature and Harvard
  // italicize "et al."). ⛔ Both were dropped: "John Doe et al." in roman
  it('takes the et-al element\'s term and formatting', async () => {
    const italic = cite(await compileAndEval(style('<et-al font-style="italic"/>')))
    expect(italic.html).toBe('<span class="csl-citation"><span class="csl-author">John Doe <i>et al.</i></span></span>')
    expect(cite(await compileAndEval(style('<et-al term="and others"/>'))).text).toBe('John Doe and others')
  })

  // An empty et-al term in the style's own locale leaves the names alone (CSL test suite
  // locale_ForceEmptyEtAlTerm). ⛔ "John Doe et al."
  it('prints no et-al term when the style\'s locale sets it empty', async () => {
    const empty = '<locale><terms><term name="et-al"></term></terms></locale>'
    expect(cite(await compileAndEval(style('', empty))).text).toBe('John Doe')
  })
})

describe('demote-non-dropping-particle', () => {
  const style = (attribute) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"${attribute}>
  <info><title>Demote Test</title><id>demote</id></info>
  <citation><layout><names variable="author"><name form="short"/></names></layout></citation>
  <bibliography><layout><names variable="author"><name name-as-sort-order="all"/></names></layout></bibliography>
</style>`
  const gogh = { type: 'book', author: [{ family: 'Gogh', given: 'Vincent', 'non-dropping-particle': 'van' }] }

  // The style's value reaches the formatter, CSL's default when it has none.
  // ⛔ None did: every style displayed its non-dropping particles as "never" has them.
  it('displays an inverted name as the style says, and as CSL\'s default when it says nothing', async () => {
    for (const [attribute, inverted] of [
      ['', 'Gogh, Vincent van'],
      [' demote-non-dropping-particle="display-and-sort"', 'Gogh, Vincent van'],
      [' demote-non-dropping-particle="sort-only"', 'van Gogh, Vincent'],
      [' demote-non-dropping-particle="never"', 'van Gogh, Vincent'],
    ]) {
      const s = await compileAndEval(style(attribute))
      expect(s.bibliography(gogh).text).toBe(inverted)
      expect(s.citation([{ item: gogh }]).text).toBe('van Gogh')
    }
  })
})

describe('group suppression', () => {
  const style = (layout) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Group Test</title><id>groups</id></info>
  <macro name="edition"><text variable="edition"/><text value=" ed."/></macro>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout>${layout}</layout></bibliography>
</style>`
  const render = async (layout, items) => {
    const s = await compileAndEval(style(layout))
    return items.map((item) => s.bibliography({ type: 'book', title: 'T', ...item }).text)
  }

  // CSL: a group is suppressed when it calls a variable and every variable it calls is empty. What
  // a <choose> renders counts. ⛔ A group with a <choose> was never suppressed: "(ed.)".
  it('suppresses a group whose <choose> renders only empty variables', async () => {
    const layout = `<group delimiter=" " prefix="(" suffix=")">
      <choose><if is-numeric="edition"><number variable="edition" form="ordinal"/></if><else><text variable="edition"/></else></choose>
      <text term="edition" form="short"/>
    </group>`
    expect(await render(layout, [{}, { edition: '2' }, { edition: 'Rev.' }])).toEqual(['', '(2nd ed.)', '(Rev. ed.)'])
  })

  // A <choose>'s branch children are the group's own parts, each apart by its delimiter, and so are
  // those of a <choose> in a branch, at any depth (citeproc-js). ⛔ A <choose> in a branch joined its
  // children with nothing: "T, 123x, P", Chicago's interview cite "(Novelist“On Writing”)"
  it('puts the group\'s delimiter between the children of a <choose> in a <choose>', async () => {
    const layout = `<group delimiter=", "><text variable="title"/>
      <choose><if variable="volume"><text variable="volume"/>
        <choose><if variable="issue"><text variable="issue"/>
          <choose><if variable="page"><text variable="page"/><text value="x"/></if></choose>
        </if></choose>
      </if></choose>
      <text variable="publisher"/>
    </group>`
    const items = [{ volume: '1', issue: '2', page: '3', publisher: 'P' }, { volume: '1', publisher: 'P' }]
    expect(await render(layout, items)).toEqual(['T, 1, 2, 3, x, P', 'T, 1, P'])
  })

  // A macro is suppressed as a group is, as citeproc-js has it. ⛔ "ed.|T"
  it('suppresses a macro as a group', async () => {
    expect(await render('<text macro="edition"/><text variable="title" prefix="|"/>', [{}, { edition: '2' }])).toEqual(['|T', '2 ed.|T'])
  })

  // A group of terms alone renders, and counts for the group around it as a variable that rendered
  // (citeproc-js; CSL test suite, substitute_SubstituteOnlyOnceTermEmpty). A term beside an empty
  // variable goes with it. ⛔ The nested group did not count: "".
  it('counts a group that renders for the group around it', async () => {
    expect(await render('<group delimiter=" "><group><text value="Content:"/></group><text variable="volume"/></group>', [{}])).toEqual(['Content:'])
    expect(await render('<group delimiter=" "><text value="Content:"/><text variable="volume"/></group>', [{}])).toEqual([''])
  })

  // A year suffix the registry has not given does not count, so "n.d." stays, as in citeproc-js.
  // ⛔ It counted as an empty variable: "".
  it('does not count a year suffix that is not there', async () => {
    const layout = '<group delimiter="-"><text term="no date" form="short"/><text variable="year-suffix"/></group>'
    expect(await render(layout, [{}, { 'year-suffix': 'a' }])).toEqual(['n.d.', 'n.d.-a'])
  })
})

// CSL: form="short" prints a variable's short form, title-short for title, and the long form when the
// item has none. citeproc-js reads Zotero's older names for the two, shortTitle and
// journalAbbreviation, as them. ⛔ The long form printed every time.
describe('short forms', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Short Form Test</title><id>short</id></info>
  <citation>
    <layout>
      <names variable="author">
        <substitute><text variable="title" form="short"/></substitute>
      </names>
      <text variable="title" prefix=", "/>
    </layout>
  </citation>
  <bibliography>
    <layout>
      <group delimiter="/">
        <text variable="title" form="short"/>
        <text variable="container-title" form="short"/>
        <text variable="container-title-short"/>
        <choose><if variable="title-short"><text value="title-short"/></if></choose>
      </group>
    </layout>
  </bibliography>
</style>`
  const article = { type: 'article-journal', title: 'Why we cite: A study', 'container-title': 'Journal of Documentation' }
  let s

  beforeAll(async () => {
    s = await compileAndEval(style)
  })

  // ⛔ "Why we cite: A study/Journal of Documentation/J. Doc./title-short"
  it('prints the short form when the item has it, and the long form when not', () => {
    expect(s.bibliography({ ...article, 'title-short': 'Why we cite', 'container-title-short': 'J. Doc.' }).text).toBe('Why we cite/J. Doc./J. Doc./title-short')
    expect(s.bibliography(article).text).toBe('Why we cite: A study/Journal of Documentation')
    expect(s.bibliography({ type: 'article-journal', 'container-title-short': 'J. Doc.' }).text).toBe('J. Doc./J. Doc.')
  })

  // ⛔ "Why we cite: A study/Journal of Documentation"
  it('reads shortTitle and journalAbbreviation as the short forms', () => {
    expect(s.bibliography({ ...article, shortTitle: 'Why we cite', journalAbbreviation: 'J. Doc.' }).text).toBe('Why we cite/J. Doc./J. Doc./title-short')
    expect(s.bibliography({ ...article, 'title-short': 'Why we cite', shortTitle: 'Why' }).text).toMatch(/^Why we cite\//)
  })

  // The short title standing in for the author is the title, which is not printed again
  // ⛔ "Why we cite: A study"
  it('suppresses the title after its short form stands in for the author', () => {
    expect(s.citation([{ item: { ...article, 'title-short': 'Why we cite' } }]).text).toBe('Why we cite')
  })
})

describe('ranges', () => {
  const style = (layout, attributes = '') => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"${attributes}>
  <info><title>Range Test</title><id>ranges</id></info>
  <citation><layout><text variable="locator"/></layout></citation>
  <bibliography><layout delimiter="; ">${layout}</layout></bibliography>
</style>`
  const item = { type: 'report', page: '42-45, 50-52', volume: '1-3', issue: '3-4', edition: '2-3', number: 'ISO 9001-2015' }

  // CSL test suite (number_PageRange, magic_NumberRangeEnglish, fullstyles_ABdNT, ...): a range of
  // numbers in a page, volume, issue or edition gets the locale's page-range-delimiter, in a
  // <text> and a <number> alike. Not a "number", which holds identifiers.
  // ⛔ With no page-range-format, every hyphen stayed: "42-45, 50-52; 1-3; 3-4; 2-3".
  it('gives a range of numbers the en dash, with no page-range-format', async () => {
    const s = await compileAndEval(style('<text variable="page"/><number variable="volume"/><text variable="issue"/><number variable="edition"/><text variable="number"/>'))
    expect(s.bibliography(item).text).toBe('42\u201345, 50\u201352; 1\u20133; 3\u20134; 2\u20133; ISO 9001-2015')
  })

  // page-range-format shortens every range of a page, and of a locator that counts pages (CSL).
  // ⛔ Only the first range of a page: "42\u20135, 50-52"; a locator kept its hyphen: "321-328".
  it('shortens the ranges of a page and of a page locator by the page-range-format', async () => {
    const s = await compileAndEval(style('<text variable="page"/><text variable="volume"/>', ' page-range-format="minimal"'))
    expect(s.bibliography(item).text).toBe('42\u20135, 50\u20132; 1\u20133')
    expect(s.citation([{ item, locator: '321-328' }]).text).toBe('321\u20138')
    expect(s.citation([{ item, locator: '321-328', label: 'chapter' }]).text).toBe('321\u2013328')
  })

  // A locator without spaces around it, as citeproc-js reads it (the suite's
  // locator_WithLeadingSpace). ⛔ "Title: 666" for " 666"
  it('takes a locator without spaces around it', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">
  <info><title>Locator</title><id>locator</id></info>
  <citation><layout><group delimiter=":"><text variable="title"/><text variable="locator"/></group></layout></citation>
</style>`)
    expect(s.citation([{ item: { type: 'book', title: 'Title' }, locator: ' 666 ' }]).text).toBe('Title:666')
    expect(s.citation([{ item: { type: 'book', title: 'Title' }, locator: 12 }]).text).toBe('Title:12')
  })
})

describe('bibliography sort', () => {
  const style = (keys) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Sort Test</title><id>sort</id></info>
  <macro name="authors"><names variable="author"><name et-al-min="3" et-al-use-first="1"/></names></macro>
  <citation><layout><text macro="authors"/></layout></citation>
  <bibliography><sort>${keys}</sort><layout><group delimiter=". "><text macro="authors"/><date variable="issued"><date-part name="year"/></date></group></layout></bibliography>
</style>`
  const order = async (keys, items) => {
    const s = await compileAndEval(style(keys))
    return items.slice().sort((a, b) => s.bibliographySort(a, b, {})).map((item) => s.bibliography(item).text)
  }
  const book = (names, date) => ({
    type: 'book',
    author: names.map(([family, given]) => ({ family, given })),
    ...(date ? { issued: { 'date-parts': [date] } } : {}),
  })

  // CSL: a name variable's key is its names, each family name first.
  // ⛔ It was "[object Object]", one name before two whoever they were: Zed Smith, Adam Smith, Jo Doe.
  it('sorts by a name variable\'s names, family name first', async () => {
    const items = [book([['Smith', 'Zed']], [2009]), book([['Smith', 'Adam']]), book([['Doe', 'Jo']], [2010]), book([['Smith', 'Zed'], ['Doe', 'Jo']], [2010])]
    expect(await order('<key variable="author"/>', items)).toEqual(['Jo Doe. 2010', 'Adam Smith', 'Zed Smith. 2009', 'Zed Smith, Jo Doe. 2010'])
  })

  // CSL: "Items with an empty sort key value are placed at the end of the sort, both for ascending
  // and descending sorts". A year sorts before a month in it. ⛔ Ascending, an undated item came first.
  it('puts an item with no date last, ascending or descending', async () => {
    const items = [book([['Smith', 'Adam']]), book([['Doe', 'Jo']], [2010, 5]), book([['Smith', 'Zed']], [2010])]
    expect(await order('<key variable="issued"/>', items)).toEqual(['Zed Smith. 2010', 'Jo Doe. 2010', 'Adam Smith'])
    expect(await order('<key variable="issued" sort="descending"/>', items)).toEqual(['Jo Doe. 2010', 'Zed Smith. 2010', 'Adam Smith'])
  })

  // CSL: a key's names-min and names-use-first set the et-al of the names it renders, and a key has
  // no et-al term: two authors sort as the first alone, then by the next key.
  // ⛔ They were not read: Zed Smith and Al Adams (2010) sorted first, by the second author.
  it('sorts by the names a key\'s names-min and names-use-first leave', async () => {
    const items = [book([['Smith', 'Zed'], ['Adams', 'Al']], [2010]), book([['Smith', 'Zed'], ['Brown', 'Bo']], [2009])]
    expect(await order('<key macro="authors" names-min="2" names-use-first="1"/><key variable="issued"/>', items))
      .toEqual(['Zed Smith, Bo Brown. 2009', 'Zed Smith, Al Adams. 2010'])
  })
})

describe('markup in a value', () => {
  // A CSL-JSON value's markup (Zotero writes it), as citeproc-js renders it. ⛔ Its tags were
  // text, escaped in HTML: "The &lt;i&gt;Homo sapiens&lt;/i&gt; genome and CO&lt;sub&gt;2&lt;/sub&gt;"
  it('renders a value\'s markup in HTML, and leaves its tags out of the text', async () => {
    const apa = await compileAndEval(readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8'))
    const entry = apa.bibliography({
      id: 'lee', type: 'article-journal', title: 'The <i>Homo sapiens</i> genome and CO<sub>2</sub>',
      author: [{ family: 'Lee', given: 'A.' }], issued: { 'date-parts': [[2020]] }, 'container-title': 'Nature',
    })
    expect(entry.text).toBe('Lee, A. (2020). The Homo sapiens genome and CO2. Nature.')
    expect(entry.html).toContain('<span class="csl-title">The <i>Homo sapiens</i> genome and CO<sub>2</sub></span>')
  })

  // ⛔ vertical-align was read on a <layout> alone: AIP's bibliography number on the line, "1"
  it('sets an element in superscript or subscript, as its vertical-align says', async () => {
    const style = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Vertical Align</title><id>vertical-align</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout>
    <text variable="citation-number" vertical-align="sup"/>
    <text variable="title" prefix=" " vertical-align="sub"/>
  </layout></bibliography>
</style>`)
    const entry = style.bibliography({ id: 'x', type: 'book', title: 'T', 'citation-number': 1 })
    expect(entry.text).toBe('1 T')
    expect(entry.html).toBe('<div class="csl-entry"><span class="csl-citation-number"><sup>1</sup></span><span class="csl-title"> <sub>T</sub></span></div>')
  })
})

describe('text-case on a macro', () => {
  // A macro's text has its variables' semantic spans. ⛔ Their class names were cased, and the
  // first word missed: "<span class=\"csl-TITLE\">", "the Art of War" in "<span class=\"csl-Title\">"
  it('cases the text, and keeps the class names', async () => {
    const style = (textCase) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Macro Case</title><id>macro-case</id></info>
  <macro name="title"><text variable="title"/></macro>
  <citation><layout><text macro="title" text-case="${textCase}"/></layout></citation>
</style>`
    const cite = [{ item: { id: 'a', type: 'book', title: 'the art of war' } }]
    expect((await compileAndEval(style('uppercase'))).citation(cite).html)
      .toBe('<span class="csl-citation"><span class="csl-title">THE ART OF WAR</span></span>')
    expect((await compileAndEval(style('title'))).citation(cite).html)
      .toBe('<span class="csl-citation"><span class="csl-title">The Art of War</span></span>')
  })
})

describe('AD and BC', () => {
  const style = (defaultLocale) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"${defaultLocale ? ` default-locale="${defaultLocale}"` : ''}>
  <info><title>Eras</title><id>eras</id></info>
  <citation><layout><date variable="issued"><date-part name="year"/></date></layout></citation>
</style>`
  const year = (s, y) => s.citation([{ item: { id: 'a', type: 'book', issued: { 'date-parts': [[y]] } } }]).text

  // A negative year takes the "bc" term, and a positive one of fewer than four digits the "ad"
  // term (CSL "AD and BC"), the locale's. ⛔ "-44", "79" and "765"
  it('puts the era after a year before the common era, or of fewer than four digits', async () => {
    const english = await compileAndEval(style())
    expect([-44, 79, 765, 1500].map((y) => year(english, y))).toEqual(['44 BC', '79 AD', '765 AD', '1500'])
    expect(year(await compileAndEval(style('de-DE')), -44)).toBe('44\u00a0v.\u00a0Chr.')
  })
})

describe('title case and an item\'s language', () => {
  const style = (defaultLocale) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"${defaultLocale ? ` default-locale="${defaultLocale}"` : ''}>
  <info><title>Title Case</title><id>title-case</id></info>
  <citation><layout><text variable="title" text-case="title"/></layout></citation>
</style>`
  const item = (language) => ({ type: 'book', title: 'Syntax und Stilistik', ...(language && { language }) })

  // A variable's title case is for an English item (CSL 1.0.2): its language, else the language of
  // the style's default locale. ⛔ "Syntax Und Stilistik" in each
  it('title-cases a variable of an English item only', async () => {
    const english = await compileAndEval(style())
    expect(english.citation([{ item: item('de') }]).text).toBe('Syntax und Stilistik')
    expect(english.citation([{ item: item() }]).text).toBe('Syntax Und Stilistik')
    const german = await compileAndEval(style('de-DE'))
    expect(german.citation([{ item: item() }]).text).toBe('Syntax und Stilistik')
    expect(german.citation([{ item: item('en') }]).text).toBe('Syntax Und Stilistik')
  })

  // The locale passed as it formats sets terms, dates and quotes, not an item's language: a site in
  // two languages formats one work in both. ⛔ An item with no language in the pack's: "Syntax und
  // Stilistik" in a French pack, and "Syntax Und Stilistik" in an English one for a German style
  it('decides by the style\'s default locale, not the locale passed', async () => {
    const pack = (lang) => ({ version: 1, lang })
    const english = await compileAndEval(style())
    expect(english.citation([{ item: item() }], { locale: pack('fr-FR') }).text).toBe('Syntax Und Stilistik')
    expect(english.citation([{ item: item('de') }], { locale: pack('en-US') }).text).toBe('Syntax und Stilistik')
    const german = await compileAndEval(style('de-DE'))
    expect(german.citation([{ item: item() }], { locale: pack('en-US') }).text).toBe('Syntax und Stilistik')
    expect(german.citation([{ item: item('en') }], { locale: pack('fr-FR') }).text).toBe('Syntax Und Stilistik')
  })

  // What a macro renders is the item's too: a style that title-cases its titles through one.
  // ⛔ "Syntax Und Stilistik" for a German item
  it('title-cases what a macro renders for an English item only', async () => {
    const macro = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Title Case Macro</title><id>title-case-macro</id></info>
  <macro name="title"><text variable="title"/></macro>
  <citation><layout><text macro="title" text-case="title"/></layout></citation>
</style>`)
    expect(macro.citation([{ item: item('de') }]).text).toBe('Syntax und Stilistik')
    expect(macro.citation([{ item: item('en-GB') }]).text).toBe('Syntax Und Stilistik')
    expect(macro.citation([{ item: item() }]).text).toBe('Syntax Und Stilistik')
  })
})

describe('punctuation where elements meet', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Junctions</title><id>junctions</id></info>
  <macro name="author"><names variable="author"><name name-as-sort-order="all" initialize-with=". "/></names></macro>
  <citation><layout><group delimiter=" "><text variable="volume"/><text variable="container-title" prefix=" "/></group></layout></citation>
  <bibliography>
    <layout suffix=".">
      <group delimiter=". ">
        <group delimiter=": "><group delimiter=", "><text macro="author" suffix=","/><date variable="issued"><date-part name="year"/></date></group><text variable="title"/></group>
        <group delimiter=" "><text variable="container-title"/><group delimiter=":"><text variable="volume" suffix=":"/><text variable="page"/></group></group>
      </group>
    </layout>
  </bibliography>
</style>`
  const item = { type: 'article-journal', title: 'Moving std::map', author: [{ family: 'Lee', given: 'Ann' }], 'container-title': 'C++ Journal', volume: '3', page: '7-9', issued: { 'date-parts': [[2020]] } }

  // A suffix and the delimiter after it that end and begin with one mark print it once, as
  // citeproc-js prints them: the American Meteorological Society's author, its suffix "," in a
  // group of delimiter ", ", and Springer Basic's volume, its suffix ":" in a group of delimiter
  // ":". The marks of a variable's own text stay. ⛔ "Lee, A.,, 2020: Moving std::map. C++ Journal 3::7–9."
  it('prints a mark once where a suffix meets a delimiter', async () => {
    const s = await compileAndEval(style)
    expect(s.bibliography(item).text).toBe('Lee, A., 2020: Moving std::map. C++ Journal 3:7–9.')
    expect(s.bibliography(item).html).toContain('<span class="csl-volume">3:</span><span class="csl-page">7–9</span>')
  })

  // A citation's punctuation is an entry's: one space where two meet, and the locale's
  // punctuation-in-quote, en-US's comma inside the quotes in APA's cite of an unsigned article.
  // ⛔ "3  C++ Journal" and "(“An Unsigned Report”, 2021)"
  it('normalizes a citation as an entry', async () => {
    const s = await compileAndEval(style)
    expect(s.citation([{ item }]).text).toBe('3 C++ Journal')
    const apa = await compileAndEval(readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8'))
    const unsigned = { type: 'article-newspaper', title: 'An unsigned report', 'container-title': 'The Times', issued: { 'date-parts': [[2021]] } }
    expect(apa.citation([{ item: unsigned }]).text).toBe('(“An Unsigned Report,” 2021)')
  })

  // The periods and commas after a closing quote all move inside it, a mark twice in a row once,
  // as citeproc-js prints them: Frontiers' chapter title, its suffix "," in a group of delimiter
  // ", ", and APSA's quoted title, its suffix "." before the entry's ".". ⛔ "“Deep Learning,”, in
  // Book" and "“Deep Learning.”."
  it('moves every period and comma after a closing quote inside it, each once', async () => {
    const quoted = (suffix, delimiter, layoutSuffix) => compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Quotes</title><id>quotes</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout suffix="${layoutSuffix}"><group delimiter="${delimiter}">
    <text variable="title" quotes="true" suffix="${suffix}"/><text variable="container-title"/>
  </group></layout></bibliography>
</style>`)
    const chapter = { type: 'chapter', title: 'Deep Learning', 'container-title': 'in Book' }
    expect((await quoted(',', ', ', '')).bibliography(chapter).text).toBe('“Deep Learning,” in Book')
    const entry = (await quoted('.', ' ', '.')).bibliography({ type: 'chapter', title: 'Deep Learning' })
    expect(entry.text).toBe('“Deep Learning.”')
    expect(entry.html).toBe('<div class="csl-entry"><span class="csl-title">“Deep Learning.”</span></div>')
  })

  // Only where elements meet, as citeproc-js moves them: a period or a comma after a quotation in a
  // title's own text, or in a cite's prefix or suffix, stays where it is written; one after a
  // title that ends in a quotation moves inside it. ⛔ "On “being,” and time", "“quote,” Hello Thing"
  it('leaves a period or a comma after a quotation in one text where it is written', async () => {
    const apa = await compileAndEval(readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8'))
    const article = (title) => ({ type: 'article-journal', title, author: [{ family: 'Smith', given: 'John' }], issued: { 'date-parts': [[2020]] }, 'container-title': 'Journal' })
    expect(apa.bibliography(article('On "being", and time')).text).toBe('Smith, J. (2020). On “being”, and time. Journal.')
    expect(apa.bibliography(article('A "quoted". Then more')).text).toBe('Smith, J. (2020). A “quoted”. Then more. Journal.')
    expect(apa.bibliography(article('The "end"')).text).toBe('Smith, J. (2020). The “end.” Journal.')
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">
  <info><title>Affixes</title><id>affixes</id></info>
  <citation><layout><text variable="title"/></layout></citation>
</style>`)
    const item = { type: 'book', title: 'Hello Thing' }
    expect(s.citation([{ item, prefix: "'quote', " }]).text).toBe('“quote”, Hello Thing')
    expect(s.citation([{ item, suffix: ', "Hello there".' }]).text).toBe('Hello Thing, “Hello there”.')
  })

  // Every period after a period, a question mark or an exclamation mark where elements meet is
  // dropped, as citeproc-js merges them: the Lancet's page, its suffix "." in a group of suffix "."
  // in a layout of suffix "."; a title that ends in "?" or "Inc.", its suffix "." A value's
  // ellipsis keeps its periods, and a link its "?.". ⛔ "45–67..", "Why?.", "Inc..", and "Wait. what"
  it('drops every period after the end of a sentence where elements meet, and keeps an ellipsis', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Periods</title><id>periods</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout suffix="."><group delimiter=" ">
    <text variable="title" suffix="."/><group suffix="."><text variable="page" suffix="."/></group><text variable="URL"/>
  </group></layout></bibliography>
</style>`)
    const book = (title, more) => ({ type: 'book', title, ...more })
    expect(s.bibliography(book('Wait... what', { page: '45-67' })).text).toBe('Wait... what. 45–67.')
    expect(s.bibliography(book('Why?')).text).toBe('Why?')
    expect(s.bibliography(book('Wiley & Sons, Inc.')).text).toBe('Wiley & Sons, Inc.')
    expect(s.bibliography(book('What?...', { URL: 'https://example.org/a?.json' })).text).toBe('What?... https://example.org/a?.json.')
  })

  // And after a quotation that ends a sentence, where the locale leaves the period outside the
  // quotes, as citeproc-js prints en-GB's. ⛔ "‘Why?’." and "« A study. »."
  it('drops a period after a quotation that ends a sentence', async () => {
    const quoted = (lang) => compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="${lang}">
  <info><title>Quoted</title><id>quoted</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography><layout suffix="."><text variable="title" quotes="true"/></layout></bibliography>
</style>`)
    expect((await quoted('en-GB')).bibliography({ type: 'article', title: 'Why?' }).text).toBe('‘Why?’')
    expect((await quoted('fr-FR')).bibliography({ type: 'article', title: 'A study.' }).text).toBe('«\u00a0A study.\u00a0»')
    expect((await quoted('en-GB')).bibliography({ type: 'article', title: 'A study' }).text).toBe('‘A study’.')
  })
})

describe('quotations', () => {
  const style = (lang) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="${lang}">
  <info><title>Quotations</title><id>quotations</id></info>
  <macro name="title">
    <choose>
      <if type="book"><text variable="title" font-style="italic"/></if>
      <else><text variable="title" quotes="true"/></else>
    </choose>
  </macro>
  <macro name="passphrase"><text value="Speak, &quot;friend&quot; of mine"/></macro>
  <citation><layout delimiter="; ">
    <group delimiter=", "><text macro="passphrase" quotes="true"/><text variable="locator"/></group>
  </layout></citation>
  <bibliography><sort><key macro="title"/></sort><layout>
    <group delimiter=", "><text variable="title" quotes="true"/><text variable="title"/><text variable="URL"/></group>
  </layout></bibliography>
</style>`
  const article = (title) => ({ type: 'article-journal', title })

  // A value's quotations, straight quotes or curly double ones, are set in the locale's quotes, as
  // citeproc-js sets them: the outer ones, or the inner ones in a quotation, by depth; an apostrophe
  // is a curly one. A link's stay as written, for it to work. ⛔ They were as written: "“A "quoted"
  // phrase and don't,” A "quoted" phrase and don't" in en-US, "„A "quoted" phrase and don't“" in de-DE
  it("sets a value's quotations in the locale's quotes, the inner ones by depth", async () => {
    const quoted = article('A "quoted" phrase and don\'t')
    const nested = article('Outer "inner \'deep\' text" end')
    const en = await compileAndEval(style('en-US'))
    expect(en.bibliography(quoted).text).toBe('“A ‘quoted’ phrase and don’t,” A “quoted” phrase and don’t')
    expect(en.bibliography(nested).text).toBe('“Outer ‘inner “deep” text’ end,” Outer “inner ‘deep’ text” end')
    expect(en.bibliography(article('A “curly” one')).text).toBe('“A ‘curly’ one,” A “curly” one')
    expect(en.bibliography({ ...article("It's"), URL: "https://example.org/it's" }).text).toBe("“It’s,” It’s, https://example.org/it's")
    expect(en.bibliography(quoted).html).toBe('<div class="csl-entry"><span class="csl-title">“A ‘quoted’ phrase and don’t,”</span> '
      + '<span class="csl-title">A “quoted” phrase and don’t</span></div>')
    const de = await compileAndEval(style('de-DE'))
    expect(de.bibliography(quoted).text).toBe('„A ‚quoted‘ phrase and don’t“, A „quoted“ phrase and don’t')
    const fr = await compileAndEval(style('fr-FR'))
    expect(fr.bibliography(nested).text)
      .toBe('«\u00a0Outer “inner «\u00a0deep\u00a0» text” end\u00a0», Outer «\u00a0inner “deep” text\u00a0» end')
  })

  // A style's own text and a locator are read the same way: the suite's flipflop_QuotesNodeLevelMarkup
  // and bugreports_MovePunctuationInsideQuotesForLocator. ⛔ "“Speak, "friend" of mine,” s.v.
  // "gargoyle""
  it('sets the quotations of a text value and of a locator', async () => {
    const en = await compileAndEval(style('en-US'))
    const cite = { item: article('A'), locator: 's.v. "gargoyle"', label: 'sub verbo' }
    expect(en.citation([cite]).text).toBe('“Speak, ‘friend’ of mine,” s.v. “gargoyle”')
  })

  // A title the style quotes sorts by its words in every locale. ⛔ In French its key began with
  // the quote and its no-break space, "«|Zeta|»", which sorted before every letter: « Zeta » first
  it('sorts a quoted title by its words', async () => {
    const fr = await compileAndEval(style('fr-FR'))
    const items = [article('Zeta'), { type: 'book', title: 'Alpha' }]
    expect(items.sort((a, b) => fr.bibliographySort(a, b, {})).map((item) => item.title)).toEqual(['Alpha', 'Zeta'])
  })
})

describe('display', () => {
  const style = (bibliography) => compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Display</title><id>display</id></info>
  <citation><layout><text variable="title"/></layout></citation>
  ${bibliography}
</style>`)
  const book = { type: 'book', title: 'A Book', author: [{ family: 'Doe', given: 'Jo' }], issued: { 'date-parts': [[1999]] } }

  // An element of the bibliography's layout that display sets apart, as citeproc-js sets it: a div
  // in HTML, a line of its own in text, the layout's suffix in the last. ⛔ Not read: an annotation
  // ran on after its entry, "https://doi.org/10.1000/xyzThis is the annotation."
  it('sets an element of the layout apart, in a div and on a line of its own', async () => {
    const s = await style(`<bibliography><layout suffix=".">
    <group display="block"><names variable="author"/></group>
    <group display="left-margin"><date variable="issued"><date-part name="year"/></date></group>
    <group display="right-inline"><text variable="title"/></group>
    <choose><if variable="note"><text variable="note" display="indent"/></if></choose>
  </layout></bibliography>`)
    const entry = s.bibliography(book)
    expect(entry.text).toBe('Jo Doe\n1999 A Book.')
    expect(entry.html).toBe('<div class="csl-entry"><div class="csl-block"><span class="csl-author">Jo Doe</span></div>' +
      '<div class="csl-left-margin"><span class="csl-issued">1999</span></div>' +
      '<div class="csl-right-inline"><span class="csl-title">A Book</span>.</div></div>')
    expect(s.bibliography({ ...book, note: 'A note' }).text).toBe('Jo Doe\n1999 A Book\n    A note.')
  })

  // The punctuation that starts a display goes before it, to what it follows, as citeproc-js moves
  // it (Arctic's ". " before the link in its block), and a display inside another element, or with
  // second-field-align, sets nothing apart, as citeproc-js reads it. ⛔ "A Book 45–67\n. https://…"
  it('moves the punctuation at a display\'s start before it, and sets apart only the layout\'s own elements', async () => {
    const s = await style(`<bibliography><layout>
    <group delimiter=" "><text variable="title"/><group display="block"><text variable="page"/></group></group>
    <group display="block"><text variable="URL" prefix=". "/></group>
  </layout></bibliography>`)
    expect(s.bibliography({ ...book, page: '45-67', URL: 'https://example.org' }).text).toBe('A Book 45–67.\nhttps://example.org')
    const sfa = await style(`<bibliography second-field-align="flush"><layout>
    <text variable="citation-number" prefix="[" suffix="]"/><text variable="title" display="block"/>
  </layout></bibliography>`)
    expect(sfa.bibliography({ ...book, 'citation-number': 1 }).text).toBe('[1] A Book')
  })
})

describe('a number\'s text case', () => {
  // As it renders, in its locale's language (CSL). ⛔ It was dropped: "xxiii" for <number
  // form="roman" text-case="uppercase"/> (the suite's textcase_UppercaseNumber)
  it('cases a number as it renders', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">
  <info><title>Number case</title><id>number-case</id></info>
  <citation><layout><number variable="volume" form="roman" text-case="uppercase"/><number variable="edition" form="long-ordinal" text-case="capitalize-first" prefix="; "/></layout></citation>
</style>`)
    expect(s.citation([{ item: { type: 'book', volume: '23', edition: '1' } }]).text).toBe('XXIII; First')
  })
})

describe('a date\'s text case and formatting', () => {
  // A date part's, inside its affixes, the style's over its locale's, and the date's own (CSL).
  // ⛔ All were dropped: "Dec. 2005" for the locale's uppercase month, ABNT's "1 Mar. 2024"
  it('renders a part\'s and the date\'s', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Date parts</title><id>date-parts</id></info>
  <locale><date form="text"><date-part name="day" suffix=" "/><date-part name="month" suffix=" " text-case="uppercase"/><date-part name="year"/></date></locale>
  <citation><layout>
    <date variable="issued"><date-part name="day" suffix=" " font-weight="bold"/><date-part name="month" form="short" text-case="lowercase" prefix="(" suffix=") "/><date-part name="year" font-style="italic"/></date>
    <date variable="issued" form="text" date-parts="year-month" prefix=" / "><date-part name="month" form="short"/></date>
    <date variable="accessed" text-case="uppercase" prefix=" / "><date-part name="month" suffix=" "/><date-part name="year"/></date>
  </layout></citation>
</style>`)
    const r = s.citation([{ item: { type: 'book', issued: { 'date-parts': [[2005, 12, 15]] }, accessed: { 'date-parts': [[2024, 3, 1]] } } }])
    expect(r.text).toBe('15 (dec.) 2005 / DEC. 2005 / MARCH 2024')
    expect(r.html).toContain('<b>15</b> (dec.) <i>2005</i>')
  })
})

describe('a type test', () => {
  // The item has one of the types, whatever the match, as citeproc-js reads it (no item has two).
  // ⛔ Under match="all" each type was a test of its own: ASA's <if type="book dataset"
  // variable="version" match="all"> was never true, and a dataset's title went in quotes
  it('is one test for all its types', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Type</title><id>type</id></info>
  <citation><layout><choose><if type="book dataset" variable="version" match="all"><text value="yes"/></if><else><text value="no"/></else></choose></layout></citation>
</style>`)
    const test = (item) => s.citation([{ item }]).text
    expect(test({ type: 'dataset', version: '2.1' })).toBe('yes')
    expect(test({ type: 'book', version: '2' })).toBe('yes')
    expect(test({ type: 'dataset' })).toBe('no')
    expect(test({ type: 'report', version: '2' })).toBe('no')
    const asa = await compileAndEval(readFileSync(join(fixturesDir, 'american-sociological-association.csl'), 'utf-8'))
    const dataset = { type: 'dataset', title: 'Climate observations', author: [{ literal: 'World Health Organization' }], issued: { 'date-parts': [[2021]] }, publisher: 'Zenodo', version: '2.1' }
    expect(asa.bibliography(dataset).text).toBe('World Health Organization. 2021. Climate observations: Version 2.1. Zenodo.')
  })
})

describe('is-numeric', () => {
  // As CSL 1.0.2 has it: numbers alone, each with letters before or after it, apart by a comma, a
  // hyphen, an ampersand or a slash, with or without spaces. ⛔ Whatever began with a digit:
  // "2nd edition" was numeric, "D2" was not, and MLA's patent "US1234567" lost its "no." label
  it('takes numbers with prefixes and suffixes, and not a number with a word', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Numeric</title><id>numeric</id></info>
  <citation><layout><choose><if is-numeric="number"><text value="yes"/></if><else><text value="no"/></else></choose></layout></citation>
</style>`)
    const numeric = (number) => s.citation([{ item: { type: 'book', number } }]).text
    for (const n of ['2', '2nd', 'D2', '2b', 'L2d', 'US1234567', 'S1-S10', '2, 3', '2,3', '2-4', '2–4', '2 & 4', '1/2', 12]) expect(numeric(n), n).toBe('yes')
    for (const n of ['second', '2nd edition', '42 suppl', '10.1', 'ISO 9001', 'vol. 2', 'n/a', 'via']) expect(numeric(n), n).toBe('no')
    const mla = await compileAndEval(readFileSync(join(fixturesDir, 'mla.csl'), 'utf-8'))
    const patent = { type: 'patent', title: 'A better mousetrap', author: [{ family: 'Inventor', given: 'Ivy' }], number: 'US1234567', issued: { 'date-parts': [[1999, 2, 28]] } }
    expect(mla.bibliography(patent).text).toBe('Inventor, Ivy. A Better Mousetrap. no. US1234567, 28 Feb. 1999.')
  })
})

describe('a cite\'s position', () => {
  // A cite is the first of its item unless the caller says otherwise (ctx.position), as no cite is
  // cited before it, and a position test is false in the bibliography (CSL). ⛔ No cite had a
  // position: Chicago author-date's interview cited in the text only, which has no entry, printed
  // "(Novelist, “On Writing”)" for "(Nia Novelist, “On Writing,” October 1, 2016, Audio recording)"
  it('is first unless the caller gives one, and no position in the bibliography', async () => {
    const s = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Position</title><id>position</id></info>
  <macro name="title"><choose><if position="first"><text variable="title"/></if><else><text variable="title" form="short"/></else></choose></macro>
  <citation><layout><text macro="title"/></layout></citation>
  <bibliography><layout><text macro="title"/></layout></bibliography>
</style>`)
    const item = { type: 'book', title: 'A long title', 'title-short': 'Short' }
    expect(s.citation([{ item }]).text).toBe('A long title')
    expect(s.citation([{ item }], { position: 'subsequent' }).text).toBe('Short')
    expect(s.bibliography(item).text).toBe('Short')
    const chicago = await compileAndEval(readFileSync(join(fixturesDir, 'chicago-author-date.csl'), 'utf-8'))
    const interview = { type: 'interview', title: 'On writing', author: [{ family: 'Novelist', given: 'Nia' }], issued: { 'date-parts': [[2016, 10, 1]] }, medium: 'Audio recording' }
    expect(chicago.citation([{ item: interview }]).text).toBe('(Nia Novelist, “On Writing,” October 1, 2016, Audio recording)')
  })
})

describe('the cites of a citation', () => {
  // Apart by the layout's delimiter, none where it has none (CSL), as citeproc-js joins them.
  // ⛔ "; ": wikipedia-templates' "</ref>; <ref>", spip-cite's "(Smith 2020) ; (Brown 2022)"
  it('joins them with nothing where the layout has no delimiter', async () => {
    const style = (attrs) => compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Delimiter</title><id>delimiter</id></info>
  <citation><layout${attrs}><text variable="title" prefix="&lt;ref>" suffix="&lt;/ref>"/></layout></citation>
</style>`)
    const cites = [{ item: { type: 'book', title: 'A' } }, { item: { type: 'book', title: 'B' } }]
    expect((await style('')).citation(cites).text).toBe('<ref>A</ref><ref>B</ref>')
    expect((await style(' delimiter=""')).citation(cites).text).toBe('<ref>A</ref><ref>B</ref>')
    expect((await style(' delimiter=", "')).citation(cites).text).toBe('<ref>A</ref>, <ref>B</ref>')
  })
})

describe('cite grouping', () => {
  const style = (yearSuffix) => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Grouping Test</title><id>grouping</id></info>
  <citation disambiguate-add-year-suffix="true" collapse="year-suffix">
    <sort><key variable="issued" sort="descending"/></sort>
    <layout delimiter="; "><group delimiter=" "><names variable="author"><name form="short"/><substitute><names variable="editor"/></substitute></names><group><date variable="issued"><date-part name="year"/></date>${yearSuffix}</group></group></layout>
  </citation>
</style>`
  const item = (title, year, suffix) => ({ type: 'book', title, author: [{ family: 'Smith', given: 'Jo' }], issued: { 'date-parts': [[year]] }, ...(suffix && { 'year-suffix': suffix }) })
  const a = item('A', 2020, 'a')
  const b = item('B', 2021)
  const c = item('C', 2020, 'b')

  // A citation that groups its cites renders the registry's plan for them (@citestyle/registry):
  // their order (_ordered), a cite without its names (_nn.off) or with its year suffix alone
  // (_nn.only), and the delimiter before it (_delim). Its first <names> records the names it
  // renders, those of its <substitute> too, in _nn. ⛔ Ignored: "Smith 2021; Smith 2020a; Smith
  // 2020b", by the sort, every cite whole, the layout's delimiter between them.
  it('renders the plan the registry gives it, and records the names', async () => {
    for (const ys of ['<text variable="year-suffix"/>', '']) {
      const s = await compileAndEval(style(ys))
      const plan = [{ item: a }, { item: b, _nn: { off: true }, _delim: ', ' }, { item: c, _nn: { off: true, only: true }, _delim: ' & ' }]
      expect(s.citation(plan, { _ordered: true }).text).toBe('Smith 2020a, 2021 & b')
      const nn = {}
      s.citation([{ item: a, _nn: nn }])
      expect(nn.names).toContain('Smith')
      const edited = {}
      s.citation([{ item: { ...a, author: undefined, editor: [{ family: 'Roe', given: 'Al' }] }, _nn: edited }])
      expect(edited.names).toContain('Roe')
    }
  })
})

describe('year suffix after the year', () => {
  const style = (citeExtra = '') => `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Year Suffix Test</title><id>ysuffix</id></info>
  <citation disambiguate-add-year-suffix="true"><layout><group delimiter=" "><names variable="author"><name form="short"/></names><date variable="issued"><date-part name="year"/></date><date variable="issued" prefix="[" suffix="]"><date-part name="year"/></date>${citeExtra}</group></layout></citation>
  <bibliography><layout><group delimiter=" "><names variable="author"><name form="short"/></names><date variable="issued" prefix="(" suffix=")"><date-part name="year"/></date><text variable="title"/></group></layout></bibliography>
</style>`
  const item = { type: 'book', title: 'Title', author: [{ family: 'Smith', given: 'Jo' }], issued: { 'date-parts': [[2020]] }, 'year-suffix': 'a' }

  // CSL 1.0.2: with no year-suffix rendered, the suffix follows the first year a date renders, in
  // the cite and in the entry; rendered in the citation only, it is not printed in the bibliography.
  // ⛔ No suffix: "Smith 2020 [2020]", "Smith (2020) Title"
  it('follows the first year a date renders, when the style renders no year-suffix', async () => {
    const s = await compileAndEval(style())
    expect(s.citation([{ item }]).text).toBe('Smith 2020a [2020]')
    expect(s.bibliography(item).text).toBe('Smith (2020a) Title')
    const own = await compileAndEval(style('<text variable="year-suffix"/>'))
    expect(own.citation([{ item }]).text).toBe('Smith 2020 [2020] a')
    expect(own.bibliography(item).text).toBe('Smith (2020) Title')
  })
})

describe('citation sort', () => {
  const style = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Citation Sort Test</title><id>csort</id></info>
  <macro name="authors"><names variable="author"><name form="short"/></names></macro>
  <citation>
    <sort><key macro="authors"/><key variable="issued" sort="descending"/></sort>
    <layout delimiter="; "><group delimiter=" "><text macro="authors"/><date variable="issued"><date-part name="year"/></date><text variable="locator"/></group></layout>
  </citation>
</style>`
  const book = (family, year) => ({ type: 'book', author: [{ family, given: 'Al' }], issued: { 'date-parts': [[year]] } })
  let s

  beforeAll(async () => {
    s = await compileAndEval(style)
  })

  // CSL: the citation's <sort> orders its cites. ⛔ They printed as given: "Zeta 2019; Adams 2018;
  // Adams 2020"
  it('orders the cites by its keys', () => {
    const cites = [book('Zeta', 2019), book('Adams', 2018), book('Adams', 2020)].map((item) => ({ item }))
    expect(s.citation(cites).text).toBe('Adams 2020; Adams 2018; Zeta 2019')
    expect(s.citationSort(book('Zeta', 2019), book('Adams', 2018), {})).toBeGreaterThan(0)
  })

  // A sort key has no year suffix, as in citeproc-js: the registry gives the suffixes in the
  // bibliography's order. ⛔ "2020a; 2020b": the suffix sorted the cites
  it('sorts by a macro without its year suffix', async () => {
    const years = await compileAndEval(`<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Year Sort Test</title><id>ysort</id></info>
  <macro name="year"><date variable="issued"><date-part name="year"/></date><text variable="year-suffix"/></macro>
  <citation><sort><key macro="year"/></sort><layout delimiter="; "><text macro="year"/></layout></citation>
</style>`)
    const cites = ['b', 'a'].map((suffix) => ({ item: { type: 'book', issued: { 'date-parts': [[2020]] }, 'year-suffix': suffix } }))
    expect(years.citation(cites).text).toBe('2020b; 2020a')
  })

  // Cites its keys do not tell apart keep the order they are given in, each with its own locator
  it('keeps the order of cites its keys do not tell apart', () => {
    const cites = [{ item: book('Zeta', 2019), locator: '2' }, { item: book('Adams', 2018) }, { item: book('Zeta', 2019), locator: '1' }]
    expect(s.citation(cites).text).toBe('Adams 2018; Zeta 2019 2; Zeta 2019 1')
  })
})

describe('the style\'s notice', () => {
  it('opens a compiled module with the style\'s title, link, authors and rights, kept by minifiers', () => {
    const { code } = compile(readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8'))
    const notice = code.slice(0, code.indexOf('*/') + 2)
    expect(notice.startsWith('/*! APA Style 7th edition\n')).toBe(true)
    expect(notice).toContain(' * http://www.zotero.org/styles/apa\n')
    expect(notice).toContain(' * Authors: Brenton M. Wiernik <zotero@wiernik.org> https://orcid.org/0000-0001-9560-6336; Andrew Dunning')
    expect(notice).toContain(' * This work is licensed under a Creative Commons Attribution-ShareAlike 3.0 License (http://creativecommons.org/licenses/by-sa/3.0/)')
  })

  it('names the contributors too', () => {
    const { code } = compile(readFileSync(join(fixturesDir, 'nature.csl'), 'utf-8'))
    expect(code.slice(0, code.indexOf('*/'))).toMatch(/\n \* Contributors: \S/)
  })

  it('has none for a style whose <info> holds nothing to credit', () => {
    expect(compile(simpleStyle.replace(/<title>.*<\/title>/, '<title/>').replace(/<id>.*<\/id>/, '<id/>')).code.startsWith('// Generated')).toBe(true)
  })
})

describe('compile APA', () => {
  let style

  // Compile APA once for all tests
  it('compiles APA 7th edition', async () => {
    const apaCsl = readFileSync(join(fixturesDir, 'apa.csl'), 'utf-8')
    style = await compileAndEval(apaCsl)
    expect(style.meta.id).toBe('apa')
    expect(style.meta.title).toContain('APA')
  })

  it('formats article-journal correctly', () => {
    const item = {
      type: 'article-journal',
      title: 'A study of citation formatting',
      author: [
        { family: 'Smith', given: 'John Andrew' },
        { family: 'Jones', given: 'Barbara Carol' },
      ],
      issued: { 'date-parts': [[2024]] },
      'container-title': 'Journal of Examples',
      volume: '12',
      issue: '3',
      page: '45-67',
      DOI: '10.1234/example',
    }
    const bib = style.bibliography(item)
    expect(bib.text).toBe(
      'Smith, J. A., & Jones, B. C. (2024). A study of citation formatting. Journal of Examples, 12(3), 45\u201367. https://doi.org/10.1234/example'
    )

    const cit = style.citation([{ item }])
    expect(cit.text).toBe('(Smith & Jones, 2024)')
  })

  it('formats book correctly', () => {
    const item = {
      type: 'book',
      title: 'The art of computer programming',
      author: [{ family: 'Knuth', given: 'Donald Ervin' }],
      issued: { 'date-parts': [[1997]] },
      publisher: 'Addison-Wesley',
      edition: '3',
      volume: '1',
    }
    const bib = style.bibliography(item)
    expect(bib.text).toContain('Knuth, D. E.')
    expect(bib.text).toContain('(1997)')
    expect(bib.text).toContain('Addison-Wesley')
    expect(bib.text).toContain('3rd ed.')
    expect(bib.text).toContain('Vol. 1')
  })

  it('formats chapter correctly', () => {
    const item = {
      type: 'chapter',
      title: 'Memory management',
      author: [{ family: 'Garcia', given: 'Maria' }],
      editor: [{ family: 'Williams', given: 'Thomas' }],
      issued: { 'date-parts': [[2020]] },
      'container-title': 'Systems programming',
      publisher: 'Academic Press',
      page: '145-189',
      DOI: '10.1000/ch',
    }
    const bib = style.bibliography(item)
    expect(bib.text).toContain('Garcia, M.')
    expect(bib.text).toContain('In T. Williams')
    expect(bib.text).toContain('pp.')
    expect(bib.text).toContain('Academic Press')
  })

  // An inverted name's suffix follows its given name, and so does its dropping particle (CSL).
  // ⛔ Both stayed with the family name: "King Jr., M. L., & von Humboldt, A." and "(King Jr. & von Humboldt, 2001)".
  it('inverts a name with a suffix or a dropping particle as CSL orders its parts', () => {
    const item = {
      type: 'book',
      title: 'Letters on science',
      author: [{ family: 'King', given: 'Martin Luther', suffix: 'Jr.' }, { family: 'Humboldt', given: 'Alexander', 'dropping-particle': 'von' }],
      issued: { 'date-parts': [[2001]] },
      publisher: 'Particle Press',
    }
    expect(style.bibliography(item).text).toBe('King, M. L., Jr., & Humboldt, A. von. (2001). Letters on science. Particle Press.')
    expect(style.citation([{ item }]).text).toBe('(King & Humboldt, 2001)')
  })

  it('returns structured parts', () => {
    const item = {
      type: 'article-journal',
      title: 'Test',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] },
      DOI: '10.1234/test',
      'container-title': 'Journal',
    }
    const bib = style.bibliography(item)
    expect(bib.parts.title).toBe('Test')
    expect(bib.parts.doi).toBe('10.1234/test')
    expect(bib.parts.year).toBe('2024')
    expect(bib.links.doi).toBe('https://doi.org/10.1234/test')
  })

  it('generates bibliographySort function', () => {
    expect(typeof style.bibliographySort).toBe('function')
  })
})
