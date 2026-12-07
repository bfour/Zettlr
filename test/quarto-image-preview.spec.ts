/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Quarto image preview tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { quartoImagePreviewSources } from '../source/common/quarto/image-preview'
import markdownParser from '../source/common/modules/markdown-editor/parser/markdown-parser'
import { quartoSectionsField, quartoSectionsUpdate } from '../source/common/modules/markdown-editor/plugins/quarto-sections'
import { renderImages } from '../source/common/modules/markdown-editor/renderers/render-images'
import { configField, configUpdateEffect } from '../source/common/modules/markdown-editor/util/configuration'

describe('Quarto image previews', () => {
  const originalRequestFrame = window.requestAnimationFrame
  const originalCancelFrame = window.cancelAnimationFrame
  let view: EditorView|undefined

  before(() => {
    window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 0)
    window.cancelAnimationFrame = id => window.clearTimeout(id)
  })

  after(() => {
    window.requestAnimationFrame = originalRequestFrame
    window.cancelAnimationFrame = originalCancelFrame
  })

  afterEach(() => {
    view?.destroy()
    view = undefined
  })

  it('preserves explicit filenames and remote URLs', () => {
    for (const url of [ 'safe-file:///book/design.pdf', 'safe-file:///book/design%2Epng', 'https://example.org/design' ]) {
      assert.deepEqual(quartoImagePreviewSources(url), [url])
    }
  })

  it('prefers SVG and resolves fallback filenames in the same directory', () => {
    const url = 'safe-file:///book.v1/generated/study%20design#figure'
    assert.deepEqual(quartoImagePreviewSources(url).slice(0, 3), [
      url,
      'safe-file:///book.v1/generated/study%20design.svg#figure',
      'safe-file:///book.v1/generated/study%20design.png#figure'
    ])
    assert.ok(!quartoImagePreviewSources(url).some(source => source.endsWith('.pdf#figure')))
  })

  it('retries a missing image when the editor recognizes the chapter as part of a book', () => {
    view = new EditorView({
      state: EditorState.create({
        doc: 'Chapter introduction\n\n![Study design](../generated/fig_design){#fig-design width="100%"}',
        extensions: [ markdownParser(), configField, quartoSectionsField, renderImages ]
      })
    })
    view.dispatch({ effects: configUpdateEffect.of({
      metadata: { path: '/book/chapters/methods.qmd', id: '', library: '' }
    }) })

    const original = 'safe-file:///book/generated/fig_design'
    const ordinaryImage = view.dom.querySelector<HTMLImageElement>('figure.image-preview img')!
    assert.equal(ordinaryImage.src, original)
    ordinaryImage.dispatchEvent(new window.Event('error'))
    assert.match(ordinaryImage.src, /^data:image\/png/)

    view.dispatch({ effects: quartoSectionsUpdate.of(new Map()) })
    const quartoImage = view.dom.querySelector<HTMLImageElement>('figure.image-preview img')!
    assert.equal(quartoImage.src, original)
    quartoImage.dispatchEvent(new window.Event('error'))
    assert.equal(quartoImage.src, `${original}.svg`)
    quartoImage.dispatchEvent(new window.Event('error'))
    assert.equal(quartoImage.src, `${original}.png`)
    assert.match(view.state.doc.toString(), /\(\.\.\/generated\/fig_design\)/)
  })
})
