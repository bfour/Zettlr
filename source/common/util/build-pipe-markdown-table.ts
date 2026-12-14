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

export function buildPipeMarkdownRow (cells: string[]): string {
  return `| ${cells.join(' | ')} |`
}

export function buildPipeMarkdownTable (ast: string[][], colAlignment: Array<'center'|'left'|'right'|null>): string {
  if (ast.length < 2) {
    throw new Error('Cannot build pipe table: Must have at least two rows.')
  }

  const rows = ast.map(buildPipeMarkdownRow)
  const delimiters = ast[0].map((_, index) => {
    switch (colAlignment[index]) {
      case 'left': return ':---'
      case 'right': return '---:'
      case 'center': return ':---:'
      default: return '---'
    }
  })
  rows.splice(1, 0, buildPipeMarkdownRow(delimiters))
  return rows.join('\n')
}
