/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Pipe table layout changes
 * CVM-Role:        Utility Functions
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     Align Markdown pipe tables without replacing cell contents.
 *
 * END HEADER
 */

import { syntaxTree } from '@codemirror/language'
import { Annotation, Transaction, type ChangeSpec, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { buildPipeTableDelimiter, pipeTableCellPadding, pipeTableColumnWidths } from '@common/util/build-pipe-markdown-table'
import type { Table } from '../../../markdown-utils/markdown-ast'
import { parseTableNode } from '../../../markdown-utils/markdown-ast/parse-table-node'
import { getTableNodes } from './table-nodes'

export const pipeTableLayout = Annotation.define<boolean>()

/** Change only padding and delimiters so selections and references inside cells stay mapped. */
export function pipeTableLayoutChanges (state: EditorState, node: SyntaxNode, table: Table): ChangeSpec[] {
  if (table.tableType !== 'pipe' || !table.rows.every(row => row.cells.length === table.alignment.length)) {
    return []
  }
  const delimiter = node.getChild('TableDelimiter')
  if (delimiter === null) {
    return []
  }

  const widths = pipeTableColumnWidths(table.rows.map(row => row.cells.map(cell => cell.textContent)))
  const changes: Array<{ from: number, to: number, insert: string }> = []

  for (const row of table.rows) {
    row.cells.forEach(({ from, to, padding }, column) => {
      const [ before, after ] = pipeTableCellPadding(to - from, widths[column], table.alignment[column])
      const left = padding.from > 0 && state.sliceDoc(padding.from - 1, padding.from) === '|' ? before : '|' + before
      const right = state.doc.sliceString(padding.to, padding.to + 1) === '|' ? after : after + '|'
      if (from === to) {
        changes.push({ from: padding.from, to: padding.to, insert: left + right })
      } else {
        changes.push({ from: padding.from, to: from, insert: left })
        changes.push({ from: to, to: padding.to, insert: right })
      }
    })
  }
  changes.push({ from: delimiter.from, to: delimiter.to, insert: buildPipeTableDelimiter(widths, table.alignment) })
  return changes.filter(({ from, to, insert }) => state.sliceDoc(from, to) !== insert)
}

/** Reflow the table after the widget update that closed the edited cell. */
export function alignEditedPipeTable (view: EditorView, position: number): void {
  const doc = view.state.doc
  queueMicrotask(() => {
    if (view.state.doc !== doc || !view.dom.isConnected) {
      return
    }

    const node = getTableNodes(syntaxTree(view.state)).find(table => table.from <= position && position <= table.to)
    if (node === undefined) {
      return
    }
    const table = parseTableNode(node, doc.toString())
    if (table.type !== 'Table') {
      return
    }

    const changes = pipeTableLayoutChanges(view.state, node, table)
    if (changes.length > 0) {
      view.dispatch({ changes, annotations: [ pipeTableLayout.of(true), Transaction.addToHistory.of(false) ] })
    }
  })
}
