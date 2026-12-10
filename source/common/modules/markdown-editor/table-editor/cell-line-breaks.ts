/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Table cell line breaks
 * CVM-Role:        View
 * License:         GNU GPL v3
 *
 * Description:     Inserts and displays soft breaks in Markdown table cells.
 *
 * END HEADER
 */

import { syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import { Decoration, type Command, type DecorationSet, WidgetType } from '@codemirror/view'

export const insertCellLineBreak: Command = view => {
  if (view.state.readOnly) {
    return false
  }
  view.dispatch(view.state.replaceSelection('<br>'), { scrollIntoView: true, userEvent: 'input' })
  return true
}

class CellLineBreak extends WidgetType {
  get lineBreaks (): number {
    return 1
  }

  toDOM (): HTMLElement {
    const span = document.createElement('span')
    span.appendChild(document.createElement('br'))
    return span
  }
}

const lineBreak = Decoration.replace({ widget: new CellLineBreak() })

export function cellLineBreakDecorations (state: EditorState, from: number, to: number): DecorationSet {
  const decorations: Array<Range<Decoration>> = []
  syntaxTree(state).iterate({
    from,
    to,
    enter (node) {
      if (node.name === 'HTMLTag' && node.from >= from && node.to <= to &&
        /^<br\s*\/?>$/i.test(state.sliceDoc(node.from, node.to))) {
        decorations.push(lineBreak.range(node.from, node.to))
      }
    }
  })
  return Decoration.set(decorations)
}
