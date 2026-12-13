# @citestyle/core

Shared runtime library for the Citestyle ecosystem. Every compiled CSL style imports from this package — it provides the formatting functions that styles call at runtime (name formatting, date formatting, text-case transforms, number formatting, page ranges, and HTML output).

**You probably don't need to install this directly.** It's automatically pulled in as a dependency of compiled styles and `@citestyle/registry`. This documentation is for contributors, advanced use cases, and anyone curious about what's under the hood.

## Installation

```bash
npm install @citestyle/core
```

~13KB minified and gzipped, of which a compiled style bundles what it uses (about 10KB). Zero dependencies. Works in Node.js and browsers.

## What it does

When the Citestyle compiler transforms a `.csl` file into JavaScript, the generated code calls functions from this package instead of inlining the logic. This keeps each compiled style small (~3-5KB) while sharing the heavier formatting logic (~6-8KB) across all styles.

For example, a compiled APA style might generate:

```javascript
// Generated code in apa.js — calls into @citestyle/core
import { formatNames, formatDate, applyTextCase, toHtml } from '@citestyle/core'

// The style bakes in the *configuration*, core provides the *implementation*
formatNames(item.author, { and: 'symbol', initializeWith: '. ', nameAsSortOrder: 'first' })
```

## API

### Name formatting

#### `formatNames(names, config?)`

Format CSL name objects according to style-specific rules. Handles et-al truncation, particles (von, de la) in their own fields or, as Zotero writes them, in the family and given names (`"van Gogh"`, parsed as citeproc-js parses them), sort order, initialization, and all five CSL `disambiguate-add-givenname` rules.

```javascript
import { formatNames } from '@citestyle/core'

formatNames(
  [{ family: 'Smith', given: 'John' }, { family: 'Doe', given: 'Jane' }],
  { and: 'text', delimiter: ', ', initializeWith: '. ' }
)
// → "J. Smith and J. Doe"

formatNames(
  [{ family: 'Cruz', given: 'Maria', 'non-dropping-particle': 'de la' }, { family: 'King', given: 'Martin Luther', suffix: 'Jr.' }],
  { nameAsSortOrder: 'all', sortSeparator: ', ', delimiter: '; ' }
)
// → "Cruz, Maria de la; King, Martin Luther, Jr."
// With demoteNonDroppingParticle: 'never' (or 'sort-only'): "de la Cruz, Maria; King, Martin Luther, Jr."
```

**Config options**: `and`, `delimiter`, `delimiterPrecedesLast`, `etAlMin`, `etAlUseFirst`, `etAlUseLast`, `initialize`, `initializeWith`, `initializeWithHyphen`, `nameAsSortOrder`, `sortSeparator`, `demoteNonDroppingParticle`, `nameParts`, `format` (the `<name>` element's own formatting and affixes, which go on each name, as in citeproc-js: "[*Doe*] and [*Roe*]"), `etAlTerm` (an empty one prints no term), `etAlFormat` (the `<et-al>` element's formatting, on the term: "*et al.*"), `form`, `sortKey` (the names as a sort key, each one's parts apart: see [Sorting](#sorting)).

#### `subsequentAuthor(sas, rendered, etAl?)`

A bibliography's subsequent-author-substitute ("———" for names the entry before has too), in the first names an entry renders. `@citestyle/registry` renders the entries in order and gives each a record, `{ sub, rule, prev }`; the first names that render, each name as rendered or what a `<substitute>` rendered in their place (a title, as one name), are recorded in it for the entry after and returned with the substitute where the style's rule puts it:

| Rule | Names that match the entry before's | Example |
|---|---|---|
| `complete-all` (default) | all, and both or neither end in "et al.": the substitute for the whole list | "Norman, D. A." after "Norman, D. A." → "——" |
| `complete-each` | all: the substitute for each name | "Norman, D. A., and A. Lee" after the same → "——, and ——" |
| `partial-each` | the substitute for each, from the first to one that does not | "Norman, D. A., and A. Lee" after "Norman, D. A." → "——, and A. Lee" |
| `partial-first` | the substitute for the first | "Norman, D. A., and A. Lee" after the same → "——, and A. Lee" |

The names' label and affixes stay ("——, eds."). `formatNames` takes the record as `config._sas`; a compiled style passes it from `ctx._sas`.

```javascript
import { subsequentAuthor } from '@citestyle/core'

const first = { sub: '——', prev: null }
subsequentAuthor(first, ['Norman, D. A.'])           // → ['Norman, D. A.']
const second = { sub: '——', rule: 'partial-each', prev: { names: first.names, etAl: first.etAl } }
subsequentAuthor(second, ['Norman, D. A.', 'A. Lee']) // → ['——', 'A. Lee']
```

### Date formatting

#### `formatDate(date, config?, yearSuffix?)`

Format CSL date objects with configurable parts, localized month terms, ranges, and seasons. A compiled style whose CSL renders no `year-suffix` passes the cite's or entry's year suffix as `{ s }`: it follows the first year that renders ("2024a"), as CSL says. With `{ only: true }`, a cite the registry collapses to its year suffix ("2024a, b"), the first date that renders a year renders the suffix alone.

```javascript
import { formatDate } from '@citestyle/core'

formatDate(
  { 'date-parts': [[2024, 3, 15]] },
  { dateParts: [{ name: 'year' }, { name: 'month', form: 'long', prefix: ', ' }, { name: 'day', prefix: ' ' }] }
)
// → "2024, March 15"
```

A part's `textCase` (a CSL text-case value) and its formatting (`fontStyle: 'italic'`, `fontWeight: 'bold'`, `fontVariant: 'small-caps'`, `textDecoration: 'underline'`, `verticalAlign: 'sup'` or `'sub'`) apply to its text, inside its affixes, as formatting tokens.

A year before the common era takes the locale's "bc" term, and one of fewer than four digits its "ad" term, as CSL says ("44 BC", "79 AD"; English when no `locale` is given). A month or a day that is not a number, or is 0, is none (`["2000", "", ""]` is the year 2000). A month from 13 to 24 is a season, as citeproc-js reads it: 13 to 16 are Spring to Winter, and again 17 to 20 and 21 to 24, rendered in words and not as a number. The date's own `season` (a term from 1 to 4, or a name as written) renders when it has no month.

A range (two date-parts arrays) splits at the largest part that differs: that part and the ones below it render for each date, around that part's `rangeDelimiter` (an en dash by default), and the parts above it once, as CSL says. An end year of 0 is an open range.

```javascript
const us = { dateParts: [{ name: 'month', suffix: ' ' }, { name: 'day', suffix: ', ' }, { name: 'year' }] }
formatDate({ 'date-parts': [[2000, 5, 3], [2000, 5, 9]] }, us)  // → "May 3–9, 2000"
formatDate({ 'date-parts': [[2000, 5, 3], [2000, 6, 9]] }, us)  // → "May 3–June 9, 2000"
formatDate({ 'date-parts': [[1999, 5, 3], [2000, 6, 9]] }, us)  // → "May 3, 1999–June 9, 2000"
formatDate({ 'date-parts': [[1987], [0]] }, { dateParts: [{ name: 'year' }] })  // → "1987–"
```

A literal date (`{ literal }`, or a raw one with no year) renders in the year's place, as citeproc-js has it, and nothing in a date with no year part. It takes the year's prefix and suffix when the year is all the date renders, but not when other parts render beside it, nor in a localized date (`localized`, which `dateConfig` sets).

```javascript
formatDate({ literal: 'Spring 2010' }, { dateParts: [{ name: 'year', prefix: '(', suffix: ')' }] })  // → "(Spring 2010)"
```

#### `readDate(date)`

A CSL-JSON date as a style reads it: as it is, or, when it has no date-parts, as its `raw` string gives them, as citeproc-js reads one. `formatDate`, `dateSortKey`, a compiled style's `is-uncertain-date` and the registry all read a date through it. It reads numeric dates (a month before a day unless the first number is over 12), English month and season names, ranges (with a hyphen, a slash or a dash), eras and circa markers. A raw date with no year, or a day with no month, is a literal date, rendered as written.

```javascript
import { readDate } from '@citestyle/core'

readDate({ raw: '2020-05-12' })       // → { raw, 'date-parts': [[2020, 5, 12]] }
readDate({ raw: 'May–June 2020' })    // → { raw, 'date-parts': [[2020, 5], [2020, 6]] }
readDate({ raw: 'Spring 2020' })      // → { raw, 'date-parts': [[2020, 13]] }, a season
readDate({ raw: 'c. 1900' })          // → { raw, 'date-parts': [[1900]], circa: true }
readDate({ raw: 'in press' })         // → { raw, literal: 'in press' }
```

### Text-case transforms

All transforms respect `<span class="nocase">` protection in CSL-JSON values — brand names like "iPhone" and chemical terms like "pH" are preserved.

#### `applyTextCase(str, textCase, lang?)`

Unified entry point for all CSL text-case values. It cases what a compiled style's macro or group renders through its formatting tokens, and keeps each semantic span's class name as written (`<span class="csl-title">` under `uppercase`). Title case is for English only (CSL 1.0.2): given a `lang` that does not start with "en", `'title'` leaves the text as written. A compiled style passes it for each variable and macro it title-cases: the item's `language`, else the language of the style's default locale (its `default-locale`, or the one it was compiled with). The locale pack passed as it formats sets terms, dates and quotes, and never decides whether an item's titles are recased.

```javascript
import { applyTextCase } from '@citestyle/core'

applyTextCase('the art of war', 'title')              // "The Art of War"
applyTextCase('A STUDY OF DNA', 'sentence')            // "A study of DNA"
applyTextCase('proceedings of the IEEE', 'title')      // "Proceedings of the IEEE"
applyTextCase('<span class="nocase">iPhone</span> sales', 'uppercase')
                                                       // "IPHONE SALES" → no: "iPhone SALES"
applyTextCase('Syntax und Stilistik', 'title', 'de')   // "Syntax und Stilistik"
```

**Supported values**: `'lowercase'`, `'uppercase'`, `'capitalize-first'`, `'capitalize-all'`, `'title'`, `'sentence'`.

#### Individual transforms

- **`titleCase(str)`** — Title case with stop-word handling, as CSL 1.0.2 and citeproc-js case it: each part of a hyphenated, dashed or slashed word is a word ("Self-Evaluation", "Out-of-Fashion"); a stop word after a colon, a question mark or an exclamation mark is capitalized; lowercase name particles (von, van, de) and a lone Greek letter ("β-Carotene") stay as written. Preserves acronyms, nocase spans and markup tags (`<i>`, `<sc>`). A string in capitals throughout is left as written, as citeproc-js leaves it ("CMAJ", "PLOS ONE", "U.S."): CSL 1.0.2 would lowercase all but the first letter of each word ("Cmaj"). Its stop words are citeproc-js's: articles, conjunctions and prepositions of any length ("Learning through Play"), as MLA and Chicago lowercase them, where CSL 1.0.2 lists 26 words. A stop word written with a capital mid-title is lowercased if it is one of CSL's ("And"), but not a letter alone ("Vitamin A"); any other keeps its capital, as citeproc-js keeps it ("Next Generation").
- **`sentenceCase(str)`** — Lowercase all but first word. Preserves all-caps acronyms (DNA, USA) in mixed-case input, with punctuation around them ("DNA,", "(ATP)").
- **`capitalize(str)`** — Capitalize the first character.
- **`stripNocaseSpans(str)`** — Remove `<span class="nocase">` tags without changing case. Used when a value passes through without any text-case transform.

### Number formatting

```javascript
import { ordinal, longOrdinal, roman } from '@citestyle/core'

ordinal(3)       // "3rd"
longOrdinal(2)   // "second"
roman(14)        // "xiv"
```

For ordinals in another language, with the gender of the noun they count, see `formatOrdinal` under [Locales](#locales).

### Page ranges

#### `pageRange(pages, format?, delimiter?)`

Format the ranges in a page value. Each range of numbers gets `delimiter`, the locale's `page-range-delimiter` term (an en dash by default; French uses a non-breaking hyphen), whether or not there is a `format`, as citeproc-js does. A `format`, the style's `page-range-format`, writes the second number of a rising range of plain numbers in full ("321-8" is 321–328), then shortens it as CSL 1.0.2 defines the format (`expanded`, `minimal`, `minimal-two`, `chicago-15`, `chicago-16`; `chicago` is `chicago-15`), without its prefix, which `expanded` keeps. Chicago 15 differs from Chicago 16 only in writing a four-digit range whose last three digits change in full ("1496–1504" for "1496–504"). Two numbers are a range when they have the same prefix, if any ("S12-S15"); a roman numeral counts as a number. A hyphen anywhere else stays, and an escaped one (`\-`) prints as a hyphen.

```javascript
import { pageRange } from '@citestyle/core'

pageRange('321-328')             // "321–328"  (en dash, no format)
pageRange('321-328', 'chicago-16')  // "321–28"   (Chicago: two digits from 110 to 199 of a hundred)
pageRange('101-108', 'chicago-16')  // "101–8"    (the digits that change, from 101 to 109)
pageRange('100-104', 'chicago-16')  // "100–104"  (in full from a multiple of 100)
pageRange('321-8', 'expanded')      // "321–328"
pageRange('321-328', 'minimal')  // "321–8"    (minimal abbreviation)
pageRange('42-45, 50-52', 'minimal') // "42–5, 50–2"
pageRange('1-3', undefined, '\u2011') // "1‑3"  (French)
pageRange('N110 - 5')            // "N110-5"   (not a range: the prefixes differ)
```

### Locales

Compiled styles read every locale-dependent value — terms, ordinals, month names, date formats, quotation marks, punctuation-in-quote — from a resolved locale at format time. These helpers build and read one. You need them only to write a formatter of your own: a compiled style calls them itself when it is given a pack from [`@citestyle/locales`](../locales).

- **`localize(pack, base, own?)`** — Resolve a locale pack with CSL 1.0.2's locale fallback: `base` (the en-US data a style carries), then the pack, then the style's own `<locale>` layers by `xml:lang` (`''`, the language, the dialect). A term's straight apostrophes are curly, as citeproc-js prints them (`à l’adresse`, `pagina’s`), but in a quotation mark's own term, and its spaces before high punctuation narrow no-break spaces, as a value's (`readQuotes`). Returns `null`, with a console warning the first time, for a pack whose `version` isn't `LOCALE_FORMAT`.
- **`getTerm(locale, key, plural?)`** — A term's text: `getTerm(fr, 'editor:short', true)`. A form the locale lacks falls back as CSL says (verb-short → verb → long, symbol → short → long).
- **`labelTerm(locale, key, value)`** — A `<label>`'s term for a variable's value, plural as CSL's contextual plural says: more than one number (`'1-4'`, `'2, 5'`, `'213 and 235'`, and with the locale's "and", French `'213 et 235'`), the first of them a number, with a digit in it or a roman numeral (`'S12-S15'`, `'iv-x'`, `'XII-XV'`), as citeproc-js reads them; two names, a number of pages or of volumes over 1. A number alone is one (`vol. 2`), and so are words joined (`'Michaelson-Morely'`), an identifier that starts with letters (a report's `'TR-2023-04'`, a newspaper's page in its section, `'A-12'`, `'C-3'`: a capital alone is no roman numeral) and an escaped hyphen (`'327\-30'`). Empty for an empty value.
- **`formatOrdinal(locale, n, noun?, long?)`** — `"2nd"`, `"2ᵉ"`, `"2."`, or a long ordinal, in the gender of `noun` (`'edition'` is feminine in French: `"1ʳᵉ"`).
- **`dayOrdinal(locale, day, month?)`** — A day as an ordinal, with the month's gender and `limit-day-ordinals-to-day-1` (French `"1ᵉʳ"`, `"2"`).
- **`dateConfig(locale, spec)`** — The `formatDate` configuration for one of a style's `<date>` elements: a localized date takes the locale's format.
- **`mergeLayers(lower, upper)`** — Merge two locale layers with CSL's rules: a term form is replaced on its own, with its gender; any ordinal suffix term replaces them all.
- **`LOCALE_FORMAT`** — The pack format version these read: `1`.

### Sorting

A compiled style's `bibliographySort(a, b, ctx)` compares two items with these.

#### `compareByKeys(a, b, keys, ctx)`

Compare two items by sort keys, each a function giving the key's value for an item, and a direction (`1` ascending, `-1` descending). The first key that tells them apart decides, and an empty key sorts last in either direction, as CSL says. Keys compare word by word in the collation of `ctx._L.lang` (en-US without one), case, accents and punctuation aside, and numbers by their value: "Aaa" before "ABC", "Dale" before "Dalebout", "vol. 2" before "vol. 10".

```javascript
import { compareByKeys } from '@citestyle/core'

const keys = [[(item) => item.title || '', 1], [(item) => String(item.volume ?? ''), -1]]
items.sort((a, b) => compareByKeys(a, b, keys, { _L: { lang: 'fr-FR' } }))
```

#### `dateSortKey(date, parts?)`

A date's sort key: its year, month and day, zeros for those it lacks or `parts` leaves out, so a year sorts before its months. A range sorts by its start, then its end; a year BC before those AD. Empty for no date or a literal one.

```javascript
dateSortKey({ 'date-parts': [[2000, 12]] })            // "120001200"
dateSortKey({ 'date-parts': [[2020, 3, 5]] }, ['year']) // "120200000"
```

### Citation labels

#### `citationLabel(item)`

An item's citation label (CSL's `citation-label` variable), for one whose data has none, as citeproc-js makes it: letters of its first names' family names, without a particle or an article before them, and the last two digits of its year. One name gives four letters, two names two each, three names two, one and one, four or more one each of the first four. An item with no names takes four letters of its title. A compiled style renders the item's own label where it has one, else this, and puts the item's year suffix after it: DIN 1505-2 alphanumeric's `[Smit20a]`.

```javascript
citationLabel({ author: [{ family: 'Smith' }], issued: { 'date-parts': [[2020]] } })                       // "Smit20"
citationLabel({ author: [{ family: 'Smith' }, { family: 'Jones' }], issued: { 'date-parts': [[2020]] } })  // "SmJo20"
citationLabel({ author: [{ family: 'van der Vlist' }], issued: { 'date-parts': [[2002]] } })              // "Vlis02"
```

### HTML output

#### `toHtml(str)`

Convert internal formatting tokens to semantic HTML. Also auto-links DOIs and URLs. This is the final output step — call it on the raw output from a compiled style function.

#### `stripFormatting(str)`

Remove all formatting tokens for clean plain text output.

An element that CSL's `display` sets apart (a compiled style's display tokens) is on a line of its own, as `toHtml`'s divs set it: a block (`csl-block`), a left margin (`csl-left-margin`) with the right-inline after it (`csl-right-inline`) apart by a space, and an indent (`csl-indent`) four spaces in:

```javascript
stripFormatting(entry)  // "Doe, Jo\n1999 A Book."  (a block, then a left margin and its right-inline)
toHtml(entry)           // '<div class="csl-block">Doe, Jo</div><div class="csl-left-margin">1999</div><div class="csl-right-inline">A Book.</div>'
```

#### `readMarkup(str)`

Read a CSL-JSON value as text (`''` for none, a number as its digits), and the rich-text markup it may carry, as Zotero writes it and citeproc-js reads it, as formatting tokens. Compiled styles read every `<text variable>` value through it, so a title's markup is HTML in `html` and out of `text`:

```javascript
import { readMarkup, applyTextCase, stripNocaseSpans, toHtml, stripFormatting } from '@citestyle/core'

const title = readMarkup('The <i>Homo sapiens</i> genome and CO<sub>2</sub>')
toHtml(stripNocaseSpans(title))          // 'The <i>Homo sapiens</i> genome and CO<sub>2</sub>'
stripFormatting(stripNocaseSpans(title)) // 'The Homo sapiens genome and CO2'
toHtml(applyTextCase(readMarkup('10<sup>th</sup> anniversary'), 'title')) // '10<sup>th</sup> Anniversary'
```

It reads each pair of `<i>`, `<b>`, `<sc>`, `<sup>`, `<sub>`, `<span style="font-variant:small-caps;">` and `<span class="nodecor">` tags; a `<span class="nocase">` stays for the case transforms. What small caps, a superscript, a subscript or no decoration holds is not cased either. A tag without its pair, or one it does not read, stays text, and HTML escapes it. `nodecor` becomes `<span class="csl-nodecor">`, and an italic value in an italic title is an `<i>` inside an `<i>`; CSS sets them as Chicago and APA ask:

```css
.csl-entry i i, .csl-citation i i { font-style: normal; }
.csl-nodecor { font-style: normal; font-weight: normal; font-variant: normal; }
```

#### `readQuotes(str)`

Read a value's quotations, as citeproc-js reads them, into the quotation tokens (U+E00E … U+E00F) a compiled style sets in its locale's quotes: the outer ones, or the inner ones in a quotation, by depth, with those `quotes="true"` adds. Compiled styles read every `<text variable>` value through it, after `readMarkup`, but a link or an identifier (URL, DOI, PMID, PMCID, ISBN, ISSN):

```javascript
import { readQuotes, stripFormatting } from '@citestyle/core'

stripFormatting(readQuotes(`A "quoted" phrase and don't`)) // 'A “quoted” phrase and don’t'
// In a title the style quotes, in en-US: “A ‘quoted’ phrase and don’t”; in de-DE: „A ‚quoted‘ phrase and don’t“
```

It reads each pair of straight quotes (`"…"`, `'…'`) that opens at the start or after a space or a bracket, and each pair of curly double quotes (`“…”`). A straight apostrophe, between two letters or one that closes nothing, is a curly one (`don’t`, `the students’ books`, `the ’90s`). A straight double quote without its pair (`a 5" screen`) and curly single quotes stay as written. Where no style sets them, `toHtml` and `stripFormatting` print the tokens as `“` and `”`.

A space before a colon, a semicolon, a question or an exclamation mark or a closing guillemet, and after an opening guillemet, becomes a narrow no-break space (U+202F), as French sets them and citeproc-js prints a value, a name and a term, in every locale: `Le Monde : un journal` is `Le Monde\u202F: un journal`, and the mark does not start a line. `localize` sets the same in a locale's terms; an affix or a delimiter is printed as written.

#### `joinCites(rendered, cites, delimiter)`

A citation's cites, each in its own affixes, apart by the delimiter before each, as a compiled style joins them. A cite's `prefix` and `suffix` (CSL-JSON's citation-item affixes) go around what it renders, read through `readMarkup` and `readQuotes`; as citeproc-js spaces them, a prefix that ends in a word, a number or punctuation is followed by a space, and a suffix that starts with a word or a bracket follows one. The delimiter before a cite is its `_delim` (the registry's plan for a citation that groups its cites), else `delimiter`: after a suffix that ends in a period, a comma or a semicolon only its space, and before a prefix that starts with one, none. A cite that renders nothing is left out.

```javascript
import { joinCites, stripFormatting } from '@citestyle/core'

joinCites(['Smith 2000', 'Doe 2001'], [{ prefix: '<i>See</i>' }, { suffix: 'for details' }], '; ')
// → '\uE000See\uE001 Smith 2000; Doe 2001 for details' (HTML: <i>See</i> Smith 2000; Doe 2001 for details)
joinCites(['Book A', 'Book B'], [{}, { prefix: ', cited in ' }], '; ') // → 'Book A, cited in Book B'
```

#### `escapeHtml(str)`

Escape `&`, `<`, `>`, `"`, `'` for safe HTML interpolation. Used internally by compiled styles for all variable output.

### Validation

#### `validateItem(item)`

Validate a CSL-JSON item and return warnings for common mistakes.

```javascript
import { validateItem } from '@citestyle/core'

validateItem({ id: '1', type: 'article-journal', title: 'My Paper', doi: '10.1234/x' })
// { valid: true, warnings: ['Use uppercase "DOI" instead of "doi"'] }

validateItem({ title: 'Missing required fields' })
// { valid: false, warnings: ['Missing required field: id', 'Missing required field: type'] }
```

Checks for: missing `id`/`type`, invalid type values, malformed name fields (should be arrays of objects with `family` or `literal`), malformed date fields, and common field-name mistakes (`doi` → `DOI`, `url` → `URL`, `isbn` → `ISBN`).
