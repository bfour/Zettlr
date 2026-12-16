import assert from 'node:assert/strict'
import { EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { dispatchFromSubview, maybeDispatchToSubview } from '../source/common/modules/markdown-editor/table-editor/util/data-exchange'

describe('Table editor synchronization', () => {
  const requestFrame = window.requestAnimationFrame
  const cancelFrame = window.cancelAnimationFrame

  before(() => {
    window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 0)
    window.cancelAnimationFrame = id => window.clearTimeout(id)
  })

  after(() => {
    window.requestAnimationFrame = requestFrame
    window.cancelAnimationFrame = cancelFrame
  })

  it('mirrors cell edits across views before inserting a citation', () => {
    const doc = '| A | B |\n|---|---|\n| @ | other |'
    const subviews: EditorView[] = []
    const main = new EditorView({
      state: EditorState.create({
        doc,
        extensions: [EditorView.updateListener.of(update => {
          for (const tr of update.transactions) {
            for (const subview of subviews) {
              assert.equal(maybeDispatchToSubview(subview, tr, update.view), true)
            }
          }
        })]
      })
    })
    const origin = new EditorView({ state: EditorState.create({ doc }), dispatch: dispatchFromSubview(main) })
    const sibling = new EditorView({ state: EditorState.create({ doc }), dispatch: dispatchFromSubview(main) })
    subviews.push(origin, sibling)

    try {
      const start = doc.indexOf('@')
      origin.dispatch({ changes: { from: start + 1, insert: 'sm' } })
      assert.ok(sibling.state.doc.eq(main.state.doc))

      main.dispatch({ changes: { from: start, to: start + 3, insert: '[@smith2024]' } })
      assert.equal(sibling.state.doc.toString(), '| A | B |\n|---|---|\n| [@smith2024] | other |')
      assert.ok(origin.state.doc.eq(sibling.state.doc))
    } finally {
      sibling.destroy()
      origin.destroy()
      main.destroy()
    }
  })

  it('mirrors pointer selections without marking them as pointer selections', () => {
    // A pointer selection makes the receiving view write its selection into
    // the DOM, which would move the focus away from the clicked table cell.
    const doc = '| A | B |\n|---|---|\n| one | two |'
    const userEvents: Array<string|undefined> = []
    const main = new EditorView({
      state: EditorState.create({
        doc,
        extensions: [EditorView.updateListener.of(update => {
          for (const tr of update.transactions) {
            userEvents.push(tr.annotation(Transaction.userEvent))
          }
        })]
      })
    })
    const subview = new EditorView({ state: EditorState.create({ doc }), dispatch: dispatchFromSubview(main) })

    try {
      const pos = doc.indexOf('two') + 1
      subview.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' })
      assert.equal(main.state.selection.main.head, pos)
      assert.deepEqual(userEvents, ['select'])

      const typed = doc.indexOf('one') + 3
      subview.dispatch({ changes: { from: typed, insert: '!' }, selection: { anchor: typed + 1 }, userEvent: 'input.type' })
      assert.equal(main.state.doc.toString(), subview.state.doc.toString())
      assert.deepEqual(userEvents, [ 'select', 'input.type' ])
    } finally {
      subview.destroy()
      main.destroy()
    }
  })

  it('detects an outdated subview before dispatching changes', () => {
    const main = new EditorView({ state: EditorState.create({ doc: '@sm' }) })
    const subview = new EditorView({ state: EditorState.create({ doc: '@' }), dispatch: dispatchFromSubview(main) })
    try {
      const citation = main.state.update({ changes: { from: 0, to: 3, insert: '[@smith2024]' } })
      assert.equal(maybeDispatchToSubview(subview, citation, main), false)
      assert.equal(subview.state.doc.toString(), '@')
    } finally {
      subview.destroy()
      main.destroy()
    }
  })
})
