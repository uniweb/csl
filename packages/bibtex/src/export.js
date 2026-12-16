/**
 * Serialize CSL-JSON items as a BibTeX string.
 *
 * Produces clean, readable BibTeX with proper field ordering,
 * en-dash page ranges, and name formatting.
 *
 * @param {object[]} items - CSL-JSON items
 * @returns {string} BibTeX source
 */

// ── CSL type → BibTeX entry type mapping ────────────────────────────────────

const REVERSE_TYPE_MAP = {
  'article-journal': 'article',
  'article-magazine': 'article',
  'article-newspaper': 'article',
  'article': 'misc',
  'book': 'book',
  'chapter': 'incollection',
  'manuscript': 'unpublished',
  'pamphlet': 'booklet',
  'paper-conference': 'inproceedings',
  'report': 'techreport',
  'thesis': 'phdthesis',
  'webpage': 'misc',
  'motion_picture': 'misc',
  'graphic': 'misc',
  'song': 'misc',
  'software': 'misc',
  'dataset': 'misc',
  'patent': 'misc',
  'bill': 'misc',
  'legislation': 'misc',
  'legal_case': 'misc',
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// ── Name serialization ──────────────────────────────────────────────────────

function serializeName(name) {
  if (name.literal) return `{${name.literal}}`

  const parts = []
  // "von Last, Jr., First" format
  const particle = name['non-dropping-particle'] || name['dropping-particle'] || ''
  const family = (particle ? particle + ' ' : '') + (name.family || '')

  if (name.suffix) {
    // Last, Jr., First
    parts.push(family)
    parts.push(name.suffix)
    if (name.given) parts.push(name.given)
    return parts.join(', ')
  }

  if (name.given) {
    return `${family}, ${name.given}`
  }

  return family
}

function serializeNames(names) {
  if (!names || !names.length) return null
  return names.map(serializeName).join(' and ')
}

// ── Field value escaping ────────────────────────────────────────────────────

function escapeValue(str) {
  if (str == null) return null
  return String(str)
}

function wrapBraces(str) {
  return `{${str}}`
}

// ── Dates ───────────────────────────────────────────────────────────────────

/**
 * A CSL-JSON date as biblatex writes one, ISO 8601-2 as parseBibtex reads it: "2019-06-14", a range
 * "2020/2021", one with no end "1988/..", "~" after an approximate date, a season as EDTF's 21 to
 * 24, and a year before 1 AD in ISO 8601's astronomical years (44 BC is -0043). Null for a date
 * with no date-parts: a literal or a raw date.
 *
 * @param {object} [date] - CSL-JSON date
 * @returns {string|null}
 */
function isoDate(date) {
  const parts = date?.['date-parts']
  if (!parts?.[0]?.[0]) return null
  const circa = date.circa ? '~' : ''
  const side = (dp) => {
    const [y, m, d] = dp.map((p) => parseInt(p, 10))
    if (!y) return '..'
    const year = y < 0 ? y + 1 : y
    let iso = Math.abs(year) > 9999 ? `Y${year}` : (year < 0 ? '-' : '') + String(Math.abs(year)).padStart(4, '0')
    if (m >= 13 && m <= 24) iso += `-${21 + ((m - 13) % 4)}`
    else if (m >= 1 && m <= 12) {
      iso += `-${String(m).padStart(2, '0')}`
      if (d >= 1 && d <= 31) iso += `-${String(d).padStart(2, '0')}`
    }
    return iso + circa
  }
  return parts.slice(0, 2).map(side).join('/')
}

// ── Generate citation key ───────────────────────────────────────────────────

function generateKey(item) {
  if (item.id && typeof item.id === 'string' && !/\s/.test(item.id)) return item.id

  let key = ''
  if (item.author && item.author.length) {
    const first = item.author[0]
    key += (first.family || first.literal || 'unknown').replace(/\s+/g, '')
  }

  const year = item.issued?.['date-parts']?.[0]?.[0]
  if (year) key += year
  return key || 'item'
}

// ── Public API ──────────────────────────────────────────────────────────────

export function exportBibtex(items) {
  if (!items || !items.length) return ''

  return items.map(item => {
    let entryType = REVERSE_TYPE_MAP[item.type] || 'misc'

    // Refine thesis type
    if (item.type === 'thesis' && item.genre) {
      const genre = item.genre.toLowerCase()
      if (genre.includes('master')) entryType = 'mastersthesis'
      else entryType = 'phdthesis'
    }

    const key = generateKey(item)
    const fields = []

    // Preserve `$`-sigil fields verbatim (out-of-band metadata — e.g. `$uuid` for
    // content-sync identity — not CSL). Emitted first so a pristine entry gains a
    // stable leading field and a parse↔export cycle is idempotent.
    for (const k of Object.keys(item)) {
      if (k.startsWith('$') && item[k] != null) fields.push([k, wrapBraces(String(item[k]))])
    }

    // Names
    if (item.author) {
      const val = serializeNames(item.author)
      if (val) fields.push(['author', wrapBraces(val)])
    }
    if (item.editor) {
      const val = serializeNames(item.editor)
      if (val) fields.push(['editor', wrapBraces(val)])
    }

    // Title, and its short form
    if (item.title) fields.push(['title', wrapBraces(escapeValue(item.title))])
    if (item['title-short']) fields.push(['shorttitle', wrapBraces(escapeValue(item['title-short']))])

    // Container title → journal or booktitle; a journal's abbreviation → shortjournal
    if (item['container-title']) {
      const bibField = entryType === 'article' ? 'journal' : 'booktitle'
      fields.push([bibField, wrapBraces(escapeValue(item['container-title']))])
    }
    if (item['container-title-short'] && entryType === 'article') {
      fields.push(['shortjournal', wrapBraces(escapeValue(item['container-title-short']))])
    }

    // Date: BibTeX's year and month, and biblatex's date where it says more than they do (a day,
    // a range, circa, a season), which Biber reads over them: it comes back whole when parsed.
    // ⛔ The day was dropped
    const dateParts = item.issued?.['date-parts']?.[0]
    if (dateParts) {
      if (dateParts[0]) fields.push(['year', wrapBraces(String(dateParts[0]))])
      if (dateParts[1] && dateParts[1] >= 1 && dateParts[1] <= 12) {
        fields.push(['month', MONTH_NAMES[dateParts[1] - 1]])
      }
      const iso = isoDate(item.issued)
      if (iso && !/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(iso)) fields.push(['date', wrapBraces(iso)])
    }

    // biblatex's other dates, as it writes them: the access date (urldate), the original's date
    // (origdate) and the event's (eventdate)
    for (const [variable, field] of [['accessed', 'urldate'], ['original-date', 'origdate'], ['event-date', 'eventdate']]) {
      const iso = isoDate(item[variable])
      if (iso) fields.push([field, wrapBraces(iso)])
    }

    // Simple fields
    const simpleFields = [
      ['volume', 'volume'],
      ['issue', 'number'],
      ['page', 'pages'],
      ['DOI', 'doi'],
      ['URL', 'url'],
      ['ISBN', 'isbn'],
      ['ISSN', 'issn'],
      ['publisher', 'publisher'],
      ['publisher-place', 'address'],
      ['edition', 'edition'],
      ['collection-title', 'series'],
      ['note', 'note'],
      ['abstract', 'abstract'],
      ['keyword', 'keywords'],
      ['language', 'language'],
      ['chapter-number', 'chapter'],
    ]

    for (const [cslField, bibField] of simpleFields) {
      if (item[cslField]) {
        let val = String(item[cslField])
        // Normalize page ranges: – → --
        if (bibField === 'pages') val = val.replace(/–/g, '--')
        fields.push([bibField, wrapBraces(val)])
      }
    }

    // Publisher from school/institution
    if (!item.publisher && entryType === 'phdthesis' || entryType === 'mastersthesis') {
      // Already handled above via publisher
    }

    // Genre for thesis
    if (item.genre && entryType !== 'phdthesis' && entryType !== 'mastersthesis') {
      fields.push(['type', wrapBraces(escapeValue(item.genre))])
    }

    // Format output
    const fieldStr = fields.map(([k, v]) => `  ${k} = ${v}`).join(',\n')
    return `@${entryType}{${key},\n${fieldStr}\n}`
  }).join('\n\n') + '\n'
}
