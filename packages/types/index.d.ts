/**
 * @citestyle/types
 *
 * TypeScript type definitions for the CSL compiler ecosystem.
 */

// ---------------------------------------------------------------------------
// CSL-JSON types (input to compiled styles)
// ---------------------------------------------------------------------------

/** All CSL 1.0.2 item types */
export type CslItemType =
  | 'article'
  | 'article-journal'
  | 'article-magazine'
  | 'article-newspaper'
  | 'bill'
  | 'book'
  | 'broadcast'
  | 'chapter'
  | 'dataset'
  | 'entry'
  | 'entry-dictionary'
  | 'entry-encyclopedia'
  | 'figure'
  | 'graphic'
  | 'interview'
  | 'legal_case'
  | 'legislation'
  | 'manuscript'
  | 'map'
  | 'motion_picture'
  | 'musical_score'
  | 'pamphlet'
  | 'paper-conference'
  | 'patent'
  | 'personal_communication'
  | 'post'
  | 'post-weblog'
  | 'regulation'
  | 'report'
  | 'review'
  | 'review-book'
  | 'software'
  | 'song'
  | 'speech'
  | 'standard'
  | 'thesis'
  | 'treaty'
  | 'webpage'

/** CSL name object */
export interface CslName {
  family?: string
  given?: string
  suffix?: string
  'non-dropping-particle'?: string
  'dropping-particle'?: string
  /** A comma before the suffix when the name is not inverted: "Martin Luther King, Jr." */
  'comma-suffix'?: boolean
  /** false: the family and the given name are as written, no suffix or particle read out of them
   *  ("van Gogh" is the family name) */
  'parse-names'?: boolean | string
  /** The particles are in their own fields: none is read out of the family or the given name */
  'static-particles'?: boolean
  /** Corporate/institutional author (used as-is, not parsed into family/given) */
  literal?: string
}

/** CSL date object */
export interface CslDate {
  /** Array of [year, month?, day?] arrays. Two elements for date ranges. */
  'date-parts'?: number[][]
  /** Literal date string (used as-is, not parsed) */
  literal?: string
  /** A date as written, read when there are no date-parts ("2020-05-12", "May 2020", "1999–2001") */
  raw?: string
  /** Season: 1 to 4 (spring, summer, autumn, winter), or a name as written; renders when there is no month */
  season?: number | string
  /** Approximate date flag */
  circa?: boolean
}

/** CSL-JSON item — the standard input format for citation formatting */
export interface CslItem {
  id: string | number
  type: CslItemType

  // Names
  author?: CslName[]
  editor?: CslName[]
  translator?: CslName[]
  'container-author'?: CslName[]
  'collection-editor'?: CslName[]
  composer?: CslName[]
  director?: CslName[]
  interviewer?: CslName[]
  'reviewed-author'?: CslName[]
  recipient?: CslName[]
  illustrator?: CslName[]
  'original-author'?: CslName[]

  // Titles
  title?: string
  'title-short'?: string
  'container-title'?: string
  'container-title-short'?: string
  'collection-title'?: string
  'original-title'?: string

  // Dates
  issued?: CslDate
  accessed?: CslDate
  'original-date'?: CslDate
  submitted?: CslDate
  'event-date'?: CslDate

  // Numbers
  volume?: string | number
  issue?: string | number
  page?: string
  'page-first'?: string
  edition?: string | number
  'chapter-number'?: string | number
  'number-of-pages'?: string | number
  'number-of-volumes'?: string | number
  number?: string | number

  // Identifiers
  DOI?: string
  URL?: string
  ISBN?: string
  ISSN?: string
  PMID?: string
  PMCID?: string

  // Other standard fields
  publisher?: string
  'publisher-place'?: string
  abstract?: string
  language?: string
  genre?: string
  source?: string
  note?: string
  annote?: string
  keyword?: string
  'event-place'?: string
  'event-title'?: string
  'call-number'?: string
  archive?: string
  'archive-place'?: string
  'archive_location'?: string
  dimensions?: string
  medium?: string
  scale?: string
  section?: string
  status?: string
  version?: string
  'year-suffix'?: string

  // Registry-assigned fields
  'citation-number'?: string | number
  'citation-label'?: string
  'first-reference-note-number'?: string | number

  // Extended metadata (web artifacts — ignored by compiled CSL styles,
  // consumed by web display styles)
  extended?: WebScholarMetadata

  // Allow additional properties for forward compatibility
  [key: string]: unknown
}

// ---------------------------------------------------------------------------
// Extended metadata for web display
// ---------------------------------------------------------------------------

/** Extended metadata for modern web scholarship artifacts */
export interface WebScholarMetadata {
  pdf_url?: string
  code_url?: string
  data_url?: string
  slides_url?: string
  video_url?: string
  preprint_url?: string
  demo_url?: string
  poster_url?: string
  open_access?: boolean | 'gold' | 'green' | 'bronze'
  awards?: string[]
  affiliations?: Record<string, string>
  citation_count?: number
  altmetric_score?: number
}

// ---------------------------------------------------------------------------
// Compiled style output
// ---------------------------------------------------------------------------

/** Formatted bibliography entry — the structured output from a compiled style */
export interface FormattedEntry {
  /** Semantic HTML with CSS classes and clickable links */
  html: string
  /** Decomposed fields for custom rendering (cards, profiles) */
  parts: Record<string, unknown>
  /** Extracted links (DOI, URL, PDF, etc.) */
  links: Record<string, string | null>
  /** Plain text fallback for copy-paste and accessibility */
  text: string
}

/** Formatted inline citation */
export interface FormattedCitation {
  html: string
  text: string
}

/** Runtime format context passed to compiled style functions */
export interface FormatContext {
  /** A locale pack (from `@citestyle/locales`) to format in; the style's default locale when absent.
   *  It sets the terms, the dates and the quotes, not an item's language: whether a title is
   *  title-cased is the item's `language`'s, else the style's default locale's. */
  locale?: LocalePack | null
  /** Section-level name options override (set by registry for citation vs bibliography) */
  _secOpts?: Record<string, unknown>
  /** Per-cite disambiguation context (set by registry) */
  _disambig?: DisambiguationContext
  /** Internal: the citation keeps its cites in the order given, not its sort's (set by registry,
   *  which has sorted and grouped them) */
  _ordered?: boolean
  /** Internal: a bibliography entry's subsequent-author-substitute (set by registry) */
  _sas?: SubsequentAuthorContext
  /** Allow additional context properties */
  [key: string]: unknown
}

/** Per-cite disambiguation context (internal, set by registry) */
export interface DisambiguationContext {
  /** Each shown name's given name expanded, by index: 1 the long form, as the style has it
   *  (initials for a short name with initialize-with), 2 the full given name */
  givens?: number[]
  /** A "-with-initials" givenname-disambiguation-rule: a short name takes the long form alone, in
   *  initials where the style has no initialize-with */
  initialsOnly?: boolean
  /** Override et-al-use-first count: the names added */
  etAlUseFirst?: number
  /** Render the style's disambiguate="true" as true: the cite renders like another once names,
   *  given names and year suffixes are added. A number n makes the first n tests the cite runs
   *  true, as the registry raises it a test at a time; true makes them all true */
  disambiguate?: boolean | number
  /** The registry's probe: the names each call shows, each as it renders unexpanded, at level 1
   *  (in initials with initialsOnly) and in full, how many it shows before et al. and how many it
   *  has */
  record?: Array<{ total: number; shown: number; names: string[][] }>
}

// ---------------------------------------------------------------------------
// Compiled style module interface
// ---------------------------------------------------------------------------

/** Style metadata exported by compiled styles */
export interface StyleMeta {
  id: string
  title: string
  class: 'in-text' | 'note'
  version?: string
  compiledWith?: string

  // Registry-consumed settings (conditionally present based on the CSL style)
  /** Subsequent author substitute string (e.g. "———") */
  subsequentAuthorSubstitute?: string
  /** Which names it replaces: all of them when all match the entry before's ('complete-all', the
   *  default when absent), each of them then ('complete-each'), each that matches from the first
   *  ('partial-each'), or the first ('partial-first') */
  subsequentAuthorSubstituteRule?: 'complete-all' | 'complete-each' | 'partial-each' | 'partial-first'
  /** Whether the style uses year-suffix disambiguation (a, b, c) */
  disambiguateAddYearSuffix?: boolean
  /** Whether the style uses add-names disambiguation */
  disambiguateAddNames?: boolean
  /** Whether the style uses givenname disambiguation */
  disambiguateAddGivenname?: boolean
  /** Whether the style tests disambiguate="true", which the registry renders true for cites alike
   *  once names, given names and year suffixes are added, and for their entries */
  disambiguateCondition?: boolean
  /** Givenname disambiguation rule */
  givennameDisambiguationRule?: 'by-cite' | 'all-names' | 'all-names-with-initials' | 'primary-name' | 'primary-name-with-initials'
  /** Cite collapsing mode */
  collapse?: 'citation-number' | 'year' | 'year-suffix' | 'year-suffix-ranged'
  /** The citation layout's delimiter between cites, where it has one: none where it has none (CSL) */
  citationLayoutDelimiter?: string
  /** The citation layout's prefix */
  citationLayoutPrefix?: string
  /** The citation layout's suffix */
  citationLayoutSuffix?: string
  /** Cite group delimiter for collapsed author-date citations */
  citeGroupDelimiter?: string
  /** Year-suffix delimiter for collapsed year-suffix citations */
  yearSuffixDelimiter?: string
  /** Delimiter after collapsed group */
  afterCollapseDelimiter?: string
}

/** A compiled CSL style module */
export interface CompiledStyle {
  meta: StyleMeta
  /** Format a single bibliography entry */
  bibliography?: (item: CslItem, ctx?: FormatContext) => FormattedEntry
  /** Format an inline citation cluster */
  citation?: (cites: CiteRef[], ctx?: FormatContext) => FormattedCitation
  /** Sort comparator for bibliography ordering. Its sort keys render in `ctx.locale`, when given. */
  bibliographySort?: (a: CslItem, b: CslItem, ctx?: FormatContext) => number
  /**
   * Sort comparator of the citation's `<sort>`, when the style has one: `citation()` orders its cites
   * by it, and so does the registry before it collapses them.
   */
  citationSort?: (a: CslItem, b: CslItem, ctx?: FormatContext) => number
}

// ---------------------------------------------------------------------------
// Locales
// ---------------------------------------------------------------------------

/** A term's text: one string, or singular and plural forms */
export type LocaleTerm = string | { single?: string; multiple?: string }

/** A localized date format ("text" or "numeric") */
export interface LocaleDateFormat {
  parts: Array<{
    name: 'day' | 'month' | 'year'
    form?: string
    prefix?: string
    suffix?: string
    rangeDelimiter?: string
    stripPeriods?: boolean
  }>
  delimiter?: string
}

/**
 * A locale pack: one CSL locale's terms, date formats and options, as plain data (a JSON round
 * trip leaves it unchanged). The default export of `@citestyle/locales/<lang>`, and the content of
 * `locales/v1/<lang>.json` in that package's build.
 */
export interface LocalePack {
  /** The pack format (1). A style formats in its default locale, with a warning, for any other. */
  version: number
  /** The CSL locale, e.g. "fr-FR" */
  lang: string
  /** Terms by "name" (long form) or "name:form" ("editor:short", "editor:verb") */
  terms?: Record<string, LocaleTerm>
  /** Gender-form variants of a term (ordinals): { 'ordinal-01': { feminine: 'ʳᵉ', masculine: 'ᵉʳ' } } */
  variants?: Record<string, { feminine?: LocaleTerm; masculine?: LocaleTerm }>
  /** An ordinal term's `match`: "last-digit", "last-two-digits" or "whole-number" */
  match?: Record<string, string>
  /** Nouns' genders, by term name: { edition: 'feminine', 'month-01': 'masculine' } */
  genders?: Record<string, 'feminine' | 'masculine'>
  /** Localized date formats */
  dates?: { text?: LocaleDateFormat; numeric?: LocaleDateFormat }
  /** Localized options */
  options?: { punctuationInQuote?: boolean; limitDayOrdinalsToDay1?: boolean }
}

/** A locale as a compiled style reads it at format time (built by `localize`; internal shape) */
export interface ResolvedLocale {
  lang?: string
  t: Record<string, LocaleTerm | null>
  [key: string]: unknown
}

/** A citation reference within a cite() call.
 *  Provide either `id` (resolved from registry) or `item` (pre-resolved) — at least one is required. */
export interface CiteRef {
  /** Item ID (resolved from registry) */
  id?: string
  /** Pre-resolved item (bypasses registry lookup) */
  item?: CslItem
  /** Locator value (e.g. page number) */
  locator?: string
  /** Locator label (e.g. 'page', 'chapter', 'paragraph') */
  label?: string
  /** Citation prefix text */
  prefix?: string
  /** Citation suffix text */
  suffix?: string
  /** Suppress the author in the rendered citation — for prose where the
   *  author is already named in the surrounding text ("Smith (2024)…").
   *  Equivalent to setting `ctx.mode = 'suppress-author'` for the cluster.
   *  Implemented as a post-render strip of the `csl-author` span. */
  suppressAuthor?: boolean
  /** Internal: disambiguation context (set by registry) */
  _disambig?: DisambiguationContext
  /** Internal, in a citation that groups its cites (set by registry): the cite renders without its
   *  names (`off`) or with its year suffix alone (`only`); its first names record what they render
   *  (`names`) */
  _nn?: { off?: boolean; only?: boolean; names?: string }
  /** Internal: the delimiter before the cite (set by registry) */
  _delim?: string
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** Registry options */
export interface RegistryOptions {
  /** Override the style's subsequent-author-substitute string */
  subsequentAuthorSubstitute?: string
  /** A locale pack every citation and entry is formatted in, unless a call's own ctx.locale names another */
  locale?: LocalePack | null
}

/** Citation registry — manages cross-citation state */
export interface Registry {
  /** Add items to the registry */
  addItems(items: CslItem[]): void
  /** Look up an item by ID */
  getItem(id: string): CslItem | undefined
  /** Format a citation cluster */
  cite(cites: CiteRef[], ctx?: FormatContext): FormattedCitation
  /** Get the formatted bibliography in sort order; an item the style renders nothing for has no entry */
  getBibliography(ctx?: FormatContext): FormattedEntry[]
  /** Number of items in the registry */
  readonly size: number
}

/** Create a citation registry for a compiled style */
export declare function createRegistry(style: CompiledStyle, options?: RegistryOptions): Registry

/** Format a single bibliography entry (no registry needed) */
export declare function format(style: CompiledStyle, item: CslItem, ctx?: FormatContext): FormattedEntry

/** Format multiple bibliography entries with basic sorting (no registry needed); an item the style renders nothing for has no entry */
export declare function formatAll(style: CompiledStyle, items: CslItem[], ctx?: FormatContext): FormattedEntry[]

/** Format a single inline citation (no registry needed) */
export declare function formatCitation(style: CompiledStyle, cites: CiteRef[], ctx?: FormatContext): FormattedCitation

// ---------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------

/** Compiler options */
export interface CompileOptions {
  /** The style's default locale, inlined as what it formats with when no locale pack is passed
   *  (default: the style's default-locale, else 'en-US') */
  locale?: string
  /** Output format (default: 'esm') */
  format?: 'esm' | 'cjs'
}

/** Compiler result */
export interface CompileResult {
  /** Generated JavaScript module source code */
  code: string
  /** Style metadata extracted during compilation */
  meta: {
    id: string
    title: string
    class: 'in-text' | 'note'
    version?: string
    defaultLocale?: string
  }
}

/** Compile a CSL XML string into a JavaScript module */
export declare function compile(cslXml: string, options?: CompileOptions): CompileResult

/** Parse a CSL XML string into an AST (for validation/inspection) */
export declare function parse(cslXml: string): unknown

/** The style's default locale: its data from the CSL locale files, which generate() inlines as a pack */
export declare function resolveLocale(locale?: string): unknown

/** Generate JavaScript module source from a CSL AST */
export declare function generate(ast: unknown, locale: unknown, options?: CompileOptions): string

/** Read a CSL locale file into a locale layer (the shape of a LocalePack, without `version`) and its info */
export declare function readLocaleFile(xml: string): {
  layer: Omit<LocalePack, 'version' | 'lang'> & { lang?: string }
  info: {
    translators: Array<Record<string, string>>
    rights: { text: string; license: string | null } | null
    updated: string | null
  }
}

/** Read a `<locale>` DOM element (a locale file's root, or a style's own) into a locale layer */
export declare function readLocaleLayer(el: unknown): Omit<LocalePack, 'version' | 'lang'> & { lang?: string }

/** A locale's data from the CSL locale files the compiler carries, with CSL's dialect fallback */
export declare function localeData(lang: string): {
  layer: Omit<LocalePack, 'version'>
  sources: Array<{ file: string; info: ReturnType<typeof readLocaleFile>['info'] }>
}

/** One CSL locale file the compiler carries, read; null when there is none */
export declare function readLocale(lang: string): ({ file: string } & ReturnType<typeof readLocaleFile>) | null

/** The CSL locales the compiler carries a file for, sorted */
export declare function availableLocales(): string[]

/** Each language's primary dialect, from the CSL project's table */
export declare function primaryDialects(): Record<string, string>

/** Where the compiler's locale files come from */
export declare function localeSource(): { repository: string; commit: string; date: string; license: string; licenseUrl: string }

// ---------------------------------------------------------------------------
// Core helpers
// ---------------------------------------------------------------------------

/** Format a list of names according to CSL name options */
export declare function formatNames(names: CslName[], config?: NameFormatConfig): string

/** Name formatting configuration (baked in by compiler, resolved at runtime) */
export interface NameFormatConfig {
  and?: 'text' | 'symbol'
  delimiter?: string
  delimiterPrecedesLast?: 'contextual' | 'always' | 'never' | 'after-inverted-name'
  delimiterPrecedesEtAl?: 'contextual' | 'always' | 'never' | 'after-inverted-name'
  etAlMin?: number
  etAlUseFirst?: number
  etAlUseLast?: boolean
  initialize?: boolean
  initializeWith?: string
  nameAsSortOrder?: 'first' | 'all'
  sortSeparator?: string
  /** Where an inverted name has its non-dropping particle: after the given name with 'display-and-sort' (the default, CSL's) */
  demoteNonDroppingParticle?: 'never' | 'sort-only' | 'display-and-sort'
  /** A sort key, not a display: each name's parts apart, by "|", in the order they sort in; no "and" nor et-al term */
  sortKey?: boolean
  andTerm?: string
  etAlTerm?: string
  form?: 'long' | 'short' | 'count'
  /** A name-part's formatting and affixes: "family" covers the non-dropping particle, "given" the dropping one */
  nameParts?: Array<{ name: string; textCase?: string; fontStyle?: string; fontWeight?: string; fontVariant?: string; textDecoration?: string; prefix?: string; suffix?: string }>
  /** The <name> element's formatting and affixes, on each name (and on a substitute in a name's place) */
  format?: { fontStyle?: string; fontWeight?: string; fontVariant?: string; textDecoration?: string; prefix?: string; suffix?: string }
  /** The <et-al> element's formatting, on the et-al term ("<i>et al.</i>"); an empty `etAlTerm` prints none */
  etAlFormat?: { fontStyle?: string; fontWeight?: string; fontVariant?: string; textDecoration?: string }
  _disambig?: DisambiguationContext
  /** The first names a bibliography entry renders take its subsequent-author-substitute */
  _sas?: SubsequentAuthorContext
}

/**
 * A bibliography entry's subsequent-author-substitute, as the registry renders the entries in
 * order: the substitute, its rule, and the names the entry before rendered. The first names the
 * entry renders record theirs in it (`done`, `names`, `etAl`).
 */
export interface SubsequentAuthorContext {
  sub: string
  rule?: 'complete-all' | 'complete-each' | 'partial-each' | 'partial-first'
  prev?: { names: string[]; etAl: boolean } | null
  done?: boolean
  names?: string[]
  etAl?: boolean
}

/**
 * Subsequent-author-substitute in the first names a bibliography entry renders, each name
 * rendered or what a `<substitute>` rendered in their place: records them in `sas` for the entry
 * after, and returns them with the substitute where the rule puts it (the substitute alone for a
 * whole list, a string for a string). With no `sas`, once names have taken it, or with nothing
 * rendered, returns what was rendered as it is.
 */
export declare function subsequentAuthor(sas: SubsequentAuthorContext | null | undefined, rendered: string[] | string, etAl?: boolean): string[] | string

/**
 * Format a date according to CSL date configuration. `yearSuffix.s`, a cite's year suffix when its
 * style renders none, follows the first year that renders, and is then emptied. With
 * `yearSuffix.only`, a cite collapsed to its year suffix, that date renders the suffix alone.
 */
export declare function formatDate(date: CslDate, config?: DateFormatConfig, yearSuffix?: { s?: string; only?: boolean }): string

/**
 * A CSL-JSON date as a style reads it: as it is, or, when it has no date-parts, as its `raw` string
 * gives them (numeric dates, English month and season names, ranges, eras, circa), as citeproc-js
 * reads one; a raw date with no year, or a day with no month, is a literal date as written.
 */
export declare function readDate<T extends CslDate | null | undefined>(date: T): T

/** Date formatting configuration */
export interface DateFormatConfig {
  dateParts?: Array<{
    name: string
    form?: string
    prefix?: string
    suffix?: string
    rangeDelimiter?: string
    stripPeriods?: boolean
    /** The part's text case and formatting, inside its affixes, as CSL's attributes give them */
    textCase?: string
    fontStyle?: string
    fontWeight?: string
    fontVariant?: string
    textDecoration?: string
    verticalAlign?: string
  }>
  monthTerms?: Record<string, string>
  seasonTerms?: Record<string, string>
  /** Between the rendered parts (a localized date format's own) */
  delimiter?: string
  /** A resolved locale: short month names and day ordinals are its terms */
  locale?: ResolvedLocale
  /** The parts are a localized date format's: a literal date takes none of the year's affixes */
  localized?: boolean
}

/** Apply text-case transform with nocase span protection. With `lang` (an item's language, else the
 *  language of the style's default locale) that does not start with "en", title case leaves the
 *  text as written (CSL 1.0.2). */
export declare function applyTextCase(str: string, textCase: string, lang?: string): string

/** Title-case a string (nocase-aware). A string in capitals throughout is left as written, as
 *  citeproc-js leaves it ("CMAJ", "PLOS ONE"). Its stop words are citeproc-js's, prepositions of any
 *  length among them ("Learning through Play"). */
export declare function titleCase(str: string): string

/** Sentence-case a string (nocase-aware, preserves acronyms) */
export declare function sentenceCase(str: string): string

/** Capitalize first letter */
export declare function capitalize(str: string): string

/** Strip `<span class="nocase">` tags without case transform */
export declare function stripNocaseSpans(str: string): string

/**
 * A CSL-JSON value's rich-text markup as formatting tokens: `<i>`, `<b>`, `<sc>`, `<sup>`,
 * `<sub>`, `<span style="font-variant:small-caps;">` and `<span class="nodecor">`, each pair of
 * tags. Nocase spans are kept, and what small caps, a superscript, a subscript or no decoration
 * holds is put in one, for the case transforms. Tags without a pair are left as written.
 */
export declare function readMarkup(value: string | number | null | undefined): string

/**
 * A value's quotations as the quote tokens U+E00E … U+E00F, as citeproc-js reads them: each pair of
 * straight quotes ("…", '…') or of curly double quotes (“…”). A compiled style sets them in its
 * locale's quotes, outer or inner by depth; toHtml and stripFormatting print English double
 * quotes. A straight apostrophe is a curly one ("don’t", "the ’90s").
 */
export declare function readQuotes(str: string): string

/**
 * A citation's cites, each in its own affixes, apart by the delimiter before each, as a compiled
 * style joins them: a cite's `prefix` and `suffix`, read as a value's markup and quotes are, with a
 * space after a prefix that ends in a word ("See Smith 2000") and before a suffix that starts with
 * one; the delimiter before a cite its `_delim`, else the given one, only its space after a suffix
 * that ends in a period, a comma or a semicolon, and none before a prefix that starts with one ("Book
 * A, cited in Book B"). A cite that renders nothing is left out.
 */
export declare function joinCites(rendered: string[], cites: Array<{ prefix?: string; suffix?: string; _delim?: string }>, delimiter: string): string

/**
 * An item's citation label, for one whose data has none (CSL's citation-label variable), as
 * citeproc-js makes it: letters of its first names' family names and the last two digits of its
 * year, "Smit20", "SmJo20" for two names, "SmJB20" for three, "SJBL20" for four or more; four
 * letters of its title where it has no names. A compiled style puts the year suffix after it.
 */
export declare function citationLabel(item: CslItem): string

/** Format a number as an ordinal (1st, 2nd, etc.) */
export declare function ordinal(n: number, config?: { locale?: string; gender?: string; form?: string }): string

/** Format a number as a long ordinal (first, second, etc.) */
export declare function longOrdinal(n: number, config?: Record<string, unknown>): string

/** Format a number as a Roman numeral */
export declare function roman(n: number): string

/**
 * Format a value's page ranges: each gets the locale's page-range delimiter (default "–"), and a
 * page-range-format writes a rising range's second number in full, then shortens it as CSL 1.0.2 says
 */
export declare function pageRange(pages: string, format?: 'expanded' | 'minimal' | 'minimal-two' | 'chicago' | 'chicago-15' | 'chicago-16' | (string & {}), delimiter?: string): string

/** Escape HTML special characters */
export declare function escapeHtml(str: string): string

/** Strip PUA formatting tokens from a string, returning plain text */
export declare function stripFormatting(str: string): string

/** Convert PUA formatting tokens to HTML tags, with auto-linking */
export declare function toHtml(str: string): string

/** Validation result from validateItem() */
export interface ValidationResult {
  valid: boolean
  warnings: string[]
}

/** Validate a CSL-JSON item for required fields and correct shapes */
export declare function validateItem(item: unknown): ValidationResult

/** The locale pack format compiled styles read (1) */
export declare const LOCALE_FORMAT: number

/**
 * Resolve a locale pack for a compiled style, with CSL 1.0.2's locale fallback: the style's en-US
 * data, then the pack, then the style's own `<locale>` elements (none, the language, the dialect).
 * Returns null, with a warning the first time, for a pack in a format version it doesn't read.
 */
export declare function localize(
  pack: LocalePack,
  base: Partial<LocalePack>,
  own?: Record<string, Partial<LocalePack>>
): ResolvedLocale | null

/** Merge two locale layers, the second winning, with CSL's rules for what a layer replaces */
export declare function mergeLayers<T extends Partial<LocalePack>>(lower: T, upper?: Partial<LocalePack>): T

/** A term's text in a resolved locale, singular or plural ("name" or "name:form") */
export declare function getTerm(locale: ResolvedLocale, key: string, plural?: boolean): string

/** A label's term for a variable's value, singular or plural as CSL's contextual plural says; '' for an empty value */
export declare function labelTerm(locale: ResolvedLocale, key: string, value: unknown): string

/** A number as an ordinal ("2nd", "2ᵉ") or long ordinal, with the gender of the noun it counts */
export declare function formatOrdinal(locale: ResolvedLocale, n: number, noun?: string, long?: boolean): string

/** A day of the month as an ordinal, with the month's gender and limit-day-ordinals-to-day-1 */
export declare function dayOrdinal(locale: ResolvedLocale, day: number, month?: number): string

/** The formatDate configuration for one of a style's <date> elements, in a resolved locale */
export declare function dateConfig(
  locale: ResolvedLocale,
  spec: { form?: string; dp?: string; delimiter?: string; parts?: DateFormatConfig['dateParts'] }
): DateFormatConfig

/** A sort key: its value for an item, rendered in a context, and its direction, 1 ascending or -1 descending */
export type SortKey = [(item: CslItem, ctx: Record<string, unknown>) => string, 1 | -1]

/**
 * Compare two items by sort keys, as a compiled style's bibliographySort does: the first key that
 * tells them apart decides, an empty key sorts last, and keys compare word by word in the
 * collation of `ctx._L.lang` (en-US without one), case, accents and punctuation aside
 */
export declare function compareByKeys(
  a: CslItem,
  b: CslItem,
  keys: SortKey[],
  ctx?: { _L?: { lang?: string } } & Record<string, unknown>
): number

/** A date's sort key, "120001200" for December 2000: the parts given (all three by default), zeros for the others; '' for no date or a literal one */
export declare function dateSortKey(date: CslDate | undefined, parts?: Array<'year' | 'month' | 'day'>): string

// ---------------------------------------------------------------------------
// BibTeX I/O
// ---------------------------------------------------------------------------

/** Parse a BibTeX string into CSL-JSON items */
export declare function parseBibtex(bibtex: string): CslItem[]

/** Convert LaTeX accent/command sequences to Unicode */
export declare function convertLatex(str: string): string

/** Serialize CSL-JSON items to a BibTeX string */
export declare function exportBibtex(items: CslItem[]): string

// ---------------------------------------------------------------------------
// RIS I/O
// ---------------------------------------------------------------------------

/** Parse a RIS string into CSL-JSON items */
export declare function parseRis(ris: string): CslItem[]

/** Serialize CSL-JSON items to a RIS string */
export declare function exportRis(items: CslItem[]): string
