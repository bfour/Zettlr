/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Table cell click position tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * Description:     Tests mapping click positions in rendered table cells to
 *                  their Markdown source.
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { mapRenderedOffsetToSource } from '../source/common/modules/markdown-editor/table-editor/util/cell-click-position'

/**
 * Takes a string with a `|` marking the expected cursor position and returns
 * the string without the marker plus the offset of the marker.
 */
function marked (text: string): [ string, number ] {
  const idx = text.indexOf('|')
  return [ text.slice(0, idx) + text.slice(idx + 1), idx ]
}

const tests: Array<{ name: string, rendered: string, source: string }> = [
  { name: 'plain text', rendered: 'AskaPatient med|ication reviews', source: 'AskaPatient med|ication reviews' },
  { name: 'start of plain text', rendered: '|1,250 posts', source: '|1,250 posts' },
  { name: 'end of plain text', rendered: '1,250 posts|', source: '1,250 posts|' },
  { name: 'bold text', rendered: 'Bo|ld cell', source: '**Bo|ld** cell' },
  { name: 'start of bold text', rendered: '|Bold cell', source: '**|Bold** cell' },
  { name: 'after bold text', rendered: 'Bold| cell', source: '**Bold|** cell' },
  { name: 'text after bold text', rendered: 'Bold c|ell', source: '**Bold** c|ell' },
  { name: 'italic text', rendered: 'some it|alic', source: 'some *it|alic*' },
  { name: 'link text', rendered: 'a li|nk here', source: 'a [li|nk](https://example.com) here' },
  { name: 'after a link', rendered: 'a link h|ere', source: 'a [link](https://example.com) h|ere' },
  { name: 'escaped characters', rendered: '\\~101k w|ords', source: '\\~101k w|ords' },
  { name: 'HTML entities', rendered: '& m|ore', source: '&amp; m|ore' },
  { name: 'line breaks', rendered: 'firstsec|ond', source: 'first<br>sec|ond' },
  { name: 'repeated words', rendered: 'drug, drug, dr|ug', source: 'drug, drug, dr|ug' },
  { name: 'inline code', rendered: 'some co|de', source: 'some `co|de`' }
]

describe('TableEditor#mapRenderedOffsetToSource()', function () {
  for (const test of tests) {
    it(`maps a click into ${test.name}`, function () {
      const [ rendered, renderedOffset ] = marked(test.rendered)
      const [ source, expected ] = marked(test.source)
      assert.equal(mapRenderedOffsetToSource(rendered, source, renderedOffset), expected)
    })
  }

  it('maps clicks into rendered citations next to the citation', function () {
    const source = 'See [@doe2020] here'
    const rendered = 'See (Doe 2020) here'
    const offset = mapRenderedOffsetToSource(rendered, source, rendered.indexOf('2020'))
    assert.ok(offset >= source.indexOf('[') && offset <= source.indexOf(']') + 1, `Offset ${offset} is outside the citation`)
    assert.equal(mapRenderedOffsetToSource(rendered, source, rendered.indexOf('here') + 2), source.indexOf('here') + 2)
  })

  it('maps clicks into an empty cell to its start', function () {
    assert.equal(mapRenderedOffsetToSource(' ', '', 1), 0)
  })

  it('keeps the offset within the source for very long cells', function () {
    const source = '**' + 'word '.repeat(400) + '**'
    const rendered = 'word '.repeat(400)
    assert.equal(mapRenderedOffsetToSource(rendered, source, 7), 9)
    assert.equal(mapRenderedOffsetToSource(rendered, source, rendered.length + 10), source.length - 2)
  })
})
