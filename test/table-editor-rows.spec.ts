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

import { alignTables, normalizeTablePadding } from 'source/common/modules/markdown-editor/table-editor/commands/tables'
import { remark } from 'remark'
import remarkGfm from 'remark-gfm'
import remarkLintTableCellPadding from 'remark-lint-table-cell-padding'

const TABLE = '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |'

const tableTests: Array<{
  desc: string
  cursor: number
  newRowLine: number
  column: number
}> = [
  {
    desc: 'in the last row',
    cursor: 36, // inside "3" in the last row
    newRowLine: 5,
    column: 2
  },
  {
    desc: 'at the very end of the document',
    // The old code shifted the selection by the line length, which landed
    // outside the document and threw "Selection points outside of document".
    cursor: TABLE.length,
    newRowLine: 5,
    column: 5 // the last editable cell
  },
  {
    desc: 'in the header row',
    cursor: 2,
    newRowLine: 3, // the new row goes after the delimiter, not after the header
    column: 2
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
      strictEqual(line.text, '|  |  |')
      strictEqual(state.selection.main.head, line.from + column)
    })
  }

  it('creates a compact row even when the previous row includes a literal pipe and extra padding', () => {
    const table = '| A | B |\n| --- | --- |\n|   a \\| b   |          next        |'
    const { state } = runTableCommand(table, table.indexOf('next'), addRowAfter)
    const row = state.doc.line(4)
    strictEqual(row.text, '|  |  |')
    strictEqual(state.selection.main.head, row.from + 5)
    strictEqual(state.doc.line(3).text, table.split('\n')[2])
  })

  it('inserts below the delimiter when a header-only table ends the document', () => {
    const table = '| A | B |\n| --- | --- |'
    const { state } = runTableCommand(table, table.indexOf('A'), addRowAfter)
    strictEqual(state.doc.toString(), table + '\n|  |  |')
  })
})

describe('TableEditor#addRowBefore()', () => {
  it('places the cursor in the same column even when removing old padding from the new row', () => {
    const table = '| A | B |\n| --- | --- |\n|        existing    |     next      |'
    const { state } = runTableCommand(table, table.indexOf('next'), addRowBefore)
    const row = state.doc.line(3)
    strictEqual(row.text, '|  |  |')
    strictEqual(state.selection.main.head, row.from + 5)
  })
})

describe('TableEditor#normalizeTablePadding()', () => {
  it('fixes the reported lint warning while preserving citations, empty cells, and column alignment', async () => {
    const table = [
      '| Name | Version | Work | Note |',
      '|:------|------:|:------------|:-------:|',
      '|   Claude [@ClaudeAIAssistant]  |  |          add additional features to Zettlr editor and enable quarto book editing          |     |',
      '|  Claude [@ClaudeAIAssistant]  |  |          review for errors and inconsistencies          |     |',
      '|  ChatGPT [@ChatGPTReleaseNotes] |  |  code review of code produced by Claude (see other entries)  |     |',
      '|  ChatGPT [@ChatGPTReleaseNotes] |  |       review for errors and inconsistencies      |     |'
    ].join('\n')
    const lint = remark().use(remarkGfm).use(remarkLintTableCellPadding, 'consistent')
    const { messages } = await lint.process(table)
    strictEqual(messages.some(({ message }) => message.includes('Unexpected `10` spaces between cell edge and content')), true)

    const { changed, state } = runTableCommand(table, table.indexOf('additional'), normalizeTablePadding)
    strictEqual(changed, true)
    deepStrictEqual(state.doc.toString().split('\n'), [
      '| Name | Version | Work | Note |',
      '| :------ | ------: | :------------ | :-------: |',
      '| Claude [@ClaudeAIAssistant] |  | add additional features to Zettlr editor and enable quarto book editing |  |',
      '| Claude [@ClaudeAIAssistant] |  | review for errors and inconsistencies |  |',
      '| ChatGPT [@ChatGPTReleaseNotes] |  | code review of code produced by Claude (see other entries) |  |',
      '| ChatGPT [@ChatGPTReleaseNotes] |  | review for errors and inconsistencies |  |'
    ])
    deepStrictEqual((await lint.process(state.doc.toString())).messages, [])
    const aligned = runTableCommand(table, table.indexOf('additional'), alignTables)
    deepStrictEqual((await lint.process(aligned.state.doc.toString())).messages, [])
    strictEqual(runTableCommand(state.doc.toString(), state.selection.main.head, normalizeTablePadding).changed, false)
  })
})
