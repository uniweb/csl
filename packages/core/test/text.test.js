import { describe, it, expect } from 'vitest'
import { titleCase, sentenceCase, capitalize, applyTextCase, stripNocaseSpans } from '../src/text.js'
import { toHtml, stripFormatting } from '../src/html.js'

describe('titleCase', () => {
  it('returns empty for falsy input', () => {
    expect(titleCase('')).toBe('')
    expect(titleCase(null)).toBe('')
  })

  it('capitalizes all words', () => {
    expect(titleCase('the quick brown fox')).toBe('The Quick Brown Fox')
  })

  it('lowercases stop words (except first/last)', () => {
    expect(titleCase('a study of the effects')).toBe('A Study of the Effects')
    expect(titleCase('A Study Of The Effects')).toBe('A Study of the Effects')
  })

  // CSL 1.0.2 lists 26 stop words: citeproc-js lowercases prepositions of any length, as MLA and
  // Chicago do. ⛔ "Learning Through Play", "Communication Between Cells"
  it('leaves prepositions of any length lowercase, as citeproc-js does', () => {
    expect(titleCase('learning through play')).toBe('Learning through Play')
    expect(titleCase('communication between cells')).toBe('Communication between Cells')
    expect(titleCase('health among adults during the pandemic')).toBe('Health among Adults during the Pandemic')
    expect(titleCase('maps of london, c. 1850')).toBe('Maps of London, c. 1850')
    expect(titleCase('the world after')).toBe('The World After')
    // citeproc-js matches its list a word at a time: its "due to" and "such as" never match
    expect(titleCase('deaths due to cancer')).toBe('Deaths Due to Cancer')
  })

  // ⛔ "Advances in next Generation Sequencing", "Vitamin a Deficiency"
  it("lowercases a capitalized stop word mid-title only if it is one of CSL's, and not a letter alone", () => {
    expect(titleCase('advances in Next Generation sequencing')).toBe('Advances in Next Generation Sequencing')
    expect(titleCase('Opting Out of work')).toBe('Opting Out of Work')
    expect(titleCase('Vitamin A deficiency and hepatitis A virus')).toBe('Vitamin A Deficiency and Hepatitis A Virus')
  })

  // CSL 1.0.2 lowercases all but each word's first letter of a string in capitals: citeproc-js
  // keeps it, acronyms and all. ⛔ "Cmaj", "Plos One", "U.s."
  it('leaves a string in capitals throughout as written, as citeproc-js does', () => {
    expect(titleCase('CMAJ')).toBe('CMAJ')
    expect(titleCase('PLOS ONE')).toBe('PLOS ONE')
    expect(titleCase('U.S.')).toBe('U.S.')
    expect(titleCase('EFFECTS OF A DIET ON SLEEP')).toBe('EFFECTS OF A DIET ON SLEEP')
    expect(titleCase('BROWN V. BOARD OF EDUCATION')).toBe('BROWN V. BOARD OF EDUCATION')
    expect(titleCase('SELF-EVALUATION IN THE ICU: A REVIEW')).toBe('SELF-EVALUATION IN THE ICU: A REVIEW')
    expect(titleCase('<i>CMAJ</i>')).toBe('<i>CMAJ</i>')
    expect(applyTextCase('\uE020container-title\uE021JAMA\uE022', 'title', 'en')).toBe('\uE020container-title\uE021JAMA\uE022')
    // One lowercase letter, and the string is cased: its acronyms keep their capitals
    expect(titleCase('NASA technical reports')).toBe('NASA Technical Reports')
  })

  it('always capitalizes first and last word', () => {
    expect(titleCase('the quick and the')).toBe('The Quick and The')
  })

  it('preserves words with internal capitals (abbreviations)', () => {
    expect(titleCase('a guide to OpenAI')).toBe('A Guide to OpenAI')
    expect(titleCase('learning JavaScript today')).toBe('Learning JavaScript Today')
    expect(titleCase('the PhD thesis')).toBe('The PhD Thesis')
  })

  // An acronym before a colon read as "AI:" and became "Ai:", and "LLMs" became "Llms".
  it('keeps a word with capitals of its own, punctuation and all', () => {
    expect(titleCase('Bridging human expertise and AI: a framework')).toBe('Bridging Human Expertise and AI: A Framework')
    expect(titleCase('understanding context in LLMs')).toBe('Understanding Context in LLMs')
    expect(titleCase('DNA, RNA, and you')).toBe('DNA, RNA, and You')
  })

  it('capitalizes a stop word after a colon, as CSL says', () => {
    expect(titleCase('deep learning: a survey of the field')).toBe('Deep Learning: A Survey of the Field')
  })

  it('reads a stop word through the punctuation around it', () => {
    expect(titleCase('notes on war (and peace) in the north')).toBe('Notes on War (and Peace) in the North')
    expect(titleCase('the beginning, and the end')).toBe('The Beginning, and the End')
  })

  it('lowercases a stop word capitalized mid-title, and keeps every other capitalized word', () => {
    expect(titleCase('Pride And Prejudice')).toBe('Pride and Prejudice')
    // Each part of a compound is a word (below): "aware" is lowercase
    expect(titleCase('Fairness-aware Machine Learning')).toBe('Fairness-Aware Machine Learning')
  })

  // The CSL test suite's title-case fixtures, as citeproc-js cases them
  // ⛔ "Twenty-one", "Out-of-fashion", "Self-evaluation", "Scientist–practitioner", "Cat/mouse": a
  // compound was one word, its first letter alone capitalized
  it('cases each part of a hyphenated, dashed or slashed word as a word', () => {
    expect(titleCase('up twenty-one down')).toBe('Up Twenty-One Down')
    expect(titleCase('out-of-fashion initiatives: a second story')).toBe('Out-of-Fashion Initiatives: A Second Story')
    expect(titleCase('core self-evaluation traits—self-esteem—with job satisfaction')).toBe('Core Self-Evaluation Traits—Self-Esteem—with Job Satisfaction')
    expect(titleCase('closing the scientist–practitioner gap')).toBe('Closing the Scientist–Practitioner Gap')
    expect(titleCase('a cat/mouse pencil')).toBe('A Cat/Mouse Pencil')
    // The first part even a stop word; a letter alone after it as written
    expect(titleCase('living an up-to-date life')).toBe('Living an Up-to-Date Life')
    expect(titleCase('07-x test')).toBe('07-x Test')
  })

  // ⛔ "Doe? a Life"
  it('capitalizes a stop word after a question mark or an exclamation mark', () => {
    expect(titleCase('why do we cite? a study')).toBe('Why Do We Cite? A Study')
    expect(titleCase("john d'Doe! a life")).toBe("John d'Doe! A Life")
  })

  // ⛔ "John Von Doe", "Brown V. Board", "R V Smith", "Β-Carotine" (a capital beta)
  it('leaves a lowercase name particle, "v." and a lone Greek letter as written', () => {
    expect(titleCase('john von doe and john de doe')).toBe('John von Doe and John de Doe')
    expect(titleCase('letters of Vincent Van Gogh')).toBe('Letters of Vincent Van Gogh')
    expect(titleCase('Brown v. Board of Education')).toBe('Brown v. Board of Education')
    expect(titleCase('r v smith and man vs. machine')).toBe('R v Smith and Man vs. Machine')
    expect(titleCase('henry V and John V. Smith')).toBe('Henry V and John V. Smith')
    expect(titleCase('saline solution of β-carotine')).toBe('Saline Solution of β-Carotine')
  })

  // A value's markup is not words. ⛔ "My <Sc>small Caps Phrase</sc>"
  it('keeps markup tags as written', () => {
    expect(titleCase('my <sc>small caps phrase</sc> in a title')).toBe('My <sc>Small Caps Phrase</sc> in a Title')
    expect(titleCase('here <span style="font-variant: small-caps;">is</span> one')).toBe('Here <span style="font-variant: small-caps;">Is</span> One')
    expect(titleCase('a <span class="nocase">pH</span> <i>study</i>')).toBe('A pH <i>Study</i>')
  })
})

describe('applyTextCase', () => {
  // What a macro or a group renders: its variables' semantic spans, and their formatting.
  // ⛔ The class name was cased, and the first word missed: "csl-TITLE", "Titlethe Art of War",
  // "titlethe art of war" (capitalize-first and sentence), "titlethe Art Of war"
  it('cases text through its tokens, and keeps each semantic span\'s class name', () => {
    const rendered = '\uE020title\uE021the art of \uE000war\uE001\uE022'
    const html = (textCase) => toHtml(applyTextCase(rendered, textCase))
    expect(html('uppercase')).toBe('<span class="csl-title">THE ART OF <i>WAR</i></span>')
    expect(html('title')).toBe('<span class="csl-title">The Art of <i>War</i></span>')
    expect(html('capitalize-first')).toBe('<span class="csl-title">The art of <i>war</i></span>')
    expect(html('capitalize-all')).toBe('<span class="csl-title">The Art Of <i>War</i></span>')
    expect(html('sentence')).toBe('<span class="csl-title">The art of <i>war</i></span>')
    // ⛔ "homo sapiens in the wild"
    expect(stripFormatting(applyTextCase('\uE000homo sapiens\uE001 in the wild', 'capitalize-first'))).toBe('Homo sapiens in the wild')
  })

  // CSL title-cases English only: a language that does not start with "en", as citeproc-js reads
  // it (its first two letters), leaves the text as written. ⛔ "Syntax Und Stilistik"
  it('title-cases English text only', () => {
    expect(applyTextCase('Syntax und Stilistik', 'title', 'de')).toBe('Syntax und Stilistik')
    expect(applyTextCase('his anonymous life', 'title', 'fr French language')).toBe('his anonymous life')
    expect(applyTextCase('his <span class="nocase">anonymous</span> life', 'title', 'FR')).toBe('his anonymous life')
    for (const lang of ['en', 'en-GB', 'English', undefined, '']) {
      expect(applyTextCase('his anonymous life', 'title', lang)).toBe('His Anonymous Life')
    }
    expect(applyTextCase('his anonymous life', 'uppercase', 'de')).toBe('HIS ANONYMOUS LIFE')
  })
})

describe('sentenceCase', () => {
  it('returns empty for falsy input', () => {
    expect(sentenceCase('')).toBe('')
  })

  it('lowercases all except first character', () => {
    expect(sentenceCase('A Study of Citation Formatting'))
      .toBe('A study of citation formatting')
  })

  it('capitalizes after colon+space', () => {
    expect(sentenceCase('MAIN TITLE: A SUBTITLE'))
      .toBe('Main title: A subtitle')
  })
})

describe('sentenceCase and an acronym', () => {
  // ⛔ "A study of dna, RNA (and atp) in cells"
  it('keeps an acronym with punctuation around it', () => {
    expect(sentenceCase('A Study of DNA, RNA (and ATP) in Cells')).toBe('A study of DNA, RNA (and ATP) in cells')
  })
})

describe('capitalize', () => {
  it('capitalizes first character', () => {
    expect(capitalize('hello')).toBe('Hello')
    expect(capitalize('HELLO')).toBe('HELLO')
  })

  it('returns empty for falsy input', () => {
    expect(capitalize('')).toBe('')
    expect(capitalize(null)).toBe('')
  })
})

describe('nocase span protection', () => {
  it('preserves nocase content in titleCase', () => {
    expect(titleCase('a study of <span class="nocase">iPhone</span> usage'))
      .toBe('A Study of iPhone Usage')
  })

  it('preserves nocase content in sentenceCase', () => {
    expect(sentenceCase('THE IMPACT OF <span class="nocase">GraphQL</span> ON APIS'))
      .toBe('The impact of GraphQL on apis')
  })

  it('preserves nocase content in lowercase via applyTextCase', () => {
    expect(applyTextCase('HELLO <span class="nocase">World</span> TEST', 'lowercase'))
      .toBe('hello World test')
  })

  it('preserves nocase content in uppercase via applyTextCase', () => {
    expect(applyTextCase('hello <span class="nocase">World</span> test', 'uppercase'))
      .toBe('HELLO World TEST')
  })

  it('handles multiple nocase spans', () => {
    expect(titleCase('a <span class="nocase">pH</span> test for <span class="nocase">mRNA</span>'))
      .toBe('A pH Test for mRNA')
  })

  it('handles nocase with PUA tokens inside', () => {
    // PUA tokens (U+E000-E001 = italic) inside nocase span
    expect(titleCase('a study of <span class="nocase">\uE000iPhone\uE001</span>'))
      .toBe('A Study of \uE000iPhone\uE001')
  })

  it('passes through strings without nocase spans unchanged', () => {
    expect(titleCase('the quick brown fox')).toBe('The Quick Brown Fox')
  })

  it('stripNocaseSpans removes spans without transform', () => {
    expect(stripNocaseSpans('hello <span class="nocase">World</span>'))
      .toBe('hello World')
  })

  it('stripNocaseSpans handles no spans', () => {
    expect(stripNocaseSpans('hello world')).toBe('hello world')
  })

  it('stripNocaseSpans handles empty/falsy input', () => {
    expect(stripNocaseSpans('')).toBe('')
    expect(stripNocaseSpans(null)).toBe('')
  })

  it('nocase word not treated as first/last for title case', () => {
    // "smith" is nocase, "a" before it is a stop word and should stay lowercase
    expect(titleCase('this IS a pen that is a <span class="nocase">smith</span> pencil'))
      .toBe('This IS a Pen That Is a smith Pencil')
  })
})
