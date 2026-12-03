/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Citation cursor tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * Description:     Tests citation selection at the editor cursor.
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { citekeyAtCursor } from '../source/common/modules/markdown-editor/parser/citation-parser'
import markdownParser from '../source/common/modules/markdown-editor/parser/markdown-parser'

function citekeyAt (document: string, marker: string): string|undefined {
  const head = document.indexOf(marker)
  assert.notEqual(head, -1)
  const state = EditorState.create({
    doc: document,
    selection: { anchor: head },
    extensions: markdownParser()
  })
  return citekeyAtCursor(state)
}

describe('Citation at the cursor', function () {
  it('finds inline citations at either edge and clears in adjacent prose', function () {
    const text = 'See @Doe2026 for details.'
    assert.equal(citekeyAt(text, '@Doe'), 'Doe2026')
    assert.equal(citekeyAt(text, ' for'), 'Doe2026')
    assert.equal(citekeyAt(text, 'details'), undefined)
  })

  it('follows the key or locator for the current item in a citation group', function () {
    const text = 'See [@Doe2026, p. 5; also -@{Lopez:2024}, pp. 9–12].'
    assert.equal(citekeyAt(text, 'p. 5'), 'Doe2026')
    assert.equal(citekeyAt(text, ';'), 'Doe2026')
    assert.equal(citekeyAt(text, 'also'), 'Lopez:2024')
    assert.equal(citekeyAt(text, 'pp. 9'), 'Lopez:2024')
  })

  it('ignores citation-looking text inside inline and fenced code', function () {
    assert.equal(citekeyAt('Use `@Doe2026`.', 'Doe'), undefined)
    assert.equal(citekeyAt('```md\n[@Doe2026]\n```', 'Doe'), undefined)
  })
})
