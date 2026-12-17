/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        buildPipeMarkdownTable
 * CVM-Role:        Utility Function
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     This module contains a utility function to generate a pipe
 *                  table from scratch.
 *
 * END HEADER
 */

export type PipeTableAlignment = 'center'|'left'|'right'|null

/** The minimum width leaves room for the delimiter's dashes and alignment marks. */
export function pipeTableColumnWidths (rows: string[][]): number[] {
  const widths: number[] = Array(rows[0].length).fill(3)
  for (const row of rows) {
    row.forEach((cell, column) => {
      widths[column] = Math.max(widths[column], cell.length)
    })
  }
  return widths
}

export function pipeTableCellPadding (length: number, width: number, alignment: PipeTableAlignment): [string, string] {
  const extra = width - length
  const left = alignment === 'right' ? extra : alignment === 'center' ? Math.floor(extra / 2) : 0
  return [ ' '.repeat(left + 1), ' '.repeat(extra - left + 1) ]
}

export function buildPipeTableDelimiter (widths: number[], alignment: PipeTableAlignment[]): string {
  const cells = widths.map((width, column) => {
    switch (alignment[column]) {
      case 'left': return ':' + '-'.repeat(width - 1)
      case 'right': return '-'.repeat(width - 1) + ':'
      case 'center': return ':' + '-'.repeat(width - 2) + ':'
      default: return '-'.repeat(width)
    }
  })
  return `| ${cells.join(' | ')} |`
}

export function buildPipeMarkdownTable (ast: string[][], colAlignment: PipeTableAlignment[]): string {
  if (ast.length < 2) {
    throw new Error('Cannot build pipe table: Must have at least two rows.')
  }

  const widths = pipeTableColumnWidths(ast)
  const rows = ast.map(row => {
    const cells = row.map((cell, column) => {
      const [ before, after ] = pipeTableCellPadding(cell.length, widths[column], colAlignment[column])
      return before + cell + after
    })
    return `|${cells.join('|')}|`
  })
  rows.splice(1, 0, buildPipeTableDelimiter(widths, colAlignment))
  return rows.join('\n')
}
