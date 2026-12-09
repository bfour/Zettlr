/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        hoverCorridor
 * CVM-Role:        View
 * License:         GNU GPL v3
 *
 * Description:     Keeps an interactive hover tooltip open while the pointer
 *                  travels from the hovered text towards the tooltip.
 *
 * END HEADER
 */

import { ViewPlugin, type EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

interface Point { x: number, y: number }

/**
 * CodeMirror closes a hover tooltip as soon as the pointer moves off the
 * hovered range without being over the tooltip. If the tooltip is placed away
 * from the range (e.g., shifted sideways to fit into the window), the pointer
 * crosses other text on the way, and the tooltip closes before it can be
 * clicked. This tolerance is in pixels around the tooltip.
 */
const TOOLTIP_MARGIN = 4

/**
 * Whether `p` lies within the triangle `a`, `b`, `c` (inclusive).
 */
function inTriangle (p: Point, a: Point, b: Point, c: Point): boolean {
  const cross = (u: Point, v: Point, w: Point): number => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x)
  const d1 = cross(a, b, p)
  const d2 = cross(b, c, p)
  const d3 = cross(c, a, p)
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0
  return !(hasNegative && hasPositive)
}

/**
 * Whether `p` lies within the corridor between `anchor` (outside the rect) and
 * the rect, i.e., the convex hull of the anchor and the rect's corners.
 */
export function inCorridor (p: Point, anchor: Point, rect: { left: number, top: number, right: number, bottom: number }): boolean {
  const corners: Point[] = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom }
  ]
  return corners.some((corner, i) => inTriangle(p, anchor, corner, corners[(i + 1) % 4]))
}

/**
 * Creates an extension that keeps a hover tooltip open while the pointer moves
 * from the hovered text towards it. Moving anywhere else still closes it.
 *
 * @param   {string}                    tooltipSelector  Selects the open tooltip
 * @param   {(view, pos) => boolean}   isHoverTarget    Whether the document
 *                                                       position is part of a
 *                                                       range that shows it
 */
export function hoverCorridor (
  tooltipSelector: string,
  isHoverTarget: (view: EditorView, pos: number) => boolean
): Extension {
  return ViewPlugin.fromClass(class {
    // The last pointer position over the hovered text
    anchor: Point|null = null

    constructor (readonly view: EditorView) {
      // Listen in the capture phase, so that we run before CodeMirror's own
      // hover handler (registered for the bubbling phase on the same element)
      // and can withhold events from it.
      view.dom.addEventListener('mousemove', this.onMove, true)
    }

    onMove = (event: MouseEvent): void => {
      const tooltip = this.view.dom.querySelector(tooltipSelector)
      if (tooltip === null || event.buttons !== 0) {
        this.anchor = null
        return
      }

      const point = { x: event.clientX, y: event.clientY }
      const box = tooltip.getBoundingClientRect()
      const rect = {
        left: box.left - TOOLTIP_MARGIN,
        top: box.top - TOOLTIP_MARGIN,
        right: box.right + TOOLTIP_MARGIN,
        bottom: box.bottom + TOOLTIP_MARGIN
      }

      if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) {
        this.anchor = null // Over the tooltip, which keeps it open anyway
        return
      }

      const pos = this.view.posAtCoords(point)
      if (pos !== null && isHoverTarget(this.view, pos)) {
        this.anchor = point
        return
      }

      if (this.anchor !== null && inCorridor(point, this.anchor, rect)) {
        // On the way to the tooltip: don't let CodeMirror close it.
        event.stopImmediatePropagation()
        return
      }

      this.anchor = null
    }

    destroy (): void {
      this.view.dom.removeEventListener('mousemove', this.onMove, true)
    }
  })
}
