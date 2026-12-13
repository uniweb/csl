#!/usr/bin/env node

/**
 * The CSL processor test suite (github.com/citation-style-language/test-suite): how a fixture is
 * read, rendered and compared, for test/csl-suite.test.js and the fixtures it carries; and, run as
 * a script, the whole suite, to measure a change by.
 *
 * A fixture's style is compiled and its items formatted in its mode: a bibliography, its sorted
 * entries' text, one to a line; a citation, its CITATION-ITEMS, one cite cluster to a line, or all
 * its items in one. That text is compared with the fixture's RESULT, HTML aside, and curly quotes
 * taken as straight ones.
 *
 * test/csl-fixtures holds the fixtures the tests hold the compiler to. The whole suite measures a
 * change: run it before and after, and say in the commit which fixtures moved.
 *
 *   node test/helpers/csl-suite.js                        # the count
 *   node test/helpers/csl-suite.js --save before.json     # and each fixture's result
 *   node test/helpers/csl-suite.js --compare before.json  # what moved since
 *   node test/helpers/csl-suite.js --root <repo> …        # another checkout's compiler and core
 *
 * The suite is fetched once, at SUITE_COMMIT, into test/.csl-test-suite (which git ignores).
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TEST_DIR = join(__dirname, '..')
const SUITE_REPO = 'https://github.com/citation-style-language/test-suite.git'
const SUITE_COMMIT = '6eefc5b07c6969ab8999e48542acbcc131cba864'
const SUITE_DIR = join(TEST_DIR, '.csl-test-suite')

/**
 * A fixture's sections: MODE, RESULT, CSL, INPUT and CITATION-ITEMS (fixtures mark them with two
 * to five equals signs).
 *
 * @param {string} text
 */
export function parseFixture(text) {
  const sections = {}
  const sectionRegex = />>={2,5} ([\w-]+) ={2,5}>>(.+?)<<={2,5} \1 ={2,5}<</gs
  let match
  while ((match = sectionRegex.exec(text)) !== null) {
    sections[match[1]] = match[2].trim()
  }
  return {
    mode: sections.MODE || 'citation',
    result: sections.RESULT || '',
    csl: sections.CSL || '',
    input: sections.INPUT ? JSON.parse(sections.INPUT) : [],
    citationItems: sections['CITATION-ITEMS'] ? JSON.parse(sections['CITATION-ITEMS']) : null,
  }
}

/**
 * A fixture's RESULT as text: citeproc-js's HTML wrappers and formatting tags dropped, its entities
 * decoded, one bibliography entry to a line.
 *
 * An entry's display divs (CSL's display, and second-field-align's left margin and right-inline)
 * are set as the text output sets them: a block, a left margin and an indent each on a line of its
 * own, an indent's four spaces in, and a right-inline after the left margin, apart by a space.
 *
 * @param {string} result
 */
export function expectedText(result) {
  return result
    .replace(/\s*<div class="csl-(block|left-margin|right-inline|indent)">\s*([\s\S]*?)\s*<\/div>\s*/g, (m, kind, body, at, s) => {
      const afterMargin = kind === 'right-inline' && /<div class="csl-left-margin">(?:(?!<div)[\s\S])*<\/div>\s*$/.test(s.slice(0, at + m.indexOf('<')))
      return (afterMargin ? '' : '\n') + (kind === 'indent' ? '\u0001' : '') + body + (kind === 'left-margin' ? ' ' : '\n')
    })
    .replace(/<div class="csl-bib-body">\s*/g, '')
    .replace(/\s*<\/div>\s*$/g, '')
    .replace(/<div class="csl-entry">/g, '')
    .replace(/<\/div>/g, '\n')
    .replace(/<\/?i>/g, '')
    .replace(/<\/?b>/g, '')
    // A superscript and a subscript are formatting too, as italics and bold are: their HTML is the
    // compiled style's to get right (core's toHtml), the text is compared
    .replace(/<\/?su[pb]>/g, '')
    .replace(/<\/?span[^>]*>/g, '')
    .replace(/&#38;/g, '&')
    .replace(/&#60;/g, '<')
    .replace(/&#62;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\n+/g, '\n')
    .replace(/^\n|\n$/g, '')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
    .replace(/\u0001/g, '    ')
}

/**
 * A compiled style's text for a fixture, in the fixture's mode.
 *
 * @param {object} style - the compiled module
 * @param {ReturnType<typeof parseFixture>} fixture
 */
export function renderFixture(style, fixture) {
  const { input } = fixture
  if (fixture.mode === 'bibliography') {
    const items = style.bibliographySort ? [...input].sort(style.bibliographySort) : input
    return items.map((item) => style.bibliography(item).text).join('\n')
  }
  if (fixture.citationItems) {
    // CITATION-ITEMS: one array of cites per citation
    const byId = new Map(input.map((item) => [item.id, item]))
    return fixture.citationItems.map((cites) => style.citation(cites.map((cite) => {
      const c = { item: byId.get(cite.id) || input[0] }
      for (const key of ['locator', 'label', 'prefix', 'suffix']) if (cite[key] != null) c[key] = cite[key]
      return c
    })).text).join('\n')
  }
  // Every item, one to an id, the last with it, as citeproc-js's runner registers them
  // (number_PlainHyphenOrEnDashAlwaysPlural has two ITEM-4s)
  return style.citation([...new Map(input.map((item) => [item.id, item])).values()].map((item) => ({ item }))).text
}

/** Text as compared: citeproc-js's results have straight quotes where a style's locale has curly ones. */
export function comparable(text) {
  return text.replace(/[\u201c\u201d\u201e\u201f]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'")
}

/** Fetch the suite at SUITE_COMMIT, unless it's there. @returns {string} the fixtures' directory */
function fetchSuite() {
  const git = (...args) => execFileSync('git', ['-C', SUITE_DIR, ...args], { encoding: 'utf8' }).trim()
  if (existsSync(join(SUITE_DIR, '.git'))) {
    if (git('rev-parse', 'HEAD') !== SUITE_COMMIT) {
      git('fetch', '-q', '--depth', '1', SUITE_REPO, SUITE_COMMIT)
      git('checkout', '-q', '--detach', 'FETCH_HEAD')
    }
  } else {
    mkdirSync(SUITE_DIR, { recursive: true })
    git('init', '-q')
    git('fetch', '-q', '--depth', '1', SUITE_REPO, SUITE_COMMIT)
    git('checkout', '-q', '--detach', 'FETCH_HEAD')
  }
  return join(SUITE_DIR, 'processor-tests', 'humans')
}

/**
 * Every fixture of the suite, with a repository's compiler and core.
 *
 * @param {string} [root] - the repository (this one)
 * @returns {Promise<Record<string, { pass: boolean, actual?: string, expected?: string, error?: string }>>}
 */
export async function runSuite(root = join(TEST_DIR, '..')) {
  const dir = fetchSuite()
  const { compile } = await import(pathToFileURL(join(root, 'packages/compiler/src/compile.js')).href)
  const coreUrl = pathToFileURL(join(root, 'packages/core/src/index.js')).href
  const tmp = join(TEST_DIR, '.tmp', `csl-suite-${process.pid}-${Date.now()}`)
  mkdirSync(tmp, { recursive: true })
  const results = {}
  try {
    let n = 0
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.txt')).sort()) {
      const name = file.replace(/\.txt$/, '')
      let expected
      try {
        const fixture = parseFixture(readFileSync(join(dir, file), 'utf8'))
        expected = expectedText(fixture.result)
        const module = join(tmp, `f${n++}.mjs`)
        writeFileSync(module, compile(fixture.csl).code.replace("'@citestyle/core'", `'${coreUrl}'`))
        const actual = renderFixture(await import(pathToFileURL(module).href), fixture)
        results[name] = { pass: comparable(actual) === comparable(expected), actual, expected }
      } catch (e) {
        results[name] = { pass: false, error: e.constructor.name + ': ' + e.message, expected }
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  return results
}

// Characters differing between two texts (Levenshtein), as compared
function distance(a, b) {
  a = comparable(a)
  b = comparable(b)
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return prev[b.length]
}

/** What moved between two runs, as a commit says it. @returns {string} */
export function compareRuns(before, now) {
  const names = Object.keys(now).sort()
  const count = (run) => Object.values(run).filter((r) => r.pass).length
  const passing = names.filter((n) => now[n].pass && !before[n]?.pass)
  const failing = names.filter((n) => !now[n].pass && before[n]?.pass)
  const closer = []
  const farther = []
  for (const n of names) {
    const b = before[n]
    const r = now[n]
    if (!b || b.pass || r.pass || (b.actual === r.actual && b.error === r.error)) continue
    const from = b.actual != null ? distance(b.actual, r.expected ?? '') : null
    const to = r.actual != null ? distance(r.actual, r.expected ?? '') : null
    const line = `${n} ${from ?? 'error'} -> ${to ?? 'error'}`
    if (from != null && to != null && to < from) closer.push(line)
    else farther.push(line)
  }
  const lines = [`${names.length} fixtures: ${count(before)} -> ${count(now)} pass`]
  lines.push(`Now passing (${passing.length})${passing.length ? ': ' + passing.join(', ') : ''}`)
  lines.push(`Newly failing (${failing.length})${failing.length ? ': ' + failing.join(', ') : ''}`)
  if (closer.length) lines.push(`Closer to the expected result (characters differing): ${closer.join(', ')}`)
  if (farther.length) lines.push(`Moved, not closer (characters differing): ${farther.join(', ')}`)
  return lines.join('\n')
}

// node test/helpers/csl-suite.js [--root <repo>] [--save <file>] [--compare <file>]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const option = (name) => (args.includes(name) ? resolve(args[args.indexOf(name) + 1]) : undefined)
  const results = await runSuite(option('--root'))
  const pass = Object.values(results).filter((r) => r.pass).length
  console.log(`${Object.keys(results).length} fixtures, ${pass} pass (CSL test suite ${SUITE_COMMIT.slice(0, 7)})`)
  const save = option('--save')
  if (save) writeFileSync(save, JSON.stringify(results) + '\n')
  const compare = option('--compare')
  if (compare) console.log(compareRuns(JSON.parse(readFileSync(compare, 'utf8')), results))
}
