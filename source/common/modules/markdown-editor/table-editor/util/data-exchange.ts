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

/**
 * Applies a transaction that `origin` has already applied to `target` as well.
 *
 * @param   {EditorView}   target  The view that should mirror the transaction
 * @param   {Transaction}  tr      The transaction
 * @param   {EditorView}   origin  The view that already applied it
 */
function mirrorTransaction (target: EditorView, tr: Transaction, origin: EditorView): void {
  if (!tr.docChanged && tr.isUserEvent('select.pointer')) {
    // A view that receives a pointer selection writes that selection into the
    // DOM even if it is not focused. In Chromium, this moves the focus into
    // that view, away from the view the user actually clicked into. E.g., a
    // click into the table cell that is being edited would focus the main view
    // which then draws its cursor across the entire cell. Since the target
    // only mirrors the selection, dispatch it as a regular selection instead.
    target.dispatch({
      selection: tr.selection,
      effects: tr.effects,
      scrollIntoView: tr.scrollIntoView,
      annotations: syncAnnotation.of(origin),
      userEvent: 'select'
    })
  } else {
    target.dispatch(tr, mirrorAnnotations(tr, origin))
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
      mirrorTransaction(mainView, tr, subview)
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
    mirrorTransaction(subview, tr, origin)
  }
  return true
}
