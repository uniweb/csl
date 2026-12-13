import { getTerm, dayOrdinal } from './locale.js'

/**
 * Date formatting engine.
 *
 * Handles: localized and non-localized date forms, date-part formatting,
 * date ranges, seasons.
 *
 * @param {import('@citestyle/types').CslDate} date
 * @param {object} config - Style-specific config baked in by compiler
 * @param {Array<{name: string, form?: string, prefix?: string, suffix?: string, rangeDelimiter?: string, stripPeriods?: boolean}>} [config.dateParts]
 *   - Date parts to render, in order
 * @param {object} [config.monthTerms] - Locale month terms { '1': 'January', ... }
 * @param {object} [config.seasonTerms] - Locale season terms { '1': 'Spring', ... }
 * @param {string} [config.delimiter] - Between the rendered parts (a localized date format's own)
 * @param {object} [config.locale] - A resolved locale (see `localize`): short month names and day
 *   ordinals are its terms. Without one (a style compiled before format-time locales), a short
 *   month is the long name's first three letters and a day ordinal is English, as such styles
 *   rendered them.
 * @param {{ s?: string, only?: boolean }} [yearSuffix] - A cite's or an entry's year suffix, when
 *   the style renders none: it follows the year, after a range's last year ("2020a",
 *   "2019–2020a"), and `s` is then emptied, so a later date in the cite has none (CSL). With
 *   `only`, a cite collapsed to its year suffix ("2020a, b"), the date renders the suffix alone, or
 *   nothing when the style renders it, and `only` is then cleared.
 * @returns {string} Formatted date string
 */
export function formatDate(date, config = {}, yearSuffix) {
  if (!date) return ''

  // Handle literal dates
  if (date.literal) return date.literal

  const parts = date['date-parts']
  if (!parts || !parts.length || !parts[0].length) return ''

  const {
    dateParts = [{ name: 'year' }],
    monthTerms = DEFAULT_MONTHS,
    seasonTerms = DEFAULT_SEASONS,
    delimiter = '',
    locale,
  } = config

  if (yearSuffix?.only && parts[0][0] != null && dateParts.some((p) => p.name === 'year')) {
    const s = yearSuffix.s || ''
    yearSuffix.only = false
    yearSuffix.s = ''
    return s
  }

  // A month or a day is a number: one that is not, or is 0, is none, as citeproc-js reads it.
  // ⛔ "00/00/2000" for the date-parts ["2000", "", ""]
  const dp = parts[0]
  const year = dp[0]
  const month = number(dp[1])
  const day = number(dp[2])

  // Check for date range (two date-parts arrays)
  const hasRange = parts.length > 1 && parts[1].length > 0
  const dp2 = hasRange ? parts[1] : []
  const year2 = dp2[0]
  const month2 = number(dp2[1])
  const day2 = number(dp2[2])

  const terms = { monthTerms, seasonTerms, locale }
  const start = { year, month, day, date }
  const end = hasRange && { year: year2, month: month2, day: day2, date }

  // A range splits at the largest part that differs, of those the style renders and both dates
  // have: it and the parts below it render for each date, around its range delimiter, and the
  // parts above it once (CSL "Date Ranges"): "3–9 May 2000", "3 May–9 June 2000", "3 May 1999–9
  // June 2000". The first date's last part has no suffix there, the second's first part no prefix.
  // An end year 0 is an open range, "1987–". ⛔ Each part was a range of its own: "3–23
  // August–October 1987–2003" for "3 August 1987–23 October 2003"
  const both = end ? DATE_PARTS.filter((p) => dateParts.some((c) => c.name === p) && start[p] != null && end[p] != null && end[p] !== '') : []
  const at = both.findIndex((p) => start[p] != end[p])
  const ranged = at < 0 ? [] : both.slice(at)
  const withSuffix = (cfg, val) => {
    if (yearSuffix?.s && cfg.name === 'year') {
      val += yearSuffix.s
      yearSuffix.s = ''
    }
    return val
  }

  const items = []
  let run
  for (const cfg of dateParts) {
    const val = formatDatePart(cfg, start, terms)
    if (val === '') continue
    if (!ranged.includes(cfg.name)) {
      items.push((cfg.prefix || '') + withSuffix(cfg, val) + (cfg.suffix || ''))
      continue
    }
    if (!run) items.push(run = { start: [], end: [] })
    run.start.push([cfg, val])
    const val2 = +end.year ? formatDatePart(cfg, end, terms) : ''
    if (val2) run.end.push([cfg, val2])
  }
  if (run) {
    const last = run.start.length - 1
    const from = run.start.map(([cfg, val], i) => (cfg.prefix || '') + val + (i < last ? cfg.suffix || '' : ''))
    const to = run.end.map(([cfg, val], i) => (i ? cfg.prefix || '' : '') + withSuffix(cfg, val) + (cfg.suffix || ''))
    const rangeDelim = dateParts.find((p) => p.name === ranged[0]).rangeDelimiter || '\u2013'
    items[items.indexOf(run)] = from.join(delimiter) + rangeDelim + to.join(delimiter)
  }
  return items.join(delimiter)
}

const DATE_PARTS = ['year', 'month', 'day']

function number(v) {
  return parseInt(v, 10) || undefined
}

/**
 * Format a single date part.
 */
function formatDatePart(cfg, vals, terms) {
  const { name, form } = cfg
  const { year, month, day, date } = vals

  if (name === 'year') {
    if (year == null) return ''
    // A negative year takes the "bc" term, and a positive one of fewer than four digits the "ad"
    // term (CSL "AD and BC"): "2500 BC", "79 AD". ⛔ "-2500", "79"
    const n = parseInt(year, 10)
    if (n < 0 || (n > 0 && n < 1000)) {
      const era = n < 0 ? 'bc' : 'ad'
      return Math.abs(n) + (terms.locale ? getTerm(terms.locale, era) : era === 'bc' ? ' BC' : ' AD')
    }
    const y = String(year)
    return form === 'short' ? y.slice(-2) : y
  }

  if (name === 'month') {
    // A season: a month from 13 to 24, as citeproc-js reads it (13 to 16 are Spring to Winter, and
    // again 17 to 20 and 21 to 24), in words; or, with no month, the date's season, a term from 1 to
    // 4 or as written. ⛔ No season for a month, and the date's season before its month
    if (month > 12) {
      return month > 24 || form === 'numeric' || form === 'numeric-leading-zeros' ? '' : terms.seasonTerms[(month - 13) % 4 + 1] || ''
    }
    if (month == null) {
      const season = date && date.season
      return !season ? '' : /^[1-4]$/.test(season) ? terms.seasonTerms[season] || '' : String(season)
    }
    if (month < 1) return ''
    if (form === 'numeric') return String(month)
    if (form === 'numeric-leading-zeros') return String(month).padStart(2, '0')
    let word
    if (form === 'short') {
      word = terms.locale
        ? getTerm(terms.locale, 'month-' + String(month).padStart(2, '0') + ':short')
        : (terms.monthTerms[String(month)] || '').slice(0, 3)
    } else {
      // Default: long form
      word = terms.monthTerms[String(month)] || ''
    }
    return cfg.stripPeriods ? word.replace(/\./g, '') : word
  }

  if (name === 'day') {
    if (day == null) return ''
    if (form === 'numeric-leading-zeros') return String(day).padStart(2, '0')
    if (form === 'ordinal') return terms.locale ? dayOrdinal(terms.locale, day, month) : ordinalDay(day)
    return String(day)
  }

  return ''
}

function ordinalDay(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const DEFAULT_MONTHS = {
  '1': 'January', '2': 'February', '3': 'March', '4': 'April',
  '5': 'May', '6': 'June', '7': 'July', '8': 'August',
  '9': 'September', '10': 'October', '11': 'November', '12': 'December',
}

const DEFAULT_SEASONS = {
  '1': 'Spring', '2': 'Summer', '3': 'Autumn', '4': 'Winter',
}
