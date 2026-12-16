# @citestyle/bibtex

Parse BibTeX files into CSL-JSON and export CSL-JSON back to BibTeX. Handles the real-world messiness of BibTeX: LaTeX accent commands, `@string` abbreviations, `#` concatenation, name particles (von, de la), suffixes (Jr., III), and corporate authors.

Use this to bring BibTeX references into the Citestyle formatting pipeline, or to export formatted bibliographies back to BibTeX for sharing with LaTeX users.

## Installation

```bash
npm install @citestyle/bibtex
```

## Parse BibTeX to CSL-JSON

```javascript
import { parseBibtex } from '@citestyle/bibtex'

const bibtex = `
@article{smith2024,
  author = {Smith, John and de la Cruz, Maria},
  title = {A Study of {DNA} Replication},
  journal = {Nature},
  year = {2024},
  volume = {620},
  pages = {100--108},
  doi = {10.1038/example}
}
`

const items = parseBibtex(bibtex)

items[0].title                                // "A Study of DNA Replication"
items[0].author[0].family                     // "Smith"
items[0].author[1]['non-dropping-particle']    // "de la"
items[0].page                                 // "100-108"
items[0].DOI                                  // "10.1038/example"
```

## Export CSL-JSON to BibTeX

```javascript
import { exportBibtex } from '@citestyle/bibtex'

const output = exportBibtex([{
  id: 'smith2024',
  type: 'article-journal',
  title: 'A Study of DNA Replication',
  author: [{ family: 'Smith', given: 'John' }],
  issued: { 'date-parts': [[2024]] },
  'container-title': 'Nature',
  volume: '620',
  page: '100-108',
  DOI: '10.1038/example',
}])

// @article{smith2024,
//   author = {Smith, John},
//   title = {A Study of DNA Replication},
//   journal = {Nature},
//   year = {2024},
//   volume = {620},
//   pages = {100--108},
//   doi = {10.1038/example}
// }
```

## Full pipeline: BibTeX to formatted bibliography

```javascript
import { parseBibtex } from '@citestyle/bibtex'
import { createRegistry } from '@citestyle/registry'
import * as apa from '@citestyle/styles/apa'

const items = parseBibtex(readFileSync('references.bib', 'utf-8'))

const registry = createRegistry(apa)
registry.addItems(items)

const bibliography = registry.getBibliography()
bibliography.forEach(entry => {
  console.log(entry.html)   // Semantic HTML with CSS classes and linked DOIs
  console.log(entry.text)   // Plain text for copy-paste
})
```

## LaTeX to Unicode conversion

```javascript
import { convertLatex } from '@citestyle/bibtex'

convertLatex('Universit\\"at M\\"unchen')   // "Universität München"
convertLatex('Sch\\"onfinkel')               // "Schönfinkel"
convertLatex('{\\ss}')                       // "ß"
convertLatex('\\o')                          // "ø"
convertLatex("Caf\\'e")                      // "Café"
```

120+ LaTeX accent and command mappings. Covers `\"`, `\'`, `\^`, `\~`, `\``, `\c`, `\v`, `\=`, `\H`, `\u`, `\d`, `\b`, `\k`, and special commands (`\ss`, `\o`, `\O`, `\ae`, `\AE`, `\aa`, `\AA`, `\l`, `\L`, `\i`, `\j`).

## API

### `parseBibtex(str) → CslItem[]`

Parse a BibTeX string into CSL-JSON items.

**Supported entry types**: `@article`, `@book`, `@inproceedings`, `@incollection`, `@inbook`, `@phdthesis`, `@mastersthesis`, `@misc`, `@techreport`, `@unpublished`, `@proceedings`, `@manual`, `@conference`, `@booklet`, `@online`

**Handles**:
- LaTeX accent and command conversion (120+ mappings)
- `@string` abbreviation expansion and `#` concatenation
- Braced and quoted string values, nested brace stripping
- Month abbreviations (`jan`–`dec`)
- Name parsing with particles (`von`, `de`, `de la`) and suffixes (`Jr.`, `III`)
- Corporate/institutional authors via double braces: `{{World Health Organization}}`
- biblatex's fields, as Zotero, Better BibTeX and JabRef write them: `journaltitle`, `urldate`, `location`, `shorttitle`, `shortjournal`
- biblatex's dates, as Biber reads them: `date`, `urldate`, `origdate` (`original-date`) and `eventdate` (`event-date`), in ISO 8601-2 with what EDTF adds:
  - `2024-05-12`, with any time after it left out, and ranges such as `2020/2021`
  - open ranges: `1988/..` and `1988/` print "1988–". CSL-JSON can't express a range with no start, so `../1988` gives its end alone
  - approximate or uncertain dates (`1034~`, `1565?`), read as `circa`
  - seasons (`2003-21`), as CSL's months 13–16
  - unspecified digits: `199X` is the range 1990–1999
  - years before 1 AD: ISO 8601 has a year 0 (1 BC), so `-0043` is 44 BC (`-44` in CSL-JSON). BibTeX's `year` has no year 0: `year = {-43}` is 43 BC (`-43`). Biber gives it no era, so biblatex prints it as written

  `date` takes precedence over BibTeX's `year` and `month`, as in Biber. The `month` still supplies the month when the `date` gives only a year. A date Biber can't read is ignored, and `year` and `month` are used instead
- The language the work is in, from `language`, else biblatex's `langid` (where Better BibTeX writes a Zotero item's), as a BCP 47 code where it is a name babel or polyglossia knows: `english` is `en`, `american` `en-US`, `british` `en-GB`, `ngerman` and `langgerman` `de`, `french` `fr`. A style title-cases an English item's titles only (CSL 1.0.2) and reads the language by its first two letters, as citeproc-js does, so `american` as written would not be English. Any other value is kept as written

### `exportBibtex(items) → string`

Serialize CSL-JSON items to BibTeX. Produces clean output with en-dash page ranges (`--`) and proper name formatting. A short title is written as `shorttitle`, a journal's abbreviation as `shortjournal`. The access date, the original's date and the event's are written as biblatex's `urldate`, `origdate` and `eventdate`. The date is written as `year` and `month`. When it holds more than those can (a day, a range, `circa`, a season), biblatex's `date` is written as well. Biber reads the `date` over `year` and `month`, and so does `parseBibtex`, so the date comes back whole. A literal or raw date isn't written.

### `convertLatex(str) → string`

Convert LaTeX accent sequences and special commands to Unicode characters. Useful when processing individual BibTeX field values outside of the full parser.
