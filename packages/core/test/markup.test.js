import { describe, it, expect } from 'vitest'
import { readMarkup, readQuotes } from '../src/markup.js'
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
const Q = ['\uE00E', '\uE00F']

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

// A value's quotations, as citeproc-js reads them, for a style to set in its locale's quotes.
// ⛔ They stayed as written, straight: “A "Quoted" Phrase” for “A ‘Quoted’ Phrase”
describe('readQuotes', () => {
  it('reads each pair of straight quotes, or of curly double quotes, into quotation tokens', () => {
    expect(readQuotes('A "quoted" phrase')).toBe(`A ${Q[0]}quoted${Q[1]} phrase`)
    expect(readQuotes("a 'single' one")).toBe(`a ${Q[0]}single${Q[1]} one`)
    expect(readQuotes('the “curly” one')).toBe(`the ${Q[0]}curly${Q[1]} one`)
    expect(readQuotes(`"one 'two "three" two' one"`)).toBe(`${Q[0]}one ${Q[0]}two ${Q[0]}three${Q[1]} two${Q[1]} one${Q[1]}`)
    expect(readQuotes('(and "this")')).toBe(`(and ${Q[0]}this${Q[1]})`)
  })

  it('reads a straight apostrophe as a curly one', () => {
    expect(readQuotes("don't")).toBe('don’t')
    expect(readQuotes("the students' books")).toBe('the students’ books')
    expect(readQuotes("the '90s")).toBe('the ’90s')
    expect(readQuotes("l'État")).toBe('l’État')
  })

  it('leaves a double quote it pairs with none, and curly single quotes, as written', () => {
    expect(readQuotes('a 5" screen')).toBe('a 5" screen')
    expect(readQuotes('a ‘single’ one')).toBe('a ‘single’ one')
    expect(readQuotes('mixed “curly" ends')).toBe('mixed “curly" ends')
  })

  it('passes over the tags and the tokens in a value', () => {
    expect(readQuotes('<span class="nocase">"iPhone"</span> reviews')).toBe(`<span class="nocase">${Q[0]}iPhone${Q[1]}</span> reviews`)
    expect(readQuotes(readMarkup('<i>"Quoted"</i> and <i>it</i>\'s'))).toBe(`${I[0]}${Q[0]}Quoted${Q[1]}${I[1]} and ${I[0]}it${I[1]}’s`)
    expect(readQuotes("x < y and 'z' > w")).toBe(`x < y and ${Q[0]}z${Q[1]} > w`)
  })

  it('is English quotes where no style sets them', () => {
    expect(stripFormatting(readQuotes('A "quoted" phrase'))).toBe('A “quoted” phrase')
    expect(toHtml(readQuotes('A "quoted" phrase'))).toBe('A “quoted” phrase')
  })

  // A period or a comma that follows a quotation in the same text stays where it is written: a
  // marker (U+E010) keeps the locale's punctuation-in-quote from moving it inside, and prints
  // nothing. ⛔ A title's "On “being,” and time"
  it('marks a period or a comma after a quotation in the same text, which prints nothing', () => {
    expect(readQuotes('On "being", and time')).toBe(`On ${Q[0]}being${Q[1]}\uE010, and time`)
    expect(readQuotes('A "quoted". Then')).toBe(`A ${Q[0]}quoted${Q[1]}\uE010. Then`)
    expect(readQuotes(readMarkup('<i>"so"</i>, then'))).toBe(`${I[0]}${Q[0]}so${Q[1]}\uE010${I[1]}, then`)
    // A quotation the text ends with, or one with no period or comma after it
    expect(readQuotes('The "end"')).toBe(`The ${Q[0]}end${Q[1]}`)
    expect(readQuotes('The "end" here')).toBe(`The ${Q[0]}end${Q[1]} here`)
    expect(stripFormatting(readQuotes('On "being", and time'))).toBe('On “being”, and time')
    expect(toHtml(readQuotes('On "being", and time'))).toBe('On “being”, and time')
  })

  // As citeproc-js prints a value, in every locale: the mark does not start a line. ⛔ "Le Monde : un"
  it('sets a narrow no-break space before high punctuation and inside guillemets', () => {
    expect(readQuotes('Le Monde : un journal ; et quoi ? Rien !')).toBe('Le Monde\u202f: un journal\u202f; et quoi\u202f? Rien\u202f!')
    expect(readQuotes('Site « exemple »')).toBe('Site «\u202fexemple\u202f»')
    expect(readQuotes('"Quoi ?" dit-il')).toBe(`${Q[0]}Quoi\u202f?${Q[1]} dit-il`)
    // Not where no space is, nor a no-break space already there
    expect(readQuotes('Note: «déjà»\u00a0!')).toBe('Note: «déjà»\u00a0!')
  })
})
