import assert from 'node:assert/strict'
import { EditorState, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { cellLineBreakDecorations, insertCellLineBreak } from '../source/common/modules/markdown-editor/table-editor/cell-line-breaks'
import markdownParser from '../source/common/modules/markdown-editor/parser/markdown-parser'

describe('Line breaks in table cells', () => {
  it('stores a line break without splitting the Markdown row', () => {
    const doc = '| A | B |\n|---|---|\n| firstsecond | next |'
    let state = EditorState.create({ doc, selection: { anchor: doc.indexOf('second') } })
    const view = {
      get state () { return state },
      dispatch (...specs: TransactionSpec[]) { state = state.update(...specs).state }
    } as unknown as EditorView

    assert.equal(insertCellLineBreak(view), true)
    assert.equal(state.doc.toString(), '| A | B |\n|---|---|\n| first<br>second | next |')
    assert.equal(state.selection.main.head, doc.indexOf('second') + '<br>'.length)
  })

  it('renders break tags in the edited cell and leaves literal code alone', () => {
    const doc = '| A | B |\n|---|---|\n| first<br>second `<br>` | other<br>text |'
    const state = EditorState.create({ doc, extensions: [markdownParser()] })
    const from = doc.indexOf('first')
    const to = doc.indexOf(' | other')
    const range = cellLineBreakDecorations(state, from, to).iter()

    assert.equal(range.from, doc.indexOf('<br>'))
    assert.equal(range.to, doc.indexOf('<br>') + '<br>'.length)
    range.next()
    assert.equal(range.value, null)
  })
})
