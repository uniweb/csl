/**
 * Text-case transforms.
 *
 * CSL text-case values: lowercase, uppercase, capitalize-first,
 * capitalize-all, title, sentence.
 *
 * Nocase span support: CSL-JSON values may contain
 * `<span class="nocase">...</span>` to protect text from case transforms.
 * Protected regions are preserved as-is during transformation, then the
 * span tags are stripped from the final output. Protected regions may
 * contain PUA formatting tokens (U+E000-E00F, U+E020-E022).
 */

// Regex to split on nocase spans — captures the protected content
const NOCASE_RE = /<span class="nocase">([\s\S]*?)<\/span>/g

// A case transform reads through the formatting and semantic tokens in a string (U+E000-E00F,
// U+E020-E022): its first character is the first past them, and a word that ends in a colon may
// close tokens after it. A semantic open's class name is set aside first (applyTextCase).
const FIRST_CHAR = /^([\uE000-\uE00F\uE020-\uE022]*)(.)/su
const ENDS_WITH_COLON = /:[\uE000-\uE00F\uE020-\uE022]*$/
// A word without the punctuation and the tokens around it, for the tests that read its letters
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

/**
 * Apply a case transform while respecting nocase spans.
 * Splits the string on nocase boundaries, applies the transform to
 * unprotected segments only, then joins everything back together.
 *
 * @param {string} str - Input string (may contain nocase spans)
 * @param {function} transform - Case transform function for unprotected text
 * @returns {string} Transformed string with nocase spans stripped
 */
function withNocaseProtection(str, transform) {
  if (!str) return ''
  if (!str.includes('<span class="nocase">')) return transform(str)

  const parts = []
  let lastIndex = 0
  let match
  const re = new RegExp(NOCASE_RE.source, 'g')

  while ((match = re.exec(str)) !== null) {
    // Unprotected text before this span
    if (match.index > lastIndex) {
      parts.push({ text: str.slice(lastIndex, match.index), protect: false })
    }
    // Protected content (strip the span tags, keep content)
    parts.push({ text: match[1], protect: true })
    lastIndex = re.lastIndex
  }

  // Remaining unprotected text after last span
  if (lastIndex < str.length) {
    parts.push({ text: str.slice(lastIndex), protect: false })
  }

  return parts.map(p => p.protect ? p.text : transform(p.text)).join('')
}

// CSL 1.0.2's stop words: written with a capital mid-title, one of these is lowercased ("And")
const CSL_STOP_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'down', 'for', 'from',
  'in', 'into', 'nor', 'of', 'on', 'onto', 'or', 'over', 'so',
  'the', 'till', 'to', 'up', 'via', 'with', 'yet',
])

// Words a title leaves lowercase where they are written lowercase, unless they are the first or
// the last word or start a phrase: citeproc-js's (CSL.SKIP_WORDS, the single words, which are all
// it matches). Prepositions of any length are among them, as MLA and Chicago lowercase them
// ("Learning through Play"); written with a capital, one that is not CSL's keeps it, as citeproc-js
// keeps it ("Next Generation", "Opting Out").
const TITLE_STOP_WORDS = new Set([
  ...CSL_STOP_WORDS,
  'about', 'above', 'across', 'afore', 'after', 'against', 'al', 'along', 'alongside', 'amid',
  'amidst', 'among', 'amongst', 'anenst', 'apropos', 'apud', 'around', 'aside', 'astride',
  'athwart', 'atop', 'barring', 'before', 'behind', 'below', 'beneath', 'beside', 'besides',
  'between', 'beyond', 'c', 'ca', 'circa', 'despite', 'during', 'et', 'except', 'forenenst',
  'given', 'inside', 'lest', 'like', 'modulo', 'near', 'next', 'notwithstanding', 'off', 'out',
  'per', 'plus', 'pro', 'qua', 'sans', 'since', 'than', 'through', 'throughout', 'thruout',
  'toward', 'towards', 'under', 'underneath', 'until', 'unto', 'upon', 'versus', 'within',
  'without',
])

// Words a title leaves lowercase as written, as citeproc-js does: name particles ("John von Doe")
// and "versus" ("Brown v. Board of Education"). Written with a capital, they keep it ("Van Gogh",
// "Henry V", "John V. Smith")
const TITLE_PARTICLES = new Set(['de', "d'", 'd\u2019', 'van', 'von', 'v', 'vs'])

/**
 * Convert text to title case, as CSL 1.0.2 defines it for a lowercase or mixed-case string:
 * capitalize the first character of each lowercase word and keep the case of every word that has
 * capitals of its own (an acronym such as "AI", a name such as "iPhone" or "LLMs"). Stop words
 * (articles, conjunctions, and prepositions of any length: citeproc-js's list, where CSL 1.0.2
 * lists 26 words) are lowercase unless they are the first or the last word, or follow a colon, a
 * question mark or an exclamation mark. One of CSL's 26 written with a capital mid-title is
 * lowercased ("And"), though not a letter alone ("Vitamin A"); any other keeps its capital, as
 * citeproc-js keeps it ("Next Generation"). Punctuation around a word ("AI:",
 * "(and") is not part of it. Text inside `<span class="nocase">` is kept as written and still
 * counts for first and last.
 *
 * A string in capitals throughout is left as written, as citeproc-js leaves it: "CMAJ",
 * "PLOS ONE", "U.S.". CSL 1.0.2 lowercases all but the first letter of each of its words, which
 * reads a title typed in capitals ("EFFECTS OF DIET") but turns a journal's acronym into a word
 * ("Cmaj").
 *
 * The parts of a word joined by a hyphen, a dash or a slash are cased as words, as citeproc-js
 * cases them ("Self-Evaluation", "Out-of-Fashion", "Scientist\u2013Practitioner"); the first part of
 * one is capitalized, even a stop word ("Up-to-Date"). A lone Greek letter is never capitalized
 * ("\u03b2-Carotene"), nor a name particle written lowercase ("von").
 *
 * @param {string} str
 * @returns {string}
 */
export function titleCase(str) {
  if (!str) return ''
  const segments = str.includes('<span class="nocase">') ? parseNocaseSegments(str) : [{ text: str, protect: false }]
  // Markup in the value (<i>, <sc>, <span style="…">) is not words: each tag is cased as a mark
  // without letters, and put back as written
  const tags = []
  for (const seg of segments) if (!seg.protect) seg.text = seg.text.replace(MARKUP, (tag) => tags.push(tag) && '\uE030')
  const plainStr = segments.map((seg) => seg.text).join('')
  // A string in capitals throughout is left as written: its words may all be acronyms ("PLOS ONE")
  const isAllCaps = plainStr === plainStr.toUpperCase() && /\p{L}/u.test(plainStr)
  const totalWords = segments.reduce((n, seg) => n + seg.text.split(/\s+/).filter((w) => w.trim()).length, 0)

  let index = 0
  let afterPunct = false
  let t = 0
  return segments
    .map((seg) =>
      seg.text
        .split(/(\s+)/)
        .map((word) => {
          if (!word.trim()) return word
          index++
          const out = seg.protect
            ? word
            : titleCaseWord(word, { first: index === 1, last: index === totalWords, afterPunct, isAllCaps })
          afterPunct = ENDS_A_PHRASE.test(word)
          return out
        })
        .join('')
    )
    .join('')
    .replace(/\uE030/g, () => tags[t++])
}

/** Markup tags a CSL-JSON value may carry (citeproc-js reads these); nocase spans are read apart. */
const MARKUP = /<\/?(?:i|b|sc|sup|sub|span)(?:\s[^<>]*)?>/gi

/** A word's leading punctuation, the word, and its trailing punctuation (and formatting tokens). */
const WORD_PARTS = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su

/** A word that closes on a colon, a question mark or an exclamation mark, maybe before formatting
 * tokens or markup: the next word starts a subtitle or a sentence. */
const ENDS_A_PHRASE = /[:?!][\uE000-\uE00F\uE020-\uE022\uE030]*$/

/** What joins the parts of a compound word: a hyphen, a dash, a slash. */
const COMPOUND = /([-\u2010\u2011\u2013\u2014/])/

/**
 * One word of a title-cased string, each part of a compound as a word.
 *
 * @param {string} word - a word with any punctuation around it
 * @param {{ first: boolean, last: boolean, afterPunct: boolean, isAllCaps: boolean }} at
 */
function titleCaseWord(word, { first, last, afterPunct, isAllCaps }) {
  const [, pre, core, post] = word.match(WORD_PARTS)
  if (!core) return word
  const parts = core.split(COMPOUND)
  const n = parts.length
  // A letter alone after the first part stays as written ("07-x"), as citeproc-js leaves it
  return pre + parts.map((part, i) => i % 2 || (i && part.length === 1) ? part : titleCasePart(part, {
    // The first part of a compound is capitalized as the first word is, even a stop word
    lead: (first || afterPunct || n > 1) && i === 0,
    last: last && i === n - 1,
    isAllCaps,
  })).join('') + post
}

function titleCasePart(part, { lead, last, isAllCaps }) {
  if (!part || isAllCaps || /^\p{Script=Greek}$/u.test(part)) return part
  const lower = part.toLowerCase()
  const particle = TITLE_PARTICLES.has(lower)
  const stop = (particle || TITLE_STOP_WORDS.has(lower)) && !lead && !last
  if (part === lower) return stop ? part : part.charAt(0).toUpperCase() + part.slice(1)
  // A word with capitals of its own keeps them, save one of CSL's stop words capitalized
  // mid-title ("And"), but not a letter alone ("Vitamin A")
  if (stop && part.length > 1 && CSL_STOP_WORDS.has(lower) && part === part.charAt(0) + part.slice(1).toLowerCase()) return lower
  return part
}

/**
 * Parse a string into nocase-protected and unprotected segments.
 */
function parseNocaseSegments(str) {
  const parts = []
  let lastIndex = 0
  let match
  const re = new RegExp(NOCASE_RE.source, 'g')
  while ((match = re.exec(str)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: str.slice(lastIndex, match.index), protect: false })
    }
    parts.push({ text: match[1], protect: true })
    lastIndex = re.lastIndex
  }
  if (lastIndex < str.length) {
    parts.push({ text: str.slice(lastIndex), protect: false })
  }
  return parts
}

/**
 * Convert text to sentence case.
 * Lowercase all words except the first word and proper nouns.
 * (We can't reliably detect proper nouns, so we only capitalize
 * the first word and words after ": ".)
 *
 * @param {string} str
 * @returns {string}
 */
export function sentenceCase(str) {
  if (!str) return ''
  if (!str.includes('<span class="nocase">')) return _sentenceCaseInner(str)

  // Nocase-aware: parse into segments, process as single sequence
  const segments = parseNocaseSegments(str)
  // Detect all-caps from unprotected segments only (nocase content shouldn't affect detection)
  const unprotectedText = segments.filter(s => !s.protect).map(s => s.text).join('')
  const isAllCaps = unprotectedText === unprotectedText.toUpperCase() && /[a-zA-Z]/.test(unprotectedText)

  let globalWordIdx = 0
  let afterColon = false
  return segments.map(seg => {
    if (seg.protect) {
      // Count words in protected segments but don't transform
      const words = seg.text.split(/(\s+)/)
      for (const w of words) {
        if (w.trim()) {
          globalWordIdx++
          afterColon = ENDS_WITH_COLON.test(w)
        }
      }
      return seg.text
    }

    const words = seg.text.split(/(\s+)/)
    return words.map(word => {
      if (!word.trim()) return word
      globalWordIdx++

      // First word or after colon: capitalize
      if (globalWordIdx === 1 || afterColon) {
        afterColon = ENDS_WITH_COLON.test(word)
        return _capitalizeInner(word.toLowerCase())
      }

      if (ENDS_WITH_COLON.test(word)) afterColon = true

      const bare = word.replace(EDGES, '')
      // Preserve all-caps acronyms when string isn't entirely uppercase
      if (/^[A-Z]{2,}$/.test(bare) && !isAllCaps) return word
      // Preserve mixed-case words
      if (/[a-z][A-Z]|[A-Z][a-z].*[A-Z]/.test(bare)) return word

      return word.toLowerCase()
    }).join('')
  }).join('')
}

function _sentenceCaseInner(str) {
  if (!str) return ''
  const isAllCaps = str === str.toUpperCase() && /[a-zA-Z]/.test(str)
  const words = str.split(/(\s+)/)
  let wordIndex = 0
  let afterColon = false

  const result = words.map(word => {
    if (!word.trim()) return word
    wordIndex++

    const bare = word.replace(EDGES, '')
    // Preserve all-caps words (acronyms) when string isn't entirely uppercase ("DNA,", "(DNA)")
    if (/^[A-Z]{2,}$/.test(bare) && !isAllCaps && wordIndex > 1) return word
    // Preserve mixed-case words (e.g., "iPhone", "McDonald")
    if (/[a-z][A-Z]|[A-Z][a-z].*[A-Z]/.test(bare) && wordIndex > 1) return word

    // First word or after colon: capitalize
    if (wordIndex === 1 || afterColon) {
      afterColon = false
      // First word all-caps in non-all-caps string: capitalize normally
      return _capitalizeInner(word.toLowerCase())
    }

    if (ENDS_WITH_COLON.test(word)) {
      afterColon = true
    }

    return word.toLowerCase()
  }).join('')

  return result
}

/**
 * Capitalize first character of string.
 *
 * @param {string} str
 * @returns {string}
 */
export function capitalize(str) {
  return withNocaseProtection(str, _capitalizeInner)
}

function _capitalizeInner(str) {
  if (!str) return ''
  // The first character past the tokens before it
  return str.replace(FIRST_CHAR, (m, tokens, c) => tokens + c.toUpperCase())
}

/**
 * Apply any CSL text-case transform with nocase protection.
 * This is the single entry point used by compiled styles — routes to
 * the appropriate transform function with nocase span handling.
 *
 * Title case is for English only (CSL 1.0.2): given the language of what is cased, a value that
 * does not start with "en" (citeproc-js reads its first two letters) leaves it as it is written.
 * A compiled style passes a variable's item's `language`, else the language of the locale it
 * formats in.
 *
 * @param {string} str - Input string (may contain nocase spans)
 * @param {string} textCase - CSL text-case value
 * @param {string} [lang] - the language of the text, for title case
 * @returns {string}
 */
export function applyTextCase(str, textCase, lang) {
  if (!str || !textCase) return str || ''
  if (textCase === 'title' && lang && !/^en/i.test(lang)) return stripNocaseSpans(str)
  // What a macro or a group renders has its variables' semantic spans: each open's class name is
  // set aside, and put back as it was. ⛔ It was cased: "csl-TITLE", "csl-Title"
  const classes = []
  const cased = caseText(str.replace(SEMANTIC_OPEN, (open) => classes.push(open) && '\uE020'), textCase)
  let i = 0
  return classes.length ? cased.replace(/\uE020/g, () => classes[i++]) : cased
}

/** A semantic span's open, with its class name */
const SEMANTIC_OPEN = /\uE020[^\uE021]*\uE021/g

function caseText(str, textCase) {
  switch (textCase) {
    case 'lowercase': return withNocaseProtection(str, s => s.toLowerCase())
    case 'uppercase': return withNocaseProtection(str, s => s.toUpperCase())
    case 'capitalize-first': return capitalize(str)
    case 'capitalize-all': return withNocaseProtection(str, s => s.split(' ').map(w => _capitalizeInner(w)).join(' '))
    case 'title': return titleCase(str)
    case 'sentence': return sentenceCase(str)
    default: return str
  }
}

/**
 * Strip nocase spans from a string without applying any case transform.
 * Used for values that pass through without text-case but may contain
 * nocase spans from CSL-JSON input.
 *
 * @param {string} str
 * @returns {string}
 */
export function stripNocaseSpans(str) {
  if (!str || typeof str !== 'string') return str || ''
  return str.replace(NOCASE_RE, '$1')
}
