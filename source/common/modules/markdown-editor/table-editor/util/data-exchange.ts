/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Data exchange functions
 * CVM-Role:        Utility Function
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     This file contains the data exchange functionality to
 *                  exchange transaction data between a subview of the table
 *                  editor, and the main view.
 *
 * END HEADER
 */

import { Annotation, Transaction, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

/** The view that already applied the transaction. */
export const syncAnnotation = Annotation.define<EditorView>()

function mirrorAnnotations (tr: Transaction, origin: EditorView): TransactionSpec {
  return {
    annotations: syncAnnotation.of(origin),
    userEvent: tr.annotation(Transaction.userEvent)
  }
}

export function dispatchFromSubview (mainView: EditorView): (tr: Transaction, subview: EditorView) => void {
  return (tr, subview) => {
    const origin = tr.annotation(syncAnnotation)
    if (origin === undefined && !mainView.state.doc.eq(tr.startState.doc)) {
      return
    }

    subview.update([tr])
    if (origin === undefined && (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0)) {
      mainView.dispatch(tr, mirrorAnnotations(tr, subview))
    }
  }
}

/** Returns false when the cell needs to be recreated from the main view. */
export function maybeDispatchToSubview (subview: EditorView, tr: Transaction, mainView: EditorView): boolean {
  const origin = tr.annotation(syncAnnotation) ?? mainView
  if (origin === subview) {
    return true
  }
  if (!subview.state.doc.eq(tr.startState.doc)) {
    return false
  }
  if (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0) {
    subview.dispatch(tr, mirrorAnnotations(tr, origin))
  }
  return true
}
