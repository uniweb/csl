# @citestyle/registry

Citation registry for managing cross-reference state across a document. When you have multiple citations and need them to interact — numbered references, year-suffix disambiguation (Smith 2024a, 2024b), cite collapsing ([1-3, 5]), sorted bibliographies — the registry handles it.

For one-off formatting where citations don't interact, this package also exports a simpler `format()` API that needs no setup.

## Installation

```bash
npm install @citestyle/registry
```

## Quick start

```javascript
import { createRegistry } from '@citestyle/registry'
import * as apa from '@citestyle/styles/apa'

const registry = createRegistry(apa)

registry.addItems([
  {
    id: 'smith2024',
    type: 'article-journal',
    title: 'Machine learning in practice',
    author: [{ family: 'Smith', given: 'Jane' }],
    issued: { 'date-parts': [[2024]] },
    'container-title': 'Nature',
    volume: '620',
    page: '100-108',
    DOI: '10.1038/example',
  },
  {
    id: 'doe2023',
    type: 'book',
    title: 'Statistical Methods',
    author: [{ family: 'Doe', given: 'John' }],
    issued: { 'date-parts': [[2023]] },
    publisher: 'Academic Press',
  },
])

// Inline citation
registry.cite([{ id: 'smith2024' }])
// → { text: '(Smith, 2024)', html: '<span class="csl-citation">...</span>' }

// Citation with page locator
registry.cite([{ id: 'smith2024', locator: '105', label: 'page' }])
// → { text: '(Smith, 2024, p. 105)', html: '...' }

// Multi-cite (sorted per style rules)
registry.cite([{ id: 'smith2024' }, { id: 'doe2023' }])
// → { text: '(Doe, 2023; Smith, 2024)', html: '...' }

// Full bibliography — sorted, numbered, disambiguated
const entries = registry.getBibliography()
entries[0].text   // Plain text
entries[0].html   // Semantic HTML with CSS classes and linked DOIs
entries[0].parts  // Decomposed fields for custom layouts
entries[0].links  // Extracted DOI, URL links
```

## Simple API (no registry)

When you just need to format one or a few items and don't need cross-reference features:

```javascript
import { format, formatAll, formatCitation } from '@citestyle/registry'
import * as apa from '@citestyle/styles/apa'

// Single bibliography entry
const entry = format(apa, item)
// → { html, text, parts, links }

// Multiple entries (sorted per style rules, auto-numbered)
const entries = formatAll(apa, [item1, item2, item3])

// Single inline citation
const cite = formatCitation(apa, [{ item, locator: '42', label: 'page' }])
// → { html, text }
```

Use `createRegistry()` instead when you need any of the cross-reference features below.

## When to use the registry vs. `format()`

| Feature | `format()` | `createRegistry()` |
|---|---|---|
| Format a bibliography entry | Yes | Yes |
| Format a citation | Yes | Yes |
| Sort bibliography | Yes | Yes |
| Citation numbering (IEEE, Vancouver) | No | Yes |
| Year-suffix disambiguation (2024a, 2024b) | No | Yes |
| Name disambiguation (expand initials/names) | No | Yes |
| A style's `disambiguate="true"` (MLA's "Smith, Book One") | No | Yes |
| Cite collapsing ([1-3] or "Smith 2020, 2021") | No | Yes |
| Subsequent-author-substitute (em-dash) | No | Yes |

**Rule of thumb**: use `format()` for publication lists, portfolio pages, and anywhere each entry stands alone. Use `createRegistry()` for documents — papers, articles, blog posts — where citations reference and interact with each other.

## API

### `createRegistry(style, options?)`

Create a new registry bound to a compiled style.

- `style` — A compiled style module (from `@citestyle/styles/*` or your own compiled `.js`)
- `options.subsequentAuthorSubstitute` (string) — Override the style's substitute string (e.g., `"---"`)
- `options.locale` — A locale pack from [`@citestyle/locales`](../locales): every citation, bibliography entry and sort key is formatted in its language, and disambiguation compares citations as that language renders them. Without one, the style's default locale.

```javascript
import fr from '@citestyle/locales/fr-FR'

const registry = createRegistry(apa, { locale: fr })
registry.getBibliography()              // in French
registry.cite([{ id: 'smith2024' }])    // in French
registry.cite([{ id: 'smith2024' }], { locale: null })  // in the style's default locale
```

### `registry.addItems(items)`

Add CSL-JSON items. Items are stored by `id` and numbered: an item's `citation-number` is its place in the bibliography, as CSL defines it and citeproc-js numbers it. A style whose bibliography is sorted by author numbers the items in that order; one with no sort, or sorted by citation number, numbers them in the order they were added (a descending sort lists the last first, each with its number). Adding an item with a duplicate ID updates the existing entry.

### `registry.getItem(id)`

Look up a single item by ID. Returns `undefined` if not found.

### `registry.cite(cites, ctx?)`

Format a citation cluster, in `ctx.locale` if given, else the registry's locale. Each cite can include:

| Property | Type | Description |
|---|---|---|
| `id` | string | Item ID (looked up from registry) |
| `item` | CslItem | Pre-resolved item (bypasses lookup) |
| `locator` | string | Locator value (page number, chapter, etc.) |
| `label` | string | Locator label: `'page'`, `'chapter'`, `'section'`, etc. |
| `prefix` | string | Text before the cite, inside the citation's brackets: `See` gives `(See Smith, 2020)`. Its markup and quotes are read as a value's (`<i>See</i>`); a space follows one that ends in a word or punctuation |
| `suffix` | string | Text after the cite: `for details` gives `(Smith, 2020 for details)`, with a space before one that starts with a word or a bracket |

A prefix that starts with a comma, a period or a semicolon takes the place of the delimiter before its cite, in the order the citation prints them (`Book A, cited in Book B` for the prefix `, cited in ` on the second), and after a suffix that ends in one the delimiter is only its space. In a numeric citation, a cite with a suffix of its own is in no range, and one with a prefix of its own may start one (`[1], see [2]–[5]`), as citeproc-js collapses them.

The cites print in the order the style's citation `<sort>` gives, when it has one (APA's, by author and date: `(Adams, 2019; Smith, 2020, 2021)`), and in the order given where its keys do not tell them apart.

Returns `{ text: string, html: string }`.

### `registry.getBibliography(ctx?)`

Get the full formatted bibliography, in `ctx.locale` if given, else the registry's locale. Items are sorted per the style's sort rules. An item the style renders nothing for has no entry, as in citeproc-js: Chicago's interview with no archive or link, which it cites in the text only. Returns an array of `FormattedEntry` objects:

```javascript
{
  text: string,     // Plain text
  html: string,     // Semantic HTML with CSS classes and auto-linked DOIs
  parts: object,    // Decomposed fields (authors, year, title, ...)
  links: object,    // Extracted links (doi, url)
}
```

### `registry.size`

Read-only property: number of items in the registry.

### `format(style, item, ctx?)`

Format a single bibliography entry without a registry. Returns `{ text, html, parts, links }`. Pass `{ locale }`, a pack from `@citestyle/locales`, to format in another language; the same goes for `formatAll` and `formatCitation`.

### `formatAll(style, items, ctx?)`

Format multiple bibliography entries. Applies the style's sort order (its sort keys in `ctx.locale`) and assigns citation numbers. Returns an array of `{ text, html, parts, links }`, without an entry for an item the style renders nothing for.

### `formatCitation(style, cites, ctx?)`

Format a single citation cluster without a registry. Each cite must include an `item` property (not an `id`, since there's no registry to look it up from). Returns `{ text, html }`.

## Upgrading from 1.2

Registry 1.3 plans author-date grouping and collapsing, and subsequent-author-substitute, and the style renders them: a style compiled by `@citestyle/compiler` 1.2 or later (the styles of `@citestyle/styles` 1.2 are). A style compiled earlier formats as before, but groups no cites and prints no substitute: recompile it.

## What the registry handles automatically

- **Citation numbering** — Numeric styles get `[1]`, `[2]`, etc.: in the order the items were added (IEEE, Vancouver), or in the bibliography's order where it is sorted by author (ACM SIG Proceedings)
- **Bibliography sorting** — Uses the style's compiled sort comparator (alphabetical for APA, insertion-order for IEEE, etc.)
- **Citation sorting** — Orders a citation's cites by the style's citation `<sort>`, before collapsing them
- **Year-suffix disambiguation** — When two cites render alike, once their names are disambiguated, the registry assigns suffixes: Smith (2024a), Smith (2024b), in the bibliography's order (CSL); after "z" come "aa", "ab"
- **Name disambiguation** — As CSL 1.0.2 has it: given names first, then names. With `all-names` or `primary-name` (and their `-with-initials`), a name that renders like another person's, wherever each is cited, takes initials or its full given name, as far as it takes to tell it from theirs: APA cites John and Alice Smith as `(J. Smith, 2020)` and `(A. Smith, 2019)`. Cites still alike are told apart a step at a time, each step kept where it tells some apart: with `by-cite`, a shown name's initials, then its full given name; then the names et al. leaves out, one at a time, an added one expanded where that helps. A name that is one person's in each cite stays as it is: `(Lee, Kim, et al., 2021)` and `(Lee, Cho, et al., 2021)`. citeproc-js adds names first, and cites Bob Brown's paper beside Amy Brown's as `(B. Brown, Green, & White, 2017)`, where the registry cites `(B. Brown et al., 2017)`
- **The disambiguate condition** — A style's `<if disambiguate="true">` is true for the cites still alike once names, given names and year suffixes are added, as citeproc-js tries it (CSL 1.0.2 lists it before year suffixes, where its `cs:if` has it last), and for their bibliography entries, as citeproc-js renders it: MLA cites two works of Jane Smith's as `(Smith, Book One 23)` and `(Smith, Book Two 45)`. A test at a time, as citeproc-js tries them: where a first test adds the title and a second the edition, John Smith's "Book One" and "Book Two" take the first alone, and his two "Complete Works" both. A cite's accessed date tells it from none
- **Cite collapsing** — Numeric ranges, three numbers or more in a row: `[1, 2, 3, 5]` → `[1–3, 5]`, each number in its own affixes where the style puts them there (`[1]–[3], [5]`), and a cite that renders more than its number, such as its locator, in none (`[1], [2, p. 7], [3]–[5]`). Author-date: cites whose names render alike are grouped, moved next to the first of them when the citation sorts its cites; with `collapse="year"`, `(Smith 2020, p. 5; Smith 2021)` → `(Smith 2020, p. 5, 2021)`, with `"year-suffix"`, `(Smith 2020a, b)`, with `"year-suffix-ranged"`, `(Smith 2020a–c)`; a `cite-group-delimiter` alone groups them. A cite keeps all it renders but its names, and the style renders the cluster, its HTML as any citation's. The delimiters are citeproc-js's
- **Subsequent-author-substitute** — Replaces the names an entry shares with the entry before with the style's substitute ("———"), as its `subsequent-author-substitute-rule` says: the whole list (`complete-all`, the default), each name of it (`complete-each`), each name that matches from the first (`partial-each`), or the first (`partial-first`). The style renders it, in the first names an entry renders or a title in their place, the names' label and affixes kept ("———, editor."): the registry renders the entries in order and passes each the names the entry before rendered
