/* eslint-disable no-undef */
/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Table editor row command tests
 * CVM-Role:        TESTING
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     This file tests the row commands of the table editor.
 *
 * END HEADER
 */

import { deepStrictEqual, strictEqual } from 'assert'
import { EditorState, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import markdownParser from 'source/common/modules/markdown-editor/parser/markdown-parser'
import { addRowAfter, addRowBefore } from 'source/common/modules/markdown-editor/table-editor/commands/rows'
import { alignTables } from 'source/common/modules/markdown-editor/table-editor/commands/tables'
import { remark } from 'remark'
import remarkGfm from 'remark-gfm'
import remarkLintTableCellPadding from 'remark-lint-table-cell-padding'

const TABLE = '| A   | B   |\n| --- | --- |\n| 1   | 2   |\n| 3   | 4   |'

const tableTests: Array<{
  desc: string
  cursor: number
  newRowLine: number
  column: number
}> = [
  {
    desc: 'in the last row',
    cursor: TABLE.indexOf('3'),
    newRowLine: 5,
    column: 4
  },
  {
    desc: 'at the very end of the document',
    // The old code shifted the selection by the line length, which landed
    // outside the document and threw "Selection points outside of document".
    cursor: TABLE.length,
    newRowLine: 5,
    column: 10
  },
  {
    desc: 'in the header row',
    cursor: 2,
    newRowLine: 3, // the new row goes after the delimiter, not after the header
    column: 4
  }
]

function runTableCommand (doc: string, cursor: number, command: (view: EditorView) => boolean): { changed: boolean, state: EditorState } {
  let state = EditorState.create({
    doc,
    selection: { anchor: cursor },
    extensions: [ markdownParser() ]
  })
  const target = {
    get state () { return state },
    dispatch (...specs: TransactionSpec[]) {
      state = state.update(...specs).state
    }
  } as unknown as EditorView

  return { changed: command(target), state }
}

describe('TableEditor#addRowAfter()', function () {
  for (let i = 0; i < tableTests.length; i++) {
    const { desc, cursor, newRowLine, column } = tableTests[i]
    it(`Should place the cursor in the new row when the cursor is ${desc}`, function () {
      const { changed, state } = runTableCommand(TABLE, cursor, addRowAfter)

      strictEqual(changed, true)
      const line = state.doc.line(newRowLine)
      strictEqual(line.text, '|     |     |')
      strictEqual(state.selection.main.head, line.from + column)
    })
  }

  it('inserts below the delimiter when a header-only table ends the document', () => {
    const table = TABLE.split('\n').slice(0, 2).join('\n')
    const { state } = runTableCommand(table, table.indexOf('A'), addRowAfter)
    strictEqual(state.doc.toString(), table + '\n|     |     |')
  })
})

describe('TableEditor#addRowBefore()', () => {
  it('keeps columns aligned when a cell contains an escaped pipe', () => {
    const table = '| A      | B    |\n| ------ | ---- |\n| a \\| b | next |'
    const { state } = runTableCommand(table, table.indexOf('next'), addRowBefore)
    const row = state.doc.line(3)
    strictEqual(row.text, '|        |      |')
    strictEqual(state.selection.main.head, row.from + 13)
  })
})

describe('TableEditor#alignTables()', () => {
  it('fixes the reported lint warning while lining up pipes and retaining the cursor and cell text', async () => {
    const rows = [
      '| Name | Version | Work | Note |',
      '|:------|------:|:------------|:-------:|',
      '|   Claude [@ClaudeAIAssistant]  |  |          add additional features to Zettlr editor and enable quarto book editing          |     |',
      '|  Claude [@ClaudeAIAssistant]  |  |          review for errors and inconsistencies          |     |',
      '|  ChatGPT [@ChatGPTReleaseNotes] |  |  code review of code produced by Claude (see other entries)  |     |',
      '|  ChatGPT [@ChatGPTReleaseNotes] |  |       review for errors and inconsistencies      |     |'
    ]
    const table = rows.join('\n')
    const lint = remark().use(remarkGfm).use(remarkLintTableCellPadding, 'consistent')
    const { messages } = await lint.process(table)
    strictEqual(messages.some(({ message }) => message.includes('Unexpected `10` spaces between cell edge and content')), true)

    const { changed, state } = runTableCommand(table, table.indexOf('additional'), alignTables)
    const aligned = state.sliceDoc()
    const alignedRows = aligned.split('\n')
    const pipes = (row: string): number[] => [...row.matchAll(/\|/g)].map(({ index }) => index)
    strictEqual(changed, true)
    strictEqual(state.selection.main.head, aligned.indexOf('additional'))
    for (const [ index, row ] of alignedRows.entries()) {
      deepStrictEqual(pipes(row), pipes(alignedRows[0]))
      if (index !== 1) {
        deepStrictEqual(row.split('|').map(cell => cell.trim()), rows[index].split('|').map(cell => cell.trim()))
      }
    }
    deepStrictEqual(alignedRows[1].match(/:?-+:?/g)?.map(cell => cell.replace(/-+/g, '-')), [ ':-', '-:', ':-', ':-:' ])
    deepStrictEqual((await lint.process(aligned)).messages, [])
    strictEqual(runTableCommand(aligned, state.selection.main.head, alignTables).changed, false)
  })
})
