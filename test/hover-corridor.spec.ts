/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Hover corridor tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * Description:     Tests the area in which a hover tooltip stays open while the
 *                  pointer travels towards it.
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { inCorridor } from '../source/common/modules/markdown-editor/tooltips/hover-corridor'

describe('Hover corridor', function () {
  // A tooltip above and to the right of the hovered text
  const tooltip = { left: 300, top: 100, right: 600, bottom: 200 }
  const anchor = { x: 150, y: 320 }

  it('includes points on the way from the hovered text to the tooltip', function () {
    assert.equal(inCorridor({ x: 225, y: 260 }, anchor, tooltip), true)
    assert.equal(inCorridor({ x: 300, y: 210 }, anchor, tooltip), true)
    assert.equal(inCorridor({ x: 160, y: 315 }, anchor, tooltip), true)
  })

  it('excludes points moving away from the tooltip', function () {
    assert.equal(inCorridor({ x: 100, y: 320 }, anchor, tooltip), false)
    assert.equal(inCorridor({ x: 150, y: 380 }, anchor, tooltip), false)
    assert.equal(inCorridor({ x: 400, y: 320 }, anchor, tooltip), false)
    assert.equal(inCorridor({ x: 150, y: 120 }, anchor, tooltip), false)
  })
})
