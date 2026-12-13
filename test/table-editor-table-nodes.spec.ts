/* eslint-disable no-undef */
/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Table editor table node lookup tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * Description:     Tests which tables the table editor picks up.
 *
 * END HEADER
 */

import { deepStrictEqual } from 'assert'
import { EditorState } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import markdownParser from 'source/common/modules/markdown-editor/parser/markdown-parser'
import { getTableNodes } from 'source/common/modules/markdown-editor/table-editor/util/table-nodes'

const TABLE = '| A | B |\n|---|---|\n| 1 | 2 |'

function tableStarts (doc: string): number[] {
  const state = EditorState.create({ doc, extensions: [markdownParser()] })
  const tree = ensureSyntaxTree(state, state.doc.length, 5000)!
  return getTableNodes(tree).map(node => node.from)
}

describe('TableEditor#getTableNodes()', function () {
  it('finds top-level tables', function () {
    deepStrictEqual(tableStarts(`Text\n\n${TABLE}\n`), [6])
  })

  it('finds tables inside Pandoc divs', function () {
    const doc = `::: {lang="de"}\n<!-- note -->\n\n${TABLE}\n\n: {tbl-colwidths="[50,50]"}\n:::\n`
    deepStrictEqual(tableStarts(doc), [doc.indexOf('| A')])
  })

  it('finds tables inside nested Pandoc divs', function () {
    const doc = `:::: outer\n::: inner\n${TABLE}\n:::\n::::\n`
    deepStrictEqual(tableStarts(doc), [doc.indexOf('| A')])
  })

  it('ignores tables inside blockquotes', function () {
    deepStrictEqual(tableStarts(`> ${TABLE.replace(/\n/g, '\n> ')}\n`), [])
  })
})
