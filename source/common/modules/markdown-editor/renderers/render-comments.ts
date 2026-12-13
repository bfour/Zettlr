import { StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet, WidgetType } from '@codemirror/view'
import { trans } from '@common/i18n-renderer'
import { documentCommentsField } from '../util/document-comments'

const hiddenComment = Decoration.replace({ inclusive: false })
const annotation = Decoration.mark({ class: 'cm-annotated-text' })

class CommentMarker extends WidgetType {
  constructor (readonly text: string) {
    super()
  }

  eq (other: CommentMarker): boolean {
    return this.text === other.text
  }

  toDOM (): HTMLElement {
    const marker = document.createElement('span')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'cm-comment-marker'
    button.title = trans('Comment')
    button.setAttribute('aria-label', button.title)

    const icon = document.createElement('cds-icon')
    icon.setAttribute('shape', 'chat-bubble')
    icon.setAttribute('aria-hidden', 'true')
    button.appendChild(icon)

    const preview = document.createElement('span')
    preview.className = 'cm-comment-preview'
    preview.popover = 'auto'
    preview.tabIndex = 0
    preview.setAttribute('role', 'note')
    preview.setAttribute('aria-label', button.title)
    preview.textContent = this.text || trans('Empty comment')

    button.popoverTargetElement = preview
    marker.append(button, preview)
    return marker
  }
}

function decorateComments (state: EditorState): DecorationSet {
  const decorations = []
  for (const comment of state.field(documentCommentsField)) {
    if (comment.annotation === true) {
      // Annotation metadata is stored on its own line. Hide its line break too.
      const anchor = comment.anchor
      if (anchor !== undefined && anchor.from < anchor.to) {
        decorations.push(annotation.range(anchor.from, anchor.to))
        decorations.push(Decoration.widget({ widget: new CommentMarker(comment.text), side: -1 }).range(anchor.to))
      }
      const line = state.doc.lineAt(comment.from)
      const start = line.from === comment.from ? Math.max(0, comment.from - 1) : comment.from
      decorations.push(hiddenComment.range(start, comment.to))
    } else if (!state.selection.ranges.some(({ from, to }) => from <= comment.to && to >= comment.from)) {
      // Let the cursor approach a hidden range from either side so it is editable.
      decorations.push(Decoration.replace({
        widget: new CommentMarker(comment.text), inclusive: false
      }).range(comment.from, comment.to))
    }
  }
  return Decoration.set(decorations, true)
}

export const commentDecorations = StateField.define<DecorationSet>({
  create: decorateComments,
  update (decorations, transaction) {
    if (transaction.docChanged || transaction.selection !== undefined ||
      transaction.startState.field(documentCommentsField) !== transaction.state.field(documentCommentsField)) {
      return decorateComments(transaction.state)
    }
    return decorations
  },
  provide: field => EditorView.decorations.from(field)
})

export const renderComments = [
  commentDecorations,
  EditorView.baseTheme({
    '.cm-annotated-text': { backgroundColor: 'color-mix(in srgb, #e5a624 22%, transparent)' }
  })
]
