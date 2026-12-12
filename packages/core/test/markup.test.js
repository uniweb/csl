import { describe, it, expect } from 'vitest'
import { readMarkup } from '../src/markup.js'
import { applyTextCase, stripNocaseSpans } from '../src/text.js'
import { stripFormatting, toHtml } from '../src/html.js'

// The tokens by name, to read the expectations
const I = ['', '']
const B = ['', '']
const SC = ['', '']
const SUP = ['', '']
const SUB = ['', '']
const ND = ['', '']
const NC = ['<span class="nocase">', '</span>']

// A CSL-JSON value's markup, as citeproc-js reads it and Zotero writes it.
// ⛔ It was text: "The <i>Homo sapiens</i> genome" in the text, "&lt;i&gt;" in HTML
describe('readMarkup', () => {
  it('reads each pair of tags into formatting tokens', () => {
    expect(readMarkup('The <i>Homo sapiens</i> genome')).toBe(`The ${I[0]}Homo sapiens${I[1]} genome`)
    expect(readMarkup('a <b>bold</b> claim')).toBe(`a ${B[0]}bold${B[1]} claim`)
  })

  it('does not case what small caps, a superscript, a subscript or no decoration holds', () => {
    expect(readMarkup('CO<sub>2</sub>')).toBe(`CO${NC[0]}${SUB[0]}2${SUB[1]}${NC[1]}`)
    expect(readMarkup('10<sup>th</sup>')).toBe(`10${NC[0]}${SUP[0]}th${SUP[1]}${NC[1]}`)
    expect(readMarkup('My <sc>phrase</sc>')).toBe(`My ${NC[0]}${SC[0]}phrase${SC[1]}${NC[1]}`)
    expect(readMarkup('His <span style="font-variant:small-caps;">Life</span>')).toBe(`His ${NC[0]}${SC[0]}Life${SC[1]}${NC[1]}`)
    expect(readMarkup('lessard <span class="nodecor">v.</span> schmidt')).toBe(`lessard ${NC[0]}${ND[0]}v.${ND[1]}${NC[1]} schmidt`)
  })

  it('keeps a nocase span, and puts nothing in another inside it', () => {
    expect(readMarkup('a <span class="nocase">pH</span> study')).toBe('a <span class="nocase">pH</span> study')
    expect(readMarkup('<span class="nocase">pH <sup>2</sup></span>')).toBe(`${NC[0]}pH ${SUP[0]}2${SUP[1]}${NC[1]}`)
    expect(readMarkup('<sup>a <span class="nocase">b</span> c</sup>')).toBe(`${NC[0]}${SUP[0]}a b c${SUP[1]}${NC[1]}`)
  })

  it('reads nested tags, and leaves a tag without its pair, or none it reads, as written', () => {
    expect(readMarkup('One <i>Two <i>Three</i> Four</i>')).toBe(`One ${I[0]}Two ${I[0]}Three${I[1]} Four${I[1]}`)
    expect(readMarkup('One TwoF</i> Three')).toBe('One TwoF</i> Three')
    expect(readMarkup('<i>a <b>b</i> c</b>')).toBe(`<i>a ${B[0]}b</i> c${B[1]}`)
    expect(readMarkup('x <span style="color:red">red</span> y')).toBe('x <span style="color:red">red</span> y')
    expect(readMarkup('a < b and c > d')).toBe('a < b and c > d')
  })

  it('reads any value as text, and nothing as empty', () => {
    expect(readMarkup(27)).toBe('27')
    expect(readMarkup(0)).toBe('0')
    expect(readMarkup('')).toBe('')
    expect(readMarkup(null)).toBe('')
    expect(readMarkup(undefined)).toBe('')
  })

  it('is text without its tags, HTML with them, and cased around them', () => {
    const value = readMarkup('the <i>Homo sapiens</i> genome and CO<sub>2</sub>')
    expect(stripFormatting(stripNocaseSpans(value))).toBe('the Homo sapiens genome and CO2')
    expect(toHtml(stripNocaseSpans(value))).toBe('the <i>Homo sapiens</i> genome and CO<sub>2</sub>')
    // ⛔ "THE <I>HOMO SAPIENS</I> GENOME AND CO<SUB>2</SUB>"
    expect(toHtml(applyTextCase(value, 'uppercase'))).toBe('THE <i>HOMO SAPIENS</i> GENOME AND CO<sub>2</sub>')
    // ⛔ "10<sup>th</sup> Anniversary", its tags text; "My <sc>Small Caps Phrase</sc> in a Title"
    expect(toHtml(applyTextCase(readMarkup('10<sup>th</sup> anniversary'), 'title'))).toBe('10<sup>th</sup> Anniversary')
    expect(toHtml(applyTextCase(readMarkup('my <sc>small caps phrase</sc> in a title'), 'title')))
      .toBe('My <span class="csl-sc">small caps phrase</span> in a Title')
  })
})
