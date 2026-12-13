/**
 * A citation label (CSL's citation-label variable), for an item whose data has none.
 *
 * CSL 1.0.2: "label identifying the item in in-text citations of label styles (e.g. 'Ferr78'). May
 * be assigned by the CSL processor based on item metadata." DIN 1505-2 alphanumeric cites
 * "[Smi20]" and sorts its bibliography by it.
 */

import { readDate } from './dates.js'

// The name variables a label takes its names from, the first the item has, in citeproc-js's order
const NAME_VARIABLES = ['author', 'chair', 'collection-editor', 'compiler', 'composer', 'container-author', 'contributor',
  'curator', 'director', 'editor', 'editor-translator', 'editorial-director', 'executive-producer', 'guest', 'host',
  'illustrator', 'interviewer', 'narrator', 'organizer', 'original-author', 'performer', 'producer', 'recipient',
  'reviewed-author', 'script-writer', 'series-creator', 'translator', 'commenter']

// The letters of each name, by how many names there are: one name, four; two, two each; three, two,
// one and one; four or more, one each of the first four (citeproc-js's "Aaaa00:AaAa00:AaAA00:AAAA00")
const LETTERS = [[4], [2, 2], [2, 1, 1], [1, 1, 1, 1]]

// What a name's letters are taken from: Latin, Greek, Cyrillic, Hebrew, Arabic and Thai letters
// (citeproc-js's ROMANESQUE_NOT_REGEXP)
const NOT_LETTER = /[^a-zA-Z\u0e01-\u0e5b\u00c0-\u017f\u0370-\u03ff\u0400-\u052f\u0590-\u05d4\u05d6-\u05ff\u1f00-\u1fff\u0600-\u06ff\u200c\u200d\u200e\u0218\u0219\u021a\u021b\u202a-\u202e]/g

// The words a title's label leaves out (citeproc-js's SKIP_WORDS, the one-word ones), each between
// spaces. A string, not a Set built when the module loads, so that a bundler leaves the module out
// of a style that makes no labels
const SKIP_WORDS = ' about above across afore after against al along alongside amid amidst among amongst anenst ' +
  'apropos apud around as aside astride at athwart atop barring before behind below beneath beside besides between beyond ' +
  'but by circa despite down during et except for forenenst from given in inside into lest like modulo near next ' +
  'notwithstanding of off on onto out over per plus pro qua sans since than through thru throughout thruout till to ' +
  "toward towards under underneath until unto up upon versus vs. v. vs v via vis-\u00e0-vis with within without or yet so " +
  "and nor a an the de d' von van c ca "

/** Its first letter in capitals, the others in lowercase */
const capitalize = (str) => str.slice(0, 1).toUpperCase() + str.slice(1).toLowerCase()

/**
 * An item's citation label, as citeproc-js makes one: letters of its first names' family names,
 * without a particle or an article before them, and the last two digits of its year. "Smit20" for
 * Smith (2020), "SmJo20" for Smith and Jones, "SmJB20" for three names, "SJBL20" for four or more.
 * An item with no names takes four letters of its title, without the words of SKIP_WORDS, and one
 * with no year "00". The style puts the item's year suffix after it.
 *
 * @param {object} item - a CSL-JSON item
 * @returns {string}
 */
export function citationLabel(item) {
  let label = ''
  const variable = NAME_VARIABLES.find((v) => Array.isArray(item[v]) && item[v].length)
  if (variable) {
    const names = item[variable]
    const letters = LETTERS[Math.min(names.length, LETTERS.length) - 1]
    for (let i = 0; i < Math.min(names.length, letters.length); i++) {
      const { family, literal } = names[i]
      const name = (family ? family.replace(/^[ '\u2019a-z]+\s+/, '') : literal || '')
        .replace(/^(?:a|the|an)\s+/i, '').replace(NOT_LETTER, '')
      if (!name) break
      label += capitalize(name.slice(0, letters[i]))
    }
  }
  if (!label && typeof item.title === 'string') {
    label = capitalize(item.title.split(/\s+/).filter((word) => !SKIP_WORDS.includes(` ${word} `)).join('').slice(0, LETTERS[0][0]))
  }
  const year = readDate(item.issued)?.['date-parts']?.[0]?.[0]
  return label + String(year ?? '0000').slice(-2)
}
