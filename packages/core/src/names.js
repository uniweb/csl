/**
 * Name formatting engine.
 *
 * Handles: et-al truncation, delimiter-precedes-last, name-as-sort-order,
 * initialize-with, name particles (von, de la), name-part formatting,
 * substitute fallback chains.
 *
 * @param {import('@citestyle/types').CslName[]} names
 * @param {object} config - Style-specific config baked in by compiler
 * @param {string} [config.and] - 'text'|'symbol' → "and"|"&"
 * @param {string} [config.delimiter=', '] - Delimiter between names
 * @param {string} [config.delimiterPrecedesLast='contextual'] - 'contextual'|'always'|'never'|'after-inverted-name'
 * @param {string} [config.delimiterPrecedesEtAl='contextual'] - 'contextual'|'always'|'never'|'after-inverted-name'
 * @param {number} [config.etAlMin] - Min names to trigger et-al
 * @param {number} [config.etAlUseFirst] - Names to show before et-al
 * @param {boolean} [config.etAlUseLast] - Show "…, Last" pattern (no "and")
 * @param {boolean} [config.initialize=true] - Abbreviate given names
 * @param {string} [config.initializeWith] - String after initials (e.g. '. ')
 * @param {boolean} [config.initializeWithHyphen=true] - The style's initialize-with-hyphen: false
 *   initializes "Jean-Pierre" as "J. P.", not "J.-P."
 * @param {string} [config.nameAsSortOrder] - 'first'|'all' → "Family, Given" ordering
 * @param {string} [config.sortSeparator=', '] - Separator in inverted names
 * @param {string} [config.demoteNonDroppingParticle='display-and-sort'] - 'never'|'sort-only'|'display-and-sort':
 *   with 'display-and-sort', an inverted name has its non-dropping particle after the given name
 * @param {boolean} [config.sortKey] - A sort key, not a display: see nameSortKey
 * @param {string} [config.andTerm='and'] - Resolved locale "and" term
 * @param {string} [config.etAlTerm='et al.'] - Resolved locale "et-al" term
 * @param {Array} [config.nameParts] - Per-part formatting [{name:'family', textCase:'uppercase', ...}]
 * @returns {string} Formatted name string
 */
import { readMarkup, readQuotes } from './markup.js'
import { stripNocaseSpans } from './text.js'
export function formatNames(names, config = {}) {
  if (!names || !names.length) return ''
  names = names.map(readName)

  const {
    and,
    delimiter = ', ',
    delimiterPrecedesLast = 'contextual',
    delimiterPrecedesEtAl = 'contextual',
    etAlMin,
    etAlUseFirst,
    etAlUseLast = false,
    initialize = true,
    initializeWith,
    nameAsSortOrder,
    sortSeparator = ', ',
    demoteNonDroppingParticle = 'display-and-sort',
    andTerm = 'and',
    etAlTerm = 'et al.',
    form = 'long',
    nameParts = [],
  } = config

  // The registry's disambiguation, for a cite (config._disambig): the names it adds (etAlUseFirst),
  // and each name's given name expanded a level (givens[i]) as CSL expands one: 1 is the long form,
  // as the style has it (initials for a short name with initialize-with), 2 the full given name.
  // With initialsOnly (a "-with-initials" rule) a short name takes the long form alone, in initials
  // where the style has no initialize-with, as citeproc-js expands it ("J Smith"). With record, it
  // records the names a call shows, each as it renders unexpanded, at level 1 and in full (the
  // person), how many it shows before et al. and how many it has. Its level 1 with initialsOnly is
  // in initials, which tell names apart or not as citeproc-js tells them, whatever the long form
  // shows: APA without initials cites María and Marco García as "García".
  // ⛔ A short name went at once to its full given name, "John Doe" for "J. Doe", and a long one in
  // initials was not expanded: "J Doe" for John and Jack Doe
  const disambig = config._disambig
  const useFirst = disambig?.etAlUseFirst ?? etAlUseFirst
  // Truncated where names are left out: three names of an et-al-use-first of three have no "et al."
  // ⛔ "Baur, Schileyko, Baur, et al."
  // et-al-use-last's "A, B, … Z" where two names or more are left out (CSL). ⛔ Where one was,
  // "A, … B" for three names of an et-al-use-first of two: "A, B, et al."
  let truncated = false
  let ellipsis = false
  let displayNames = names
  if (etAlMin && useFirst && names.length >= etAlMin && names.length > useFirst) {
    truncated = true
    if (etAlUseLast && names.length > useFirst + 1) {
      ellipsis = true
      // Show first N, then last (ellipsis added during join)
      displayNames = [
        ...names.slice(0, useFirst),
        names[names.length - 1],
      ]
    } else {
      displayNames = names.slice(0, useFirst)
    }
  }

  // Handle form="count" — return number of names
  if (form === 'count') return String(displayNames.length)

  // A sort key has the names apart, no "and" and no et-al term (CSL), and no formatting
  if (config.sortKey) {
    return displayNames.map((name) => nameSortKey(name, {
      form,
      initials: (str) => initializeWith != null && str ? initializeGiven(str, initializeWith, !initialize, config.initializeWithHyphen) : str,
      demote: config.demoteNonDroppingParticle !== 'never',
    })).join('|').replace(TOKENS, '')
  }

  // A name's form at a level of expansion: [form, initialize, initializeWith]. In full, the given
  // name as it is written (citeproc-js)
  const initials = initializeWith != null && initialize !== false
  const full = ['long', false, undefined]
  const at = (level) =>
    !level ? [form, initialize, initializeWith]
      : disambig.initialsOnly ? (form === 'short' ? ['long', initialize, initializeWith ?? ''] : [form, initialize, initializeWith])
      : form === 'short' && initials && level < 2 ? ['long', initialize, initializeWith]
      : form === 'short' || initials ? full
      : [form, initialize, initializeWith]
  const render = (name, i, [nameForm, nameInit, nameInitWith]) => formatSingleName(name, {
    form: nameForm,
    initialize: nameInit,
    initializeWith: nameInitWith,
    initializeWithHyphen: config.initializeWithHyphen,
    nameAsSortOrder,
    sortSeparator,
    demoteNonDroppingParticle,
    index: i,
    nameParts,
  })
  disambig?.record?.push({
    total: names.length,
    shown: truncated ? useFirst : names.length,
    names: displayNames.map((name, i) => [
      at(0),
      disambig.initialsOnly && form === 'short' ? ['long', true, initializeWith ?? ''] : at(1),
      full,
    ].map((f) => render(name, i, f))),
  })

  // Format individual names, and note which are inverted by name-as-sort-order, for
  // after-inverted-name: a person's, in a script whose names put the given name first, in the long
  // form. Not an institution's (citeproc-js: "Acme Inc and Beta Corp")
  const inverted = []
  let formatted = displayNames.map((name, i) => {
    const form = at(disambig?.givens?.[i])
    inverted[i] = form[0] !== 'short' && !name.literal && GIVEN_FIRST.test(name.family || '') &&
      (nameAsSortOrder === 'all' || (nameAsSortOrder === 'first' && i === 0))
    return render(name, i, form)
  })

  // The first names a bibliography entry renders: its subsequent-author-substitute (subsequentAuthor)
  const shown = subsequentAuthor(config._sas, formatted, truncated)
  if (typeof shown === 'string') return shown
  // Each name, or the substitute in its place, takes the <name> element's formatting inside its
  // affixes, as in citeproc-js: "[<i>Doe</i>] and [<i>Roe</i>]". ⛔ They were dropped
  const format = config.format
  formatted = format ? shown.map((name) => affix(applyNamePartFormatting(name, format), format)) : shown

  // Join names with delimiters
  if (formatted.length === 0) return ''
  if (formatted.length === 1 && !truncated) {
    return formatted[0]
  }

  // Handle et-al-use-last: "A, B, … Z" pattern (no "and" connector)
  if (ellipsis) {
    const init = formatted.slice(0, -1) // first N names
    const last = formatted[formatted.length - 1]
    return (init.length > 0 ? init.join(delimiter) + delimiter : '') + '\u2026 ' + last
  }

  // Handle et-al case (no "and" connector, just "et al." after names)
  if (truncated) {
    const joined = formatted.join(delimiter)
    // An empty et-al term, a style's own locale's, leaves the names alone. ⛔ "John Doe et al."
    if (!etAlTerm) return joined
    // delimiter-precedes-et-al controls separator before "et al."
    const dpea = delimiterPrecedesEtAl || 'contextual'
    let useDelim
    if (dpea === 'always') useDelim = true
    else if (dpea === 'never') useDelim = false
    else if (dpea === 'after-inverted-name') useDelim = inverted[formatted.length - 1]
    else useDelim = formatted.length > 1 // contextual
    // The term takes the <et-al> element's formatting: IEEE's "<i>et al.</i>"
    return joined + (useDelim ? delimiter : UNSPACED.test(etAlTerm) ? '' : ' ') + applyNamePartFormatting(etAlTerm, config.etAlFormat)
  }

  // Normal multi-name join
  const andStr = and === 'symbol' ? '&' : and === 'text' ? andTerm : null

  if (!andStr) {
    return formatted.join(delimiter)
  }

  // The delimiter before the last name, with "and" (CSL): after-inverted-name puts it after an
  // inverted name only, as CSL says: "Doe, J., and T. Williams", "Doe, J., S. Smith and T.
  // Williams" with name-as-sort-order="first". ⛔ For three names or more, after any name; for two,
  // after an institution's
  const init = formatted.slice(0, -1)
  const last = formatted[formatted.length - 1]

  // A term in Chinese or Japanese has no spaces around it, and the delimiter before it only where
  // delimiter-precedes-last is "always", as citeproc-js joins them: "张三和李四", "张三、李四和王五".
  // ⛔ "张三 和 李四", "张三、李四、 和 王五"
  const unspaced = UNSPACED.test(andStr)
  const useDelimBeforeLast = delimiterPrecedesLast === 'always' || (!unspaced &&
    ((delimiterPrecedesLast === 'after-inverted-name' && inverted[formatted.length - 2]) ||
    (delimiterPrecedesLast === 'contextual' && formatted.length > 2)))

  const space = unspaced ? '' : ' '
  const sep = (useDelimBeforeLast ? delimiter : space) + andStr + space
  return init.join(delimiter) + sep + last
}

/**
 * A name as citeproc-js reads it. A family name in double quotes is taken as written, without them:
 * "Dick Van Dyke" for "\"Van Dyke\"". ⛔ The quotes printed. Else a given name's suffix after a
 * comma, where the name has none (Zotero has no field for one): "John, Jr." is John, suffix "Jr.",
 * and with ",!" a comma comes before it, "John Doe, Jr.". ⛔ "John, Jr. Doe", and with initials
 * "Doe, J. J." for "Doe, J., Jr." And its particles, where it has a given name and no
 * non-dropping particle of its own (readParticles). "parse-names": false reads none of them.
 */
function readName(name) {
  if (/^".+"$/.test(name.family)) return readNameText({ ...name, family: name.family.slice(1, -1) })
  name = readNameText(name)
  const parse = name['parse-names'] ?? true
  if (!parse || parse === 'false') return name
  const m = !name.suffix && /^(.*?)\s*,(!*)\s*(.*)$/.exec(name.given)
  if (m) name = { ...name, given: m[1], suffix: m[3], 'comma-suffix': name['comma-suffix'] || m[2] === '!' }
  return name.family && name.given && !name['non-dropping-particle'] && !name['static-particles'] ? readParticles(name) : name
}

// A word at the start of a family name, with what ends it: a space, a hyphen or an apostrophe
// ("van ", "al-", "d'"); and a word at the end of a given name, with the space before it ("Alexander
// von"). A particle is one whose first letter is in lowercase. citeproc-js's PARTICLE_FAMILY_REGEXP
// and PARTICLE_GIVEN_REGEXP.
const FAMILY_PARTICLE = /^([^ ]+(?:-|\u02bb|\u2019| |') *)(.+)$/s
const GIVEN_PARTICLE = /^(.+?)( *(?: \u02bb| \u2019| | ')[^ ]+)$/s
const lowercase = (word) => {
  const c = word.replace(/^[-'\u02bb\u2019\s]*/, '').charAt(0)
  return c.toUpperCase() !== c
}

/**
 * A name's particles, as citeproc-js parses them where the data has them in its family and given
 * names, as Zotero writes them: the words in lowercase at the start of the family name are its
 * non-dropping particle ("van der Vlist", "d'Alembert", "al-Farabi"), and those at the end of the
 * given name its dropping particle ("Alexander von"). So "van Gogh" sorts under G where the style
 * demotes the particle, and prints "Gogh, Vincent van" where it displays it demoted (CSL's
 * default). ⛔ "van Gogh, Vincent", sorted under V. A name that has a dropping particle keeps its
 * given name as written.
 */
function readParticles(name) {
  let family = name.family
  let ndp = ''
  for (let m; (m = FAMILY_PARTICLE.exec(family)) && lowercase(m[1]); family = m[2]) ndp += m[1]
  let given = name.given
  const dp = []
  if (!name['dropping-particle']) {
    for (let m; (m = GIVEN_PARTICLE.exec(given)) && lowercase(m[2]); given = m[1]) dp.unshift(m[2].replace(/^ +/, ''))
  }
  if (!ndp && !dp.length) return name
  const read = { ...name, family, given }
  // A space after an apostrophe is kept: "d' Alembert"
  if (ndp) read['non-dropping-particle'] = ndp.trim() + (/['\u2019] +$/.test(ndp) ? ' ' : '')
  if (dp.length) read['dropping-particle'] = dp.join(' ')
  return read
}

/** The formatting tokens of a value's markup (core's readMarkup) */
const FORMATTING = /[\uE000-\uE00D]/g
/** And those of its quotations (core's readQuotes) */
const TOKENS = /[\uE000-\uE010]/g

const NAME_PARTS = ['family', 'given', 'literal', 'suffix', 'dropping-particle', 'non-dropping-particle']

/**
 * A name's markup and quotes, in each of its parts, as citeproc-js reads them: an institution's
 * "Center <sup>for</sup> History" in superscript, "<b>Doe</b>" in bold; a nickname's quotes in the
 * locale's, John “Jack”, and a curly apostrophe, “O’Brien” (readQuotes, as a value's). A given name
 * that is initialized has its initials without the markup, and a nocase span is not kept: a name
 * is not cased as a title is. ⛔ Its tags printed: "Center <sup>for</sup> History" in the text,
 * "&lt;sup&gt;" in HTML; and "O'Brien" beside a publisher's "O’Reilly"
 */
function readNameText(name) {
  if (!NAME_PARTS.some((part) => typeof name[part] === 'string' && /[<'"\u201c]/.test(name[part]))) return name
  const read = { ...name }
  for (const part of NAME_PARTS) if (typeof read[part] === 'string') read[part] = readQuotes(stripNocaseSpans(readMarkup(read[part])))
  return read
}

// A term in a script that puts no spaces between words, Chinese or Japanese, has none around it
// in a list of names: "张三和李四", "Ziggy Zither等", "田中ほか". ⛔ "张三 和 李四", "Ziggy Zither 等".
// Nor has one that starts with neither a letter nor "&", which is joined as it is written, as
// citeproc-js joins it: szociologiai-szemle's en dash, "Lee–Kim–Park"; ABNT's "; ", "Smith; Jones".
// ⛔ "Doe – Roe", "Lee–Kim–– Park", "Smith ; Jones"
const UNSPACED = /^(?![\p{L}&])|^[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u

/**
 * Subsequent-author-substitute (CSL), in the first names a bibliography entry renders. The registry
 * renders the entries in order and gives each a record in ctx._sas: the substitute (`sub`), the
 * rule, and what the entry before rendered (`prev`). The first <names> that renders takes it: this
 * records its names for the entry after, and returns them with the substitute in place of those
 * that match the entry before's, as the rule says (CSL 1.0.2):
 *
 *   complete-all   all match: the substitute, for the whole list with its "and" and its et-al
 *   complete-each  all match: the substitute for each name
 *   partial-each   the substitute for each name that matches, from the first up to one that does not
 *   partial-first  the substitute for the first name, if it matches
 *
 * What a <substitute> rendered in place of the names, a title, is one name. With no record, once
 * names have taken it, or with nothing rendered, what was rendered is returned as it is.
 *
 * @param {{ sub: string, rule?: string, prev?: { names: string[], etAl: boolean } | null } | undefined} sas
 * @param {string[]|string} rendered - each name rendered, or what a <substitute> rendered
 * @param {boolean} [etAl] - the names end in et-al
 * @returns {string[]|string} the names, the substitute where it goes; the substitute alone for a
 *   whole list (complete-all), and a string for a string
 */
export function subsequentAuthor(sas, rendered, etAl = false) {
  const names = typeof rendered === 'string' ? [rendered] : rendered
  if (!sas || sas.done || !names.join('')) return rendered
  sas.done = true
  sas.names = names
  sas.etAl = etAl
  const prev = sas.prev
  let out = names
  if (prev) {
    let k = 0
    while (k < names.length && names[k] === prev.names[k]) k++
    const rule = sas.rule || 'complete-all'
    if (rule === 'partial-each' || rule === 'partial-first') {
      const n = rule === 'partial-first' ? Math.min(k, 1) : k
      if (n) out = names.map((name, i) => (i < n ? sas.sub : name))
    } else if (k === names.length && k === prev.names.length && etAl === prev.etAl) {
      out = rule === 'complete-each' ? names.map(() => sas.sub) : sas.sub
    }
  }
  return typeof rendered === 'string' && Array.isArray(out) ? out[0] : out
}

// The letters of the scripts that write the given name first and put spaces between words: Latin,
// Greek, Cyrillic, Hebrew, Arabic, Thai (not Chinese, Japanese or Korean)
export const LETTERS = 'A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0E01-\u0E5B\u1E00-\u1FFF'

// A family name with a letter of one of them follows the given name; one with none comes before it
const GIVEN_FIRST = new RegExp(`[0-9${LETTERS}]`)

/**
 * Format a single name, its parts in the order CSL gives them ("Name-part Order"):
 *
 *   long      Vincent van Gogh III, Alexander von Humboldt Jr., Martin Luther King, Jr.
 *   inverted  Gogh, Vincent van, III; Humboldt, Alexander von, Jr.
 *             van Gogh, Vincent, III, demote-non-dropping-particle "never" or "sort-only"
 *   short     van Gogh; Humboldt
 *
 * The dropping particle goes with the given name and the non-dropping particle with the family
 * name: each takes that name-part's formatting, and its affixes enclose them. The family's
 * affixes also enclose the suffix when the name is not inverted; nothing formats the suffix.
 * A particle that ends in an apostrophe or a hyphen meets what follows with no space
 * (d'Alembert, al-One), but for Italian de' (de' Medici).
 *
 * A name in a script that writes the family name first is its family name then its whole given
 * name, with no space between them (毛泽东, short 毛); a given name in a script that writes it
 * first follows a space, and is initialized as any other (毛 Z.). Such a name, a literal name and
 * a given name alone take their name-parts' formatting but not their affixes, and a given name
 * alone is not initialized ("Plato" stays whole), as in citeproc-js.
 */
function formatSingleName(name, opts) {
  const { form = 'long', initialize, initializeWith, initializeWithHyphen, nameAsSortOrder, sortSeparator = ', ', demoteNonDroppingParticle, index, nameParts = [] } = opts
  const familyPart = nameParts.find((np) => np.name === 'family')
  const givenPart = nameParts.find((np) => np.name === 'given')
  const asFamily = (str) => applyNamePartFormatting(str, familyPart)
  const asGiven = (str) => applyNamePartFormatting(str, givenPart)
  // A given name's initials, with initialize-with ("John Andrew": "J. A." with ". ", "JA" with "");
  // with initialize="false", its initials alone take initialize-with
  const initials = (str) => initializeWith != null && str ? initializeGiven(str.replace(FORMATTING, ''), initializeWith, !initialize, initializeWithHyphen) : str

  // A literal name (an institution's) is formatted as a family name
  if (name.literal) return asFamily(name.literal)

  const given = name.given || ''
  if (!name.family) return form === 'short' ? '' : asGiven(given)

  const family = asFamily(name.family)
  if (!GIVEN_FIRST.test(name.family)) {
    if (form === 'short' || !given) return family
    if (!GIVEN_FIRST.test(given.replace(TOKENS, '').charAt(0))) return family + asGiven(given)
    return family + ' ' + asGiven(initials(given))
  }

  const ndpRaw = name['non-dropping-particle'] || ''
  const dpRaw = name['dropping-particle'] || ''
  const ndp = asFamily(ndpRaw)
  const dp = asGiven(dpRaw)
  // A suffix's abbreviation takes initialize-with as an initial does, as in citeproc-js: "Jr." is
  // "Jr" with initialize-with=""
  const suffix = name.suffix && initializeWith != null ? initializeGiven(name.suffix.replace(FORMATTING, ''), initializeWith, true, initializeWithHyphen) : name.suffix || ''
  // The non-dropping particle and the family name: "van Gogh"
  const familyName = ndp ? ndp + glue(ndpRaw) + family : family

  if (form === 'short') return affix(familyName, familyPart)

  const givenName = asGiven(initials(given))
  const invert = nameAsSortOrder === 'all' ||
    (nameAsSortOrder === 'first' && index === 0)

  if (!invert) {
    const last = (dp ? dp + (ndp ? ' ' : glue(dpRaw)) : '') + familyName +
      (suffix ? (name['comma-suffix'] ? ', ' : ' ') + suffix : '')
    const first = affix(givenName, givenPart)
    const second = affix(last, familyPart)
    if (!first || !second) return first || second
    // A given name whose name-part suffix ends in a space (a no-break one, say) takes no other
    return first + (/\s$/.test(first) ? '' : ' ') + second
  }

  // A demoted non-dropping particle follows the given name and the dropping particle, within the
  // given's affixes, and keeps the family's formatting
  const demote = demoteNonDroppingParticle === 'display-and-sort'
  const first = affix(demote ? family : familyName, familyPart)
  const second = affix([givenName, dp, demote ? asFamily(ndpRaw.trim()) : ''].filter(Boolean).join(' '), givenPart)
  return [first, second, suffix].filter(Boolean).join(sortSeparator)
}

/**
 * A name's sort key: its parts in the order they sort in (CSL, "Name-part Order"), each apart
 * from the next by "|", which sorts before any letter and which a collation that sets punctuation
 * aside keeps. The family name with its non-dropping particle, then the dropping particle, the
 * given name and the suffix ("van Gogh|von|Vincent|III"); with the non-dropping particle demoted
 * ("sort-only", "display-and-sort"), the family name alone, then both particles ("Gogh|van|...").
 * A particle is a word of its own, without its apostrophe, as citeproc-js sorts it: d'Wander as
 * "d Wander", before de' Frinkle. The short form has the family name and the non-dropping
 * particle. Every name has the same four places, so a name alone sorts before the same name with
 * others after it. A literal name sorts as it is written, an article at its start included ("The
 * Lancet" under T), a name with no family name by its given name, and a name in a script that
 * writes the family name first, as it is written: so citeproc-js sorts them.
 */
function nameSortKey(name, { form, initials, demote }) {
  if (name.literal) return [name.literal, '', '', ''].join('|')
  const family = name.family || ''
  if (!family) return [name.given || '', '', '', ''].join('|')
  const given = form === 'short' ? '' : name.given || ''
  if (!GIVEN_FIRST.test(family)) return [family, '', given, ''].join('|')
  const bare = (particle) => particle.replace(/['\u2019\u02BC]/g, '').trim()
  const ndp = bare(name['non-dropping-particle'] || '')
  const dp = form === 'short' ? '' : bare(name['dropping-particle'] || '')
  const suffix = form === 'short' ? '' : name.suffix || ''
  const places = demote
    ? [family, [dp, ndp].filter(Boolean).join(' ')]
    : [[ndp, family].filter(Boolean).join(' '), dp]
  return [...places, initials(given), suffix].join('|')
}

/**
 * What follows a particle: nothing after an apostrophe or a hyphen ("d'Alembert"), but for
 * Italian de' ("de' Medici"); a space after anything else ("van Gogh").
 */
function glue(particle) {
  return /\s$/.test(particle) || (/['\u2019\u02BC-]$/.test(particle) && !/^de['\u2019\u02BC]$/.test(particle)) ? '' : ' '
}

/**
 * A name-part's affixes around what it encloses, when that is not empty.
 */
function affix(str, part) {
  if (!str || !part) return str
  return (part.prefix ?? '') + str + (part.suffix ?? '')
}

/**
 * Apply a name-part's formatting (text-case and font formatting) to a name part.
 *
 * @param {string} str - The name part string
 * @param {object} [cfg] - The name-part's config: { name, textCase, fontStyle, ... }
 * @returns {string} Formatted name part
 */
function applyNamePartFormatting(str, cfg) {
  if (!str || !cfg) return str

  // Apply text-case
  if (cfg.textCase === 'uppercase') str = str.toUpperCase()
  else if (cfg.textCase === 'lowercase') str = str.toLowerCase()
  else if (cfg.textCase === 'capitalize-first') str = str.charAt(0).toUpperCase() + str.slice(1)
  else if (cfg.textCase === 'capitalize-all') str = str.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

  // Apply font formatting using PUA tokens
  if (cfg.fontStyle === 'italic') str = '\uE000' + str + '\uE001'
  if (cfg.fontWeight === 'bold') str = '\uE002' + str + '\uE003'
  if (cfg.fontVariant === 'small-caps') str = '\uE004' + str + '\uE005'
  if (cfg.textDecoration === 'underline') str = '\uE006' + str + '\uE007'

  return str
}

/**
 * A given name's initials, as citeproc-js makes them: each word's first letter, then
 * initialize-with, the space at the end dropped. "John Andrew" with ". " is "J. A.", with "." "J.A.",
 * with "" "JA"; "Jean-Pierre" is "J.-P.", or "J. P." with initialize-with-hyphen="false". A word
 * that is already an initial or an abbreviation stays one: "M.E" is "M. E.", "Ph." stays "Ph.",
 * "ME." stays "ME."; a word in capitals is its first letter ("ME" is "M."); a word in lowercase is
 * not initialized. With `normalizeOnly` (initialize="false"), the words stay whole and only the
 * initials take initialize-with: "James T Kirk" has "James T.", as CSL says.
 * ⛔ The initials were joined by a space whenever initialize-with was not empty ("J. A." for "."),
 * and a word's first letter was its initial ("Peter A.B." was "P. A.", "Ph." was "P.").
 *
 * @param {string} name - the given name
 * @param {string} terminator - initialize-with
 * @param {boolean} [normalizeOnly] - initialize="false"
 * @param {boolean} [hyphen=true] - initialize-with-hyphen
 * @returns {string}
 */
function initializeGiven(name, terminator, normalizeOnly, hyphen = true) {
  if (!name) return ''
  // A name that does not start with a letter of a script that initializes stays whole
  if (name === 'Lord' || name === 'Lady' || !(name[0] === '&' || GIVEN_FIRST.test(name[0]))) return name
  if (hyphen === false) name = name.replace(/-/g, ' ')
  name = name.replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').replace(/-([a-z])/g, '\u2013$1')
  // A period between two letters is a period and a space: "M.E" is "M. E"
  name = name.replace(/\.(?=[^ ])/g, '. ')
  // Words, and what is between them, alternately
  const list = name.split(/([-\s]+)/)
  // One word that ends in a capital, after its periods, is an initial: "M" is "M."
  if (list.length === 1) {
    const m = list[0].match(/[^.]+$/)
    if (m && m[0].length === 1 && m[0] !== m[0].toLowerCase()) list[0] += '.'
  }
  const out = normalizeOnly ? normalizeInitials(list, terminator) : initials(list, terminator)
  return out
    .replace(/[\t\n\v\f\r \ufeff\u00a0]+$/, '')
    .replace(/\s*-\s*/g, '-')
    .replace(/[\t\n\v\f\r ]+/g, ' ')
    .replace(/\u2013([a-z])/g, '-$1')
}

/** Each word an initial, its separator initialize-with (a hyphen kept) */
function initials(list, terminator) {
  for (let i = 0; i < list.length; i += 2) {
    const word = list[i]
    if (!word) continue
    // Its first letter, the letters after it, and a period
    const m = /^(\p{L})(\p{L}*)(\.)*/u.exec(word)
    // An abbreviation ("Ph.") stays whole
    if (m && m[2] && m[3]) { m[1] += m[2]; m[2] = '' }
    if (m && GIVEN_FIRST.test(m[1][0]) && m[1][0] === m[1][0].toUpperCase()) {
      // A word in capitals is its first letter; one with capitals and then lowercase keeps the
      // capitals after the first, lowercased: "MArie" is "Ma."
      const lower = m[2].split('').findIndex((c) => c !== c.toUpperCase())
      list[i] = m[1] + (lower > 0 ? m[2].slice(0, lower).toLowerCase() : '')
      if (i < list.length - 1) list[i + 1] = list[i + 1].includes('-') ? terminator + '-' : terminator
      else list.push(terminator)
    } else if ((GIVEN_FIRST.test(word) || word.includes('-')) && (!m || !m[3])) {
      list[i] = ' ' + word
    }
  }
  return list.join('')
}

/** The words as they are, initialize-with after each initial or abbreviation */
function normalizeInitials(list, terminator) {
  const abbrev = list.map((w, i) => {
    if (w.length > 1 && w.endsWith('.')) {
      list[i] = w.replace(/^(.*)\.(.*)$/, '$1$2')
      return true
    }
    return w.length === 1 && w.toUpperCase() === w
  })
  for (let i = 0; i < list.length; i += 2) {
    if (!abbrev[i]) continue
    if (i < list.length - 2) {
      if (!abbrev[i + 2]) list[i + 1] += ' '
      list[i + 1] = list[i + 2].length > 1 ? terminator + list[i + 1] : terminator
    }
    if (i === list.length - 1) list[i] += terminator
  }
  return list.join('')
}
