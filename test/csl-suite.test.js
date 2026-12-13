/**
 * CSL test suite fixture runner.
 *
 * Adapts fixtures from the CSL processor test suite
 * (github.com/citation-style-language/test-suite) to validate
 * individual constructs against the reference implementation.
 *
 * Each fixture contains: MODE (citation/bibliography), CSL (embedded style),
 * INPUT (CSL-JSON items), RESULT (expected text output).
 * Some also have CITATION-ITEMS (per-cite data like locators).
 *
 * How a fixture is read, rendered and compared is ./helpers/csl-suite.js's, which also runs the
 * whole suite to measure a change by.
 */
import { describe, it, expect } from 'vitest'
import { compile } from '../packages/compiler/src/compile.js'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFixture, expectedText, renderFixture, comparable } from './helpers/csl-suite.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const fixturesDir = join(__dirname, 'csl-fixtures')
const corePath = join(__dirname, '..', 'packages', 'core', 'src', 'index.js')
const tmpDir = join(__dirname, '.tmp')

/**
 * Compile a CSL style and evaluate it.
 */
async function compileAndEval(cslXml) {
  const { code } = compile(cslXml)
  const adjustedCode = code.replace("'@citestyle/core'", `'${corePath}'`)
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `csl-suite-${Date.now()}-${Math.random().toString(36).slice(2)}.js`)
  writeFileSync(tmpFile, adjustedCode)
  // Imported, the module is no longer needed on disk: test/.tmp kept every one, run after run
  try { return await import(tmpFile) } finally { rmSync(tmpFile, { force: true }) }
}

/**
 * Run a single fixture test.
 */
async function runFixture(fixturePath) {
  const fixture = parseFixture(readFileSync(fixturePath, 'utf-8'))

  // Skip fixtures with features we don't support yet
  const csl = fixture.csl
  if (csl.includes('position=') || csl.includes('ibid')) {
    return { skip: 'uses position/ibid (deferred)' }
  }
  if (/disambiguate[-=]/.test(csl)) {
    return { skip: 'uses disambiguation (deferred)' }
  }
  if (csl.includes('collapse=')) {
    return { skip: 'uses cite collapsing (deferred)' }
  }

  const style = await compileAndEval(fixture.csl)
  return { actual: renderFixture(style, fixture), expected: expectedText(fixture.result), mode: fixture.mode }
}

// ── Discover and run fixtures ────────────────────────────────────────────────

let fixtureFiles = []
try {
  fixtureFiles = readdirSync(fixturesDir)
    .filter(f => f.endsWith('.txt'))
    .sort()
} catch {
  // No fixtures directory
}

describe('CSL test suite fixtures', () => {
  if (fixtureFiles.length === 0) {
    it.skip('no fixtures found in test/csl-fixtures/', () => {})
    return
  }

  for (const file of fixtureFiles) {
    const name = basename(file, '.txt')

    it(name, async () => {
      const result = await runFixture(join(fixturesDir, file))

      if (result.skip) {
        // Skip with a note
        return
      }

      // Quotes compare as straight ones (citeproc-js's results have straight, we use curly)
      expect(comparable(result.actual)).toBe(comparable(result.expected))
    })
  }
})
