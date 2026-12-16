/**
 * Parse a BibTeX string into an array of CSL-JSON items.
 *
 * Handles: @article, @book, @inproceedings, @incollection, @inbook,
 * @phdthesis, @mastersthesis, @misc, @techreport, @unpublished,
 * @proceedings, @manual, @conference, @booklet, @online.
 *
 * Features: LaTeX accent/command conversion, @string abbreviations,
 * # concatenation, braced/quoted string values, month abbreviations.
 *
 * @param {string} bibtex - BibTeX source
 * @returns {object[]} Array of CSL-JSON items
 */

// ── LaTeX accent/command → Unicode mapping ──────────────────────────────────

const ACCENT_MAP = {
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', Y: 'Ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź', C: 'Ć', N: 'Ń', S: 'Ś', Z: 'Ź' },
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü', Y: 'Ÿ' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', A: 'Ã', N: 'Ñ', O: 'Õ' },
  '=': { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū', A: 'Ā', E: 'Ē', I: 'Ī', O: 'Ō', U: 'Ū' },
  '.': { z: 'ż', Z: 'Ż', e: 'ė', I: 'İ' },
  'u': { a: 'ă', A: 'Ă', g: 'ğ', G: 'Ğ' },
  'v': { c: 'č', s: 'š', z: 'ž', r: 'ř', C: 'Č', S: 'Š', Z: 'Ž', R: 'Ř', e: 'ě', E: 'Ě', n: 'ň', N: 'Ň' },
  'c': { c: 'ç', C: 'Ç', s: 'ş', S: 'Ş', t: 'ţ', T: 'Ţ' },
  'H': { o: 'ő', u: 'ű', O: 'Ő', U: 'Ű' },
  'k': { a: 'ą', e: 'ę', A: 'Ą', E: 'Ę' },
  'd': { a: 'ạ', A: 'Ạ' },
}

const COMMAND_MAP = {
  'ss': 'ß', 'SS': 'SS',
  'o': 'ø', 'O': 'Ø',
  'ae': 'æ', 'AE': 'Æ',
  'oe': 'œ', 'OE': 'Œ',
  'aa': 'å', 'AA': 'Å',
  'l': 'ł', 'L': 'Ł',
  'i': 'ı', 'j': 'ȷ',
  'dh': 'ð', 'DH': 'Ð', 'dj': 'đ', 'DJ': 'Đ',
  'ng': 'ŋ', 'NG': 'Ŋ',
  'th': 'þ', 'TH': 'Þ',
  'textendash': '–', 'textemdash': '—',
  'textquotesingle': "'", 'textquotedblleft': '\u201C', 'textquotedblright': '\u201D',
  'textquoteleft': '\u2018', 'textquoteright': '\u2019',
  'textregistered': '®', 'textcopyright': '©', 'texttrademark': '™',
  'LaTeX': 'LaTeX', 'TeX': 'TeX', 'BibTeX': 'BibTeX',
}

const SYMBOL_ESCAPES = { '&': '&', '%': '%', '$': '$', '#': '#', '_': '_', '{': '{', '}': '}' }

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
}

// ── Language names → codes ──────────────────────────────────────────────────

// The languages biblatex names, as babel and polyglossia do (langid = {american}; language =
// {english} or a localisation key, {langgerman}), as BCP 47 codes. A style title-cases an English
// item's titles only (CSL 1.0.2), and reads its language by the first two letters, as citeproc-js
// reads it: "american" or "british" written as they are would not be English.
// ⛔ langid = {american} was dropped, language = {british} kept as written
const LANGUAGES = {
  english: 'en', american: 'en-US', usenglish: 'en-US', british: 'en-GB', ukenglish: 'en-GB',
  canadian: 'en-CA', australian: 'en-AU', newzealand: 'en-NZ',
  french: 'fr', francais: 'fr', canadien: 'fr-CA', acadian: 'fr-CA',
  german: 'de', ngerman: 'de', austrian: 'de-AT', naustrian: 'de-AT', swissgerman: 'de-CH', nswissgerman: 'de-CH',
  spanish: 'es', mexican: 'es-MX', catalan: 'ca', basque: 'eu', galician: 'gl',
  italian: 'it', portuguese: 'pt', portuges: 'pt', brazil: 'pt-BR', brazilian: 'pt-BR',
  dutch: 'nl', afrikaans: 'af', danish: 'da', swedish: 'sv', norwegian: 'nb', norsk: 'nb', nynorsk: 'nn',
  icelandic: 'is', finnish: 'fi', estonian: 'et', latvian: 'lv', lithuanian: 'lt',
  polish: 'pl', czech: 'cs', slovak: 'sk', slovene: 'sl', slovenian: 'sl', croatian: 'hr', serbian: 'sr',
  bulgarian: 'bg', russian: 'ru', ukrainian: 'uk', romanian: 'ro', hungarian: 'hu', magyar: 'hu',
  greek: 'el', turkish: 'tr', hebrew: 'he', arabic: 'ar', persian: 'fa', farsi: 'fa',
  irish: 'ga', welsh: 'cy', latin: 'la', japanese: 'ja', chinese: 'zh', korean: 'ko',
  vietnamese: 'vi', thai: 'th', indonesian: 'id', malay: 'ms', hindi: 'hi',
}

/** A language's code where biblatex's name for it is known, else the value as written */
function languageCode(value) {
  return LANGUAGES[value.trim().toLowerCase().replace(/^lang(?=[a-z])/, '')] || value
}

// ── Entry type → CSL type mapping ───────────────────────────────────────────

const TYPE_MAP = {
  article: 'article-journal',
  book: 'book',
  booklet: 'pamphlet',
  conference: 'paper-conference',
  inbook: 'chapter',
  incollection: 'chapter',
  inproceedings: 'paper-conference',
  manual: 'report',
  mastersthesis: 'thesis',
  misc: 'article',
  online: 'webpage',
  phdthesis: 'thesis',
  proceedings: 'book',
  techreport: 'report',
  unpublished: 'manuscript',
}

// ── LaTeX → Unicode conversion ──────────────────────────────────────────────

/**
 * Convert LaTeX accents and commands to Unicode.
 */
export function convertLatex(str) {
  if (!str) return str

  // Symbol escapes: \& \% \$ \# \_ \{ \}
  str = str.replace(/\\([&%$#_{}])/g, (_, ch) => SYMBOL_ESCAPES[ch] || ch)

  // Accented characters: \"{a} or \"a or \'{e} or \'e etc.
  // Pattern: \accent{letter} or \accent letter
  str = str.replace(/\\([`'"^~=.uvcHkd])\{([a-zA-Z])\}/g, (_, accent, letter) => {
    return ACCENT_MAP[accent]?.[letter] ?? `${accent}${letter}`
  })
  str = str.replace(/\\([`'"^~])\{\\([ij])\}/g, (_, accent, letter) => {
    const base = COMMAND_MAP[letter] || letter
    return ACCENT_MAP[accent]?.[base] ?? `${accent}${base}`
  })
  str = str.replace(/\\([`'"^~])([a-zA-Z])/g, (_, accent, letter) => {
    return ACCENT_MAP[accent]?.[letter] ?? `${accent}${letter}`
  })
  // Multi-char accent commands: \v{c}, \c{c}, \H{o}, \u{a}, \k{a}, \d{a}, \={a}, \.{z}
  str = str.replace(/\\([uvcHkd=.])\{([a-zA-Z])\}/g, (_, accent, letter) => {
    return ACCENT_MAP[accent]?.[letter] ?? `${accent}${letter}`
  })

  // Named commands: \ss, \o, \ae, etc.
  // Match \command followed by {} or space or non-letter
  str = str.replace(/\\([a-zA-Z]+)\{\}/g, (_, cmd) => COMMAND_MAP[cmd] ?? `\\${cmd}`)
  str = str.replace(/\\([a-zA-Z]+)(?=[\s{},;.!?)]|$)/g, (_, cmd) => {
    if (COMMAND_MAP[cmd] != null) return COMMAND_MAP[cmd]
    // Skip unknown commands — leave as-is for round-trip safety
    return `\\${cmd}`
  })

  // \url{...} → just the URL
  str = str.replace(/\\url\{([^}]*)\}/g, '$1')

  // \emph{...} or \textit{...} → just the text
  str = str.replace(/\\(?:emph|textit|textbf|textsc|texttt)\{([^}]*)\}/g, '$1')

  // Remove remaining braces (from {DNA} → DNA)
  str = str.replace(/[{}]/g, '')

  // Normalize whitespace (preserve non-breaking spaces from ~)
  str = str.replace(/~/g, '\u00A0') // TeX non-breaking space
  str = str.replace(/[\t\n\r ]+/g, ' ').trim()

  return str
}

// ── BibTeX tokenizer/parser ─────────────────────────────────────────────────

/**
 * Parse BibTeX source into raw entries (before CSL conversion).
 * Returns { type, key, fields } objects and populates string abbreviations.
 */
function parseRawEntries(bibtex) {
  const strings = { ...MONTH_MAP } // pre-populate month abbreviations
  const entries = []
  let pos = 0

  function skipWhitespace() {
    while (pos < bibtex.length && /\s/.test(bibtex[pos])) pos++
  }

  function readBraced() {
    // pos is at opening {
    let depth = 1
    pos++ // skip {
    let result = ''
    while (pos < bibtex.length && depth > 0) {
      if (bibtex[pos] === '{') { depth++; result += '{' }
      else if (bibtex[pos] === '}') { depth--; if (depth > 0) result += '}' }
      else if (bibtex[pos] === '\\') {
        result += bibtex[pos]
        pos++
        if (pos < bibtex.length) result += bibtex[pos]
      }
      else result += bibtex[pos]
      pos++
    }
    return result
  }

  function readQuoted() {
    // pos is at opening "
    pos++ // skip "
    let result = ''
    while (pos < bibtex.length && bibtex[pos] !== '"') {
      if (bibtex[pos] === '{') {
        result += '{' + readBraced() + '}'
      } else if (bibtex[pos] === '\\') {
        result += bibtex[pos]
        pos++
        if (pos < bibtex.length) result += bibtex[pos]
        pos++
      } else {
        result += bibtex[pos]
        pos++
      }
    }
    if (pos < bibtex.length) pos++ // skip closing "
    return result
  }

  function readValue() {
    skipWhitespace()
    let value = ''

    while (pos < bibtex.length) {
      skipWhitespace()
      let part
      if (bibtex[pos] === '{') {
        part = readBraced()
      } else if (bibtex[pos] === '"') {
        part = readQuoted()
      } else {
        // Bare identifier or number
        let ident = ''
        while (pos < bibtex.length && /[a-zA-Z0-9_.-]/.test(bibtex[pos])) {
          ident += bibtex[pos]
          pos++
        }
        if (/^\d+$/.test(ident)) {
          part = ident
        } else {
          // String reference
          const key = ident.toLowerCase()
          part = strings[key] != null ? String(strings[key]) : ident
        }
      }
      value += part
      skipWhitespace()
      if (bibtex[pos] === '#') {
        pos++ // skip #
        continue
      }
      break
    }
    return value
  }

  function readEntryBody(delimiter) {
    const close = delimiter === '{' ? '}' : ')'
    skipWhitespace()

    // Read citation key
    let key = ''
    while (pos < bibtex.length && bibtex[pos] !== ',' && bibtex[pos] !== close && !(/\s/.test(bibtex[pos]))) {
      key += bibtex[pos]
      pos++
    }
    key = key.trim()
    skipWhitespace()
    if (bibtex[pos] === ',') pos++

    // Read fields
    const fields = {}
    while (pos < bibtex.length && bibtex[pos] !== close) {
      skipWhitespace()
      if (bibtex[pos] === close) break

      // Read field name
      let fieldName = ''
      while (pos < bibtex.length && bibtex[pos] !== '=' && bibtex[pos] !== close && !(/\s/.test(bibtex[pos]))) {
        fieldName += bibtex[pos]
        pos++
      }
      fieldName = fieldName.trim().toLowerCase()
      if (!fieldName || bibtex[pos] === close) break

      skipWhitespace()
      if (bibtex[pos] !== '=') break
      pos++ // skip =

      const value = readValue()
      fields[fieldName] = value

      skipWhitespace()
      if (bibtex[pos] === ',') pos++
    }

    if (bibtex[pos] === close) pos++

    return { key, fields }
  }

  // Main parse loop
  while (pos < bibtex.length) {
    // Find next @
    const atIdx = bibtex.indexOf('@', pos)
    if (atIdx === -1) break
    pos = atIdx + 1

    // Read entry type
    skipWhitespace()
    let entryType = ''
    while (pos < bibtex.length && /[a-zA-Z]/.test(bibtex[pos])) {
      entryType += bibtex[pos]
      pos++
    }
    entryType = entryType.toLowerCase()

    skipWhitespace()
    const delimiter = bibtex[pos]
    if (delimiter !== '{' && delimiter !== '(') continue
    pos++ // skip { or (
    const close = delimiter === '{' ? '}' : ')'

    if (entryType === 'comment') {
      // Skip to matching close
      let depth = 1
      while (pos < bibtex.length && depth > 0) {
        if (bibtex[pos] === delimiter) depth++
        else if (bibtex[pos] === close) depth--
        pos++
      }
      continue
    }

    if (entryType === 'preamble') {
      readValue()
      skipWhitespace()
      if (bibtex[pos] === close) pos++
      continue
    }

    if (entryType === 'string') {
      // @string{name = value}
      skipWhitespace()
      let name = ''
      while (pos < bibtex.length && bibtex[pos] !== '=' && !(/\s/.test(bibtex[pos]))) {
        name += bibtex[pos]
        pos++
      }
      name = name.trim().toLowerCase()
      skipWhitespace()
      if (bibtex[pos] === '=') pos++
      const value = readValue()
      strings[name] = value
      skipWhitespace()
      if (bibtex[pos] === close) pos++
      continue
    }

    // Regular entry
    const { key, fields } = readEntryBody(delimiter)
    entries.push({ type: entryType, key, fields })
  }

  return { entries, strings }
}

// ── BibTeX name parsing ─────────────────────────────────────────────────────

/**
 * Parse a BibTeX name string into CSL name objects.
 * Handles "Last, First" and "First Last" formats.
 * Corporate authors in double braces: {World Health Organization}
 */
function parseNames(nameStr) {
  if (!nameStr) return []

  // Split on " and " (case-insensitive, respecting braces)
  const nameList = splitOnAnd(nameStr)

  return nameList.map(name => {
    name = name.trim()
    if (!name) return null

    // Corporate author: starts and ends with braces
    if (name.startsWith('{') && name.endsWith('}')) {
      return { literal: convertLatex(name.slice(1, -1)) }
    }

    // Convert LaTeX in the name
    name = convertLatex(name)

    // Split on commas (respecting braces)
    const parts = splitRespectingBraces(name, ',').map(s => s.trim())

    if (parts.length >= 3) {
      // "von Last, Jr., First"
      const { particle, family } = extractParticle(parts[0])
      return clean({
        family,
        given: parts[2],
        suffix: parts[1],
        'non-dropping-particle': particle,
      })
    } else if (parts.length === 2) {
      // "von Last, First"
      const { particle, family } = extractParticle(parts[0])
      return clean({
        family,
        given: parts[1],
        'non-dropping-particle': particle,
      })
    } else {
      // "First von Last" format
      return parseFirstLast(name)
    }
  }).filter(Boolean)
}

function splitOnAnd(str) {
  const parts = []
  let depth = 0
  let current = ''

  for (let i = 0; i < str.length; i++) {
    if (str[i] === '{') depth++
    else if (str[i] === '}') depth--

    if (depth === 0 && str.slice(i, i + 5).toLowerCase() === ' and ') {
      parts.push(current)
      current = ''
      i += 4
      continue
    }
    current += str[i]
  }
  parts.push(current)
  return parts
}

function splitRespectingBraces(str, sep) {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of str) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    if (ch === sep && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts
}

function extractParticle(str) {
  const words = str.trim().split(/\s+/)
  if (words.length <= 1) return { particle: null, family: str.trim() }

  // Find where particle (lowercase) ends and family (uppercase) starts
  let particleEnd = 0
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i][0] && words[i][0] === words[i][0].toLowerCase() && /[a-z]/.test(words[i][0])) {
      particleEnd = i + 1
    } else {
      break
    }
  }

  if (particleEnd === 0) {
    return { particle: null, family: str.trim() }
  }
  return {
    particle: words.slice(0, particleEnd).join(' '),
    family: words.slice(particleEnd).join(' '),
  }
}

function parseFirstLast(name) {
  const words = name.trim().split(/\s+/)
  if (words.length === 1) return { family: words[0] }

  // Find the first lowercase word — that starts the "von" particle
  // Everything before it is "First", everything from there to the last uppercase is "von Last"
  let vonStart = -1
  for (let i = 1; i < words.length - 1; i++) {
    if (words[i][0] && words[i][0] === words[i][0].toLowerCase() && /[a-z]/.test(words[i][0])) {
      vonStart = i
      break
    }
  }

  if (vonStart === -1) {
    // No particle: "First Middle Last"
    return {
      given: words.slice(0, -1).join(' '),
      family: words[words.length - 1],
    }
  }

  // Find where family starts (last uppercase word sequence)
  let familyStart = words.length - 1
  for (let i = words.length - 2; i >= vonStart; i--) {
    if (words[i][0] && words[i][0] === words[i][0].toUpperCase()) {
      break
    }
    familyStart = i
  }

  const given = words.slice(0, vonStart).join(' ') || undefined
  const particle = words.slice(vonStart, familyStart).join(' ') || undefined
  const family = words.slice(familyStart).join(' ')

  return clean({
    given,
    family,
    'non-dropping-particle': particle,
  })
}

function clean(obj) {
  const result = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v != null && v !== '') result[k] = v
  }
  return result
}

// ── BibTeX → CSL-JSON field mapping ─────────────────────────────────────────

/**
 * A biblatex date (date, urldate, origdate, eventdate) as a CSL-JSON date, read as Biber reads it:
 * ISO 8601-2, with what EDTF adds. Null when it is not one, as Biber ignores it.
 *
 *   2024, 2024-05, 2024-05-12   a date, a time after it left out ("2024-05-12T09:12:33Z")
 *   2020/2021                   a range
 *   1988/.., 1988/              a range with no end, "1988–": an end year 0, core's open range
 *   ../1988, /1988              a range with no start: its end alone (CSL-JSON has no such range)
 *   1034~, 1565?, 1565%         approximate or uncertain: circa, as citeproc-js reads "1565?"
 *   2003-21 … 2003-24           a season, spring to winter: CSL's month 13 to 16; a hemisphere's
 *                               (25 to 32) the same; a quarter and the like (33 to 41), the year
 *   199X, 19XX                  a decade, a century: the range 1990/1999, 1900/1999; 1999-XX and
 *                               1999-01-XX, the parts given
 *   -0043, 0000, Y17000002      ISO 8601's years are astronomical, with a year 0 (1 BC), and
 *                               CSL-JSON's have none: -0043 is 44 BC, -44, as biblatex prints it.
 *                               A Y comes before a year of more than four digits
 *
 * A month or a day out of its range makes it no date, as in Biber; one of a single digit is read.
 */
function parseIsoDate(str) {
  const text = String(str).trim()
  const sides = text.replace(/[?~%]/g, '').split('/').map((s) => s.trim())
  if (sides.length > 2) return null
  const [start, end] = sides.map((s) => (s === '' || s === '..' ? 'open' : isoSide(s)))
  if (!start || (sides.length > 1 && !end)) return null
  let parts
  if (start === 'open') {
    if (!end || end === 'open') return null
    parts = [end.to]
  } else if (end === 'open') {
    parts = [start.from, [0]]
  } else if (end) {
    parts = [start.from, end.to]
  } else {
    parts = start.from === start.to ? [start.from] : [start.from, start.to]
  }
  const date = { 'date-parts': parts }
  if (/[?~%]/.test(text)) date.circa = true
  return date
}

// One side of a biblatex date: its first and last date-parts, the same but for a decade or a
// century written with X's ("199X"), or null when it is not a date
function isoSide(s) {
  const m = /^(Y-?\d+|-?[\dX]{1,4})(?:-(\d\d?|XX)(?:-(\d\d?|XX))?)?(?:T.*|\s+\d\d?:\d\d.*)?$/.exec(s)
  if (!m) return null
  const [, y, month, day] = m
  // An astronomical year as CSL-JSON's: 0 is 1 BC
  const year = (v) => {
    const n = parseInt(v.replace(/^Y/, ''), 10)
    return n > 0 ? n : n - 1
  }
  if (y.includes('X')) {
    if (!/^\d+X+$/.test(y) || y.length !== 4) return null
    return { from: [year(y.replace(/X/g, '0'))], to: [year(y.replace(/X/g, '9'))] }
  }
  const parts = [year(y)]
  const side = { from: parts, to: parts }
  if (month == null || month === 'XX') return side
  let mo = parseInt(month, 10)
  if (mo >= 33 && mo <= 41) return day == null ? side : null
  if (mo >= 21 && mo <= 32) mo = 13 + ((mo - 21) % 4)
  else if (!(mo >= 1 && mo <= 12)) return null
  parts.push(mo)
  if (day == null || day === 'XX') return side
  const d = parseInt(day, 10)
  if (mo > 12 || !(d >= 1 && d <= 31)) return null
  parts.push(d)
  return side
}

function convertToCSL(entry) {
  const { type, key, fields } = entry
  const item = {
    id: key,
    type: TYPE_MAP[type] || 'article',
  }

  // Genre for thesis types
  if (type === 'phdthesis') item.genre = 'PhD thesis'
  else if (type === 'mastersthesis') item.genre = "Master's thesis"

  // Names
  if (fields.author) item.author = parseNames(fields.author)
  if (fields.editor) item.editor = parseNames(fields.editor)
  if (fields.translator) item.translator = parseNames(fields.translator)

  // Title
  if (fields.title) item.title = convertLatex(fields.title)

  // Short title (shorttitle, as Zotero and biblatex write it)
  if (fields.shorttitle) item['title-short'] = convertLatex(fields.shorttitle)

  // Container title depends on entry type: a journal (biblatex's journaltitle) or a book title;
  // biblatex's shortjournal is its abbreviation
  const journal = fields.journal || fields.journaltitle
  if (journal) item['container-title'] = convertLatex(journal)
  else if (fields.booktitle) item['container-title'] = convertLatex(fields.booktitle)
  if (fields.shortjournal) item['container-title-short'] = convertLatex(fields.shortjournal)

  // Date: biblatex's date, as Biber reads it, over BibTeX's year and month. The month fills in a
  // date given as a year alone, as Biber has it: date = {2019} and month = jun is June 2019.
  // ⛔ The year and the month came first: year = {2019} and date = {2019-06-14} was 2019
  const date = fields.date != null ? parseIsoDate(fields.date) : null
  const year = fields.year ? parseInt(fields.year, 10) : null
  const month = fields.month != null ? parseMonth(fields.month) : null
  if (date) {
    const parts = date['date-parts']
    if (month && parts.length === 1 && parts[0].length === 1) parts[0].push(month)
    item.issued = date
  } else if (year) {
    const dateParts = [year]
    if (month) dateParts.push(month)
    item.issued = { 'date-parts': [dateParts] }
  }

  // biblatex's other dates, read as its date is: the access date (urldate, as Zotero writes it in
  // BibTeX too), the original's date and the event's. ⛔ origdate and eventdate were dropped
  for (const [field, variable] of [['urldate', 'accessed'], ['origdate', 'original-date'], ['eventdate', 'event-date']]) {
    const value = fields[field] != null ? parseIsoDate(fields[field]) : null
    if (value) item[variable] = value
  }

  // Simple string fields
  const stringFields = {
    volume: 'volume',
    number: 'issue',
    pages: 'page',
    doi: 'DOI',
    url: 'URL',
    isbn: 'ISBN',
    issn: 'ISSN',
    publisher: 'publisher',
    address: 'publisher-place',
    edition: 'edition',
    series: 'collection-title',
    note: 'note',
    abstract: 'abstract',
    keywords: 'keyword',
    chapter: 'chapter-number',
  }

  for (const [bibField, cslField] of Object.entries(stringFields)) {
    if (fields[bibField]) {
      let val = convertLatex(fields[bibField])
      // Normalize page ranges: -- → –
      if (cslField === 'page') val = val.replace(/--/g, '–')
      item[cslField] = val
    }
  }

  // The language the work is in, as a code: biblatex's langid where no language is given, as
  // Better BibTeX writes a Zotero item's
  const language = fields.language || fields.langid
  if (language) item.language = languageCode(convertLatex(language))

  // biblatex's location is BibTeX's address
  if (!item['publisher-place'] && fields.location) item['publisher-place'] = convertLatex(fields.location)

  // Publisher from school/institution for thesis/report
  if (!item.publisher) {
    if (fields.school) item.publisher = convertLatex(fields.school)
    else if (fields.institution) item.publisher = convertLatex(fields.institution)
  }

  // howpublished → URL if it looks like a URL
  if (fields.howpublished && !item.URL) {
    const hp = convertLatex(fields.howpublished)
    if (/^https?:\/\//i.test(hp)) item.URL = hp
  }

  // Preserve `$`-sigil fields verbatim — out-of-band metadata (e.g. `$uuid` for
  // content-sync identity), not CSL. Kept instead of dropped, and passed through
  // untouched (no LaTeX conversion) so a sync round-trip carries identity in the
  // file. The raw tokenizer already accepts `$`-prefixed field names.
  for (const [name, value] of Object.entries(fields)) {
    if (name.startsWith('$')) item[name] = value
  }

  return item
}

function parseMonth(val) {
  if (typeof val === 'number') return val
  const str = String(val).trim().toLowerCase()
  // Direct month number
  const num = parseInt(str, 10)
  if (!isNaN(num) && num >= 1 && num <= 12) return num
  // 3-letter abbreviation
  return MONTH_MAP[str.slice(0, 3)] || null
}

// ── Public API ──────────────────────────────────────────────────────────────

export function parseBibtex(bibtex) {
  if (!bibtex || typeof bibtex !== 'string') return []
  const { entries } = parseRawEntries(bibtex)
  return entries.map(entry => convertToCSL(entry))
}
