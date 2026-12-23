import assert from 'node:assert/strict'
import { syntaxTree } from '@codemirror/language'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { applyHighlight, applyHighlightColor } from '../source/common/modules/markdown-editor/commands/markdown'
import markdownParser from '../source/common/modules/markdown-editor/parser/markdown-parser'
import { renderPandoc } from '../source/common/modules/markdown-editor/renderers/render-pandoc-div-span'
import { darkMode, darkModeEffect } from '../source/common/modules/markdown-editor/theme/dark-mode'
import { formattingToolbar } from '../source/common/modules/markdown-editor/tooltips/formatting-toolbar'
import { configField, configUpdateEffect } from '../source/common/modules/markdown-editor/util/configuration'
import { md2html } from '../source/common/modules/markdown-utils'
import { highlightPalette } from '../source/common/pandoc-util/highlight-colors'

const yellow = '#ffdf8066'
const blue = '#79bdff66'

describe('Highlight colors', () => {
  const originalRequestFrame = window.requestAnimationFrame
  const originalCancelFrame = window.cancelAnimationFrame
  let view: EditorView|undefined

  before(() => {
    window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 0)
    window.cancelAnimationFrame = id => window.clearTimeout(id)
  })

  after(() => {
    window.requestAnimationFrame = originalRequestFrame
    window.cancelAnimationFrame = originalCancelFrame
  })

  afterEach(() => {
    view?.destroy()
    view = undefined
  })

  function edit (doc: string, selection: EditorSelection): EditorView {
    view = new EditorView({
      state: EditorState.create({
        doc,
        selection,
        extensions: [ markdownParser(), configField, EditorState.allowMultipleSelections.of(true) ]
      })
    })
    return view
  }

  it('highlights selected text and leaves its emphasis markup intact', () => {
    const prose = 'Read **the result** carefully.'
    const inner = '**the result**'
    const from = prose.indexOf(inner)
    const editor = edit(prose, EditorSelection.single(from, from + inner.length))

    assert.equal(applyHighlightColor(editor, 'orange'), true)
    assert.equal(editor.state.doc.toString(), `Read [${inner}]{.mark color="orange"} carefully.`)
    assert.equal(editor.state.sliceDoc(editor.state.selection.main.from, editor.state.selection.main.to), inner)
  })

  for (const [ name, hex ] of Object.entries(highlightPalette)) {
    it(`writes the name ${name} when the formatting toolbar marks a span`, () => {
      view = new EditorView({
        state: EditorState.create({
          doc: 'text',
          selection: EditorSelection.single(0, 4),
          extensions: [ markdownParser(), configField, formattingToolbar ]
        })
      })
      view.dispatch({ effects: configUpdateEffect.of({ highlightColor: hex, highlightFormatting: 'span' }) })
      const button = view.dom.querySelector('button[title="Highlight"]')
      assert.ok(button)
      button.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      assert.equal(view.state.sliceDoc(), `[text]{.mark color="${name}"}`)
    })
  }

  it('writes the palette name when the toolbar or keyboard uses a saved palette hex value', () => {
    const editor = edit('first and second', EditorSelection.single(0, 5))
    editor.dispatch({ effects: configUpdateEffect.of({ highlightColor: '#67bfff66' }) })

    assert.equal(applyHighlightColor(editor), true)
    const from = editor.state.doc.toString().indexOf('second')
    editor.dispatch({ selection: EditorSelection.single(from, from + 6) })
    assert.equal(applyHighlight(editor), true)
    assert.equal(editor.state.doc.toString(), '[first]{.mark color="blue"} and [second]{.mark color="blue"}')

    editor.dispatch({ effects: configUpdateEffect.of({ highlightColor: null }) })
    assert.equal(applyHighlightColor(editor), true)
    assert.equal(editor.state.doc.toString(), '[first]{.mark color="blue"} and ==second==')
  })

  it('recolors an existing highlight with only the highlighted text selected', () => {
    const source = `[one passage]{.mark style="background-color: ${yellow}"}`
    const editor = edit(source, EditorSelection.single(1, 1 + 'one passage'.length))

    assert.equal(applyHighlightColor(editor, blue), true)
    assert.equal(editor.state.doc.toString(), `[one passage]{.mark style="background-color: ${blue}"}`)
  })

  it('replaces a fully selected default highlight without nesting its markup', () => {
    const source = '==one passage=='
    const editor = edit(source, EditorSelection.single(0, source.length))

    assert.equal(applyHighlightColor(editor, yellow), true)
    assert.equal(editor.state.doc.toString(), `[one passage]{.mark style="background-color: ${yellow}"}`)
  })

  it('restores the configured default highlight markup', () => {
    const source = `[one passage]{.mark style="background-color: ${yellow}"}`
    const editor = edit(source, EditorSelection.single(0, source.length))

    assert.equal(applyHighlightColor(editor, undefined), true)
    assert.equal(editor.state.doc.toString(), '==one passage==')

    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: source },
      selection: EditorSelection.single(0, source.length),
      effects: configUpdateEffect.of({ highlightFormatting: 'span' })
    })
    assert.equal(applyHighlightColor(editor, undefined), true)
    assert.equal(editor.state.doc.toString(), '[one passage]{.mark}')
  })

  for (const text of [ ' result', 'sul' ]) {
    it(`uses a default Pandoc span when legacy markers cannot wrap "${text}"`, () => {
      const source = 'A result here'
      const from = source.indexOf(text)
      const editor = edit(source, EditorSelection.single(from, from + text.length))

      assert.equal(applyHighlightColor(editor), true)
      assert.equal(editor.state.doc.toString(), source.replace(text, `[${text}]{.mark}`))
      assert.match(syntaxTree(editor.state).toString(), /PandocSpan\(/)
    })
  }

  it('highlights multiple selections, preserving a reversed selection', () => {
    const source = 'first and second'
    const editor = edit(source, EditorSelection.create([
      EditorSelection.range(5, 0),
      EditorSelection.range(10, 16)
    ]))

    assert.equal(applyHighlightColor(editor, blue), true)
    assert.equal(editor.state.doc.toString(), `[first]{.mark style="background-color: ${blue}"} and [second]{.mark style="background-color: ${blue}"}`)
    const [ first, second ] = editor.state.selection.ranges
    assert.equal(first.anchor > first.head, true)
    assert.equal(editor.state.sliceDoc(first.from, first.to), 'first')
    assert.equal(editor.state.sliceDoc(second.from, second.to), 'second')
  })

  it('preserves the selected highlight color in HTML conversion', async () => {
    const result = await md2html(`[**one passage**]{.mark style="background-color: ${blue}"}`, {
      zknLinkFormat: 'link|title',
      onCitation: () => undefined
    })
    const template = document.createElement('template')
    template.innerHTML = result

    const highlight = template.content.querySelector('.mark')
    assert.equal(highlight?.getAttribute('style'), `background-color: ${blue}`)
    assert.equal(highlight?.querySelector('strong')?.textContent, 'one passage')
  })

  it('dims named and legacy orange highlights with the editor theme, preserving explicit overrides', () => {
    const doc = [
      '[new]{.mark color="orange"}',
      '[old]{.mark style="background-color: #ffcd3666"}',
      '[css]{.mark style="Background-Color:ORANGE;"}',
      '[custom]{.mark color="orange" style="background-color: red"}'
    ].join(' ')
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc, extensions: [ markdownParser(), renderPandoc, darkMode() ] })
    })

    for (const dark of [ true, false ]) {
      view.dispatch({ effects: darkModeEffect.of({ darkMode: dark }) })
      const marks: NodeListOf<HTMLElement> = view.contentDOM.querySelectorAll('.mark')
      const [ named, legacy, css, custom ] = marks
      for (const mark of [ named, legacy, css ]) {
        assert.equal(mark.style.backgroundColor, 'var(--zettlr-highlight-orange)')
        assert.equal(window.getComputedStyle(mark).getPropertyValue('--zettlr-highlight-orange'), dark ? '#d96b004d' : highlightPalette.orange)
      }
      assert.equal(custom.style.backgroundColor, 'red')
      assert.equal(view.state.sliceDoc(), doc)
    }
  })

  it('leaves custom CSS, inline overrides and non-highlight spans alone', () => {
    const doc = [
      'Text',
      '[custom]{.mark style="background-color: seagreen"}',
      '[mixed]{.mark style="background-color: green; color: white"}',
      '[override]{.mark color="blue" style="background-color: green"}',
      '[ordinary]{.custom style="background-color: green"}'
    ].join(' ')
    view = new EditorView({
      state: EditorState.create({ doc, extensions: [ markdownParser(), renderPandoc ] })
    })
    const spans = view.contentDOM.querySelectorAll<HTMLElement>('.mark, .custom')
    assert.deepEqual(Array.from(spans, span => span.style.backgroundColor), [ 'seagreen', 'green', 'green', 'green' ])
    assert.equal(spans[1].style.color, 'white')
  })

  it('previews CSS and named green alike while preserving their distinct HTML styles', async () => {
    const source = '[css]{.mark style="background-color: green"} [named]{.mark color="green"}'
    view = new EditorView({
      state: EditorState.create({
        doc: source,
        selection: EditorSelection.single(3),
        extensions: [ markdownParser(), renderPandoc ]
      })
    })
    const swatch = document.createElement('span')
    swatch.style.backgroundColor = highlightPalette.green
    const marks = view.contentDOM.querySelectorAll<HTMLElement>('.mark')
    assert.deepEqual(Array.from(marks, mark => mark.style.backgroundColor), [ swatch.style.backgroundColor, swatch.style.backgroundColor ])
    assert.equal(view.state.sliceDoc(), source)

    const result = await md2html(source + ' [ordinary]{.custom color="green"}', {
      zknLinkFormat: 'link|title',
      onCitation: () => undefined
    })
    const template = document.createElement('template')
    template.innerHTML = result
    const [ css, named ] = template.content.querySelectorAll('.mark')
    assert.equal(css.getAttribute('style'), 'background-color: green')
    assert.equal(named.getAttribute('style'), `background-color: ${highlightPalette.green}`)
    assert.equal(template.content.querySelector('.custom')?.hasAttribute('style'), false)
  })

  it('keeps the paragraph break when a selection spans two paragraphs', () => {
    const source = 'First paragraph.\n\nSecond paragraph.'
    const editor = edit(source, EditorSelection.single(0, source.length))

    assert.equal(applyHighlightColor(editor, blue), true)
    assert.equal(
      editor.state.doc.toString(),
      `[First paragraph.]{.mark style="background-color: ${blue}"}\n\n[Second paragraph.]{.mark style="background-color: ${blue}"}`
    )
  })

  it('recolors part of a highlight without nesting the new color inside the old one', () => {
    const source = 'a [one two]{.mark color="orange"} b'
    const editor = edit(source, EditorSelection.single(3, 6))

    assert.equal(applyHighlightColor(editor, 'blue'), true)
    assert.equal(
      editor.state.doc.toString(),
      'a [one]{.mark color="blue"} [two]{.mark color="orange"} b'
    )
    assert.equal(editor.state.sliceDoc(editor.state.selection.main.from, editor.state.selection.main.to), 'one')
  })

  it('replaces highlights contained in a larger selection instead of nesting them', () => {
    const source = `a [one]{.mark style="background-color: ${yellow}"} and ==two== b`
    const editor = edit(source, EditorSelection.single(0, source.length))

    assert.equal(applyHighlightColor(editor, blue), true)
    assert.equal(editor.state.doc.toString(), `[a one and two b]{.mark style="background-color: ${blue}"}`)
  })

  for (const [ source, citation ] of [
    [ 'see @key there', 'Citation' ],
    [ 'see [@key, p. 4] there', 'Citation' ],
    [ '[@key, p. 4]', 'Citation' ],
    [ '[link]', 'Link' ]
  ]) {
    it(`keeps a highlight around "${source}" a Pandoc span`, () => {
      const editor = edit(source, EditorSelection.single(0, source.length))

      assert.equal(applyHighlightColor(editor, blue), true)
      const doc = editor.state.doc.toString()
      assert.equal(doc, `[${source}]{.mark style="background-color: ${blue}"}`)

      const span = syntaxTree(editor.state).topNode.firstChild?.firstChild
      assert.equal(span?.name, 'PandocSpan')
      assert.equal(span?.from, 0)
      assert.equal(span?.to, doc.length)
      assert.equal(span?.getChild(citation) !== null, true)
    })
  }
})
