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
export function formatNames(names, config = {}) {
  if (!names || !names.length) return ''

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

  // Determine if et-al truncation applies
  // Disambiguation override: registry may increase etAlUseFirst to show more names
  const effectiveEtAlMin = config._disambig?.etAlMin ?? etAlMin
  const effectiveEtAlUseFirst = config._disambig?.etAlUseFirst ?? etAlUseFirst
  let truncated = false
  let displayNames = names
  if (effectiveEtAlMin && effectiveEtAlUseFirst && names.length >= effectiveEtAlMin) {
    truncated = true
    if (etAlUseLast && names.length > effectiveEtAlUseFirst + 1) {
      // Show first N, then last (ellipsis added during join)
      displayNames = [
        ...names.slice(0, effectiveEtAlUseFirst),
        names[names.length - 1],
      ]
    } else {
      displayNames = names.slice(0, effectiveEtAlUseFirst)
    }
  }

  // Handle form="count" — return number of names
  if (form === 'count') return String(displayNames.length)

  // A sort key has the names apart, no "and" and no et-al term (CSL)
  if (config.sortKey) {
    return displayNames.map((name) => nameSortKey(name, {
      form,
      initials: (str) => initialize && initializeWith != null && str ? initializeGiven(str, initializeWith) : str,
      demote: config.demoteNonDroppingParticle !== 'never',
    })).join('|')
  }

  // Disambiguation config (set by registry for name disambiguation)
  const disambig = config._disambig

  // Format individual names
  const formatted = displayNames.map((name, i) => {
    // Determine effective form/initialize for this name position
    let nameForm = form
    let nameInit = initialize
    let nameInitWith = initializeWith

    if (disambig && nameForm === 'short') {
      // Check if this name index should be expanded
      const expand = disambig.expandAll || (disambig.expandIndices && disambig.expandIndices.includes(i))
      if (expand) {
        nameForm = 'long'
        if (disambig.withInitials) {
          nameInit = true
          nameInitWith = disambig.initializeWith ?? initializeWith ?? '. '
        } else {
          nameInit = false // show full given names
        }
      }
    }

    return formatSingleName(name, {
      form: nameForm,
      initialize: nameInit,
      initializeWith: nameInitWith,
      nameAsSortOrder,
      sortSeparator,
      demoteNonDroppingParticle,
      index: i,
      nameParts,
    })
  })

  // Join names with delimiters
  if (formatted.length === 0) return ''
  if (formatted.length === 1 && !truncated) {
    return formatted[0]
  }

  // Handle et-al-use-last: "A, B, … Z" pattern (no "and" connector)
  if (truncated && etAlUseLast) {
    const init = formatted.slice(0, -1) // first N names
    const last = formatted[formatted.length - 1]
    return (init.length > 0 ? init.join(delimiter) + delimiter : '') + '\u2026 ' + last
  }

  // Handle et-al case (no "and" connector, just "et al." after names)
  if (truncated) {
    const joined = formatted.join(delimiter)
    // delimiter-precedes-et-al controls separator before "et al."
    const dpea = delimiterPrecedesEtAl || 'contextual'
    let useDelim
    if (dpea === 'always') useDelim = true
    else if (dpea === 'never') useDelim = false
    else if (dpea === 'after-inverted-name') useDelim = !!nameAsSortOrder
    else useDelim = formatted.length > 1 // contextual
    return joined + (useDelim ? delimiter : ' ') + etAlTerm
  }

  // Normal multi-name join
  const andStr = and === 'symbol' ? '&' : and === 'text' ? andTerm : null

  if (!andStr) {
    return formatted.join(delimiter)
  }

  if (formatted.length === 2) {
    // Two names: "A & B" or "A, & B"
    const useDelim = delimiterPrecedesLast === 'always' ||
      (delimiterPrecedesLast === 'after-inverted-name' && nameAsSortOrder)
    const sep = useDelim ? delimiter + andStr + ' ' : ' ' + andStr + ' '
    return formatted[0] + sep + formatted[1]
  }

  // Three or more names
  const init = formatted.slice(0, -1)
  const last = formatted[formatted.length - 1]

  const useDelimBeforeLast = delimiterPrecedesLast === 'always' ||
    delimiterPrecedesLast === 'after-inverted-name' ||
    (delimiterPrecedesLast === 'contextual' && formatted.length > 2)

  const sep = useDelimBeforeLast ? delimiter + andStr + ' ' : ' ' + andStr + ' '
  return init.join(delimiter) + sep + last
}

// A family name with a letter of a script that writes the given name first (Latin, Greek,
// Cyrillic, Hebrew, Arabic, Thai) follows the given name; one with none (Chinese, Japanese,
// Korean) comes before it
const GIVEN_FIRST = /[0-9A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0E01-\u0E5B\u1E00-\u1FFF]/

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
  const { form = 'long', initialize, initializeWith, nameAsSortOrder, sortSeparator = ', ', demoteNonDroppingParticle, index, nameParts = [] } = opts
  const familyPart = nameParts.find((np) => np.name === 'family')
  const givenPart = nameParts.find((np) => np.name === 'given')
  const asFamily = (str) => applyNamePartFormatting(str, familyPart)
  const asGiven = (str) => applyNamePartFormatting(str, givenPart)
  // Initialize given names (e.g., "John Andrew" → "J. A.")
  // initializeWith can be "" (empty string) for styles like Vancouver → "JA"
  const initials = (str) => initialize && initializeWith != null && str ? initializeGiven(str, initializeWith) : str

  // A literal name (an institution's) is formatted as a family name
  if (name.literal) return asFamily(name.literal)

  const given = name.given || ''
  if (!name.family) return form === 'short' ? '' : asGiven(given)

  const family = asFamily(name.family)
  if (!GIVEN_FIRST.test(name.family)) {
    if (form === 'short' || !given) return family
    if (!GIVEN_FIRST.test(given.charAt(0))) return family + asGiven(given)
    return family + ' ' + asGiven(initials(given))
  }

  const ndpRaw = name['non-dropping-particle'] || ''
  const dpRaw = name['dropping-particle'] || ''
  const ndp = asFamily(ndpRaw)
  const dp = asGiven(dpRaw)
  const suffix = name.suffix || ''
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
  const second = affix([givenName, dp, demote ? ndp : ''].filter(Boolean).join(' '), givenPart)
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
  const bare = (particle) => particle.replace(/['\u2019\u02BC]/g, '')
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
  return /['\u2019\u02BC-]$/.test(particle) && !/^de['\u2019\u02BC]$/.test(particle) ? '' : ' '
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
 * Initialize given names.
 * "John Andrew" with ". " → "J. A."
 * "Jean-Pierre" with ". " → "J.-P."
 */
function initializeGiven(given, initWith) {
  const trimmedInit = initWith.trimEnd()
  // When initializeWith is empty (""), join initials without space (e.g., "JA")
  // When it has content (". "), join with space (e.g., "J. A.")
  const joinWith = initWith === '' ? '' : ' '

  return given
    .split(/\s+/)
    .filter(Boolean)
    .map(part => {
      // Handle hyphenated names: "Jean-Pierre" → "J.-P."
      if (part.includes('-')) {
        return part
          .split('-')
          .map(sub => sub ? sub.charAt(0).toUpperCase() + trimmedInit : '')
          .join('-')
      }
      return part.charAt(0).toUpperCase() + trimmedInit
    })
    .join(joinWith)
}
