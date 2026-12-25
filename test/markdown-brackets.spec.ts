/**
 * @ignore
 * BEGIN HEADER
 *
 * License:         GNU GPL v3
 * Description:     Matching character pairs in Markdown selections.
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { closeBrackets, insertBracket } from '@codemirror/autocomplete'
import { EditorSelection, EditorState } from '@codemirror/state'
import markdownParser from '../source/common/modules/markdown-editor/parser/markdown-parser'

describe('Markdown matching pairs', () => {
  const extensions = [ markdownParser(), closeBrackets(), EditorState.allowMultipleSelections.of(true) ]

  it('wraps selected text in backticks and keeps it selected', () => {
    const state = EditorState.create({ doc: 'Use code here', selection: EditorSelection.single(4, 8), extensions })
    const tr = insertBracket(state, '`')
    assert.ok(tr)
    assert.equal(tr.newDoc.toString(), 'Use `code` here')
    assert.ok(tr.newSelection.eq(EditorSelection.single(5, 9)))
  })

  it('preserves multiple selections and their direction', () => {
    const selection = EditorSelection.create([ EditorSelection.range(3, 0), EditorSelection.range(8, 11) ])
    const state = EditorState.create({ doc: 'one and two', selection, extensions })
    const tr = insertBracket(state, '`')
    assert.ok(tr)
    assert.equal(tr.newDoc.toString(), '`one` and `two`')
    assert.ok(tr.newSelection.eq(EditorSelection.create([ EditorSelection.range(4, 1), EditorSelection.range(11, 14) ])))
  })

  it('leaves backticks unpaired at a cursor and still wraps with ordinary brackets', () => {
    const state = EditorState.create({ doc: 'text', selection: EditorSelection.single(0, 4), extensions })
    assert.equal(insertBracket(state, '(')?.newDoc.toString(), '(text)')
    const cursor = state.update({ selection: EditorSelection.single(0) }).state
    assert.equal(insertBracket(cursor, '`'), null)
    assert.equal(insertBracket(EditorState.create({ extensions }), '`'), null)
  })
})
