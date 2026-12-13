/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        getTableNodes
 * CVM-Role:        Utility function
 * License:         GNU GPL v3
 *
 * Description:     Finds the tables that the table editor can render.
 *
 * END HEADER
 */

import type { SyntaxNode, Tree } from '@lezer/common'

/**
 * Returns all Table nodes that sit at the top level of the document or inside
 * Pandoc divs (`::: {lang="de"}`), which do not prefix their lines. Tables in
 * lists or blockquotes are left out, since their line prefixes would end up
 * inside the table cells.
 *
 * @param   {Tree}          tree  The syntax tree of the document
 *
 * @return  {SyntaxNode[]}        The table nodes in document order
 */
export function getTableNodes (tree: Tree): SyntaxNode[] {
  const tables: SyntaxNode[] = []
  const collect = (parent: SyntaxNode): void => {
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      if (child.name === 'Table') {
        tables.push(child)
      } else if (child.name === 'PandocDiv') {
        collect(child)
      }
    }
  }
  collect(tree.topNode)
  return tables
}
