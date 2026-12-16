/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Cell click position utilities
 * CVM-Role:        Utility Functions
 * License:         GNU GPL v3
 *
 * Description:     Functions that translate a mouse click into a rendered
 *                  (non-editing) table cell into the corresponding offset in
 *                  the Markdown source of that cell.
 *
 * END HEADER
 */

/**
 * Above this number of character comparisons, we fall back to a greedy
 * alignment instead of computing the longest common subsequence. Table cells
 * are short, so this limit should only be reached in exceptional cases.
 */
const MAX_LCS_CELLS = 1_000_000

/**
 * How far ahead the greedy fallback alignment looks for a rendered character
 * in the source before it considers the character to have no counterpart.
 */
const GREEDY_LOOKAHEAD = 64

/**
 * Aligns the rendered text of a table cell with its Markdown source. Returns,
 * for every character of `rendered`, the index of the corresponding character
 * in `source`, or -1 if the character has no counterpart (e.g., because it was
 * produced by a citation renderer).
 *
 * @param   {string}    rendered  The rendered text content of the cell
 * @param   {string}    source    The Markdown source of the cell
 *
 * @return  {number[]}            The source index for each rendered character
 */
function alignRenderedWithSource (rendered: string, source: string): number[] {
  const n = rendered.length
  const m = source.length
  const alignment = new Array<number>(n).fill(-1)

  if (n === 0 || m === 0) {
    return alignment
  }

  if ((n + 1) * (m + 1) > MAX_LCS_CELLS) {
    // Greedy fallback: Match every rendered character with the next occurrence
    // in the source, as long as it is not too far away.
    let j = 0
    for (let i = 0; i < n && j < m; i++) {
      const idx = source.indexOf(rendered[i], j)
      if (idx > -1 && idx - j <= GREEDY_LOOKAHEAD) {
        alignment[i] = idx
        j = idx + 1
      }
    }
    return alignment
  }

  // Longest common subsequence. The rendered text is usually the source minus
  // formatting characters (emphasis markers, link targets, escapes, ...), so
  // the LCS gives a precise character-by-character alignment.
  const width = m + 1
  const table = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (rendered[i] === source[j]) {
        table[i * width + j] = table[(i + 1) * width + j + 1] + 1
      } else {
        table[i * width + j] = Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
      }
    }
  }

  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (rendered[i] === source[j]) {
      alignment[i] = j
      i++
      j++
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      i++
    } else {
      j++
    }
  }

  return alignment
}

/**
 * Maps an offset into the rendered text of a table cell to the corresponding
 * offset in the cell's Markdown source. For example, in a cell with the source
 * `**Bold** text`, which renders as "Bold text", the rendered offset 4 (right
 * after "Bold") maps to the source offset 6 (right after "Bold", but before the
 * closing emphasis markers).
 *
 * @param   {string}  rendered        The rendered text content of the cell
 * @param   {string}  source          The Markdown source of the cell
 * @param   {number}  renderedOffset  The offset into `rendered`
 *
 * @return  {number}                  The offset into `source`
 */
export function mapRenderedOffsetToSource (rendered: string, source: string, renderedOffset: number): number {
  if (source.length === 0) {
    return 0
  }

  const offset = Math.max(0, Math.min(renderedOffset, rendered.length))
  const alignment = alignRenderedWithSource(rendered, source)

  // Prefer the character right before the click position: the cursor should go
  // right after it. This keeps the cursor inside, e.g., the link text when
  // clicking right after the last character of a link.
  if (offset > 0 && alignment[offset - 1] > -1) {
    return alignment[offset - 1] + 1
  }

  // Next, try the character right after the click position: the cursor should
  // go right before it.
  if (offset < rendered.length && alignment[offset] > -1) {
    return alignment[offset]
  }

  // The click went into something that has no counterpart in the source (such
  // as a rendered citation). Take the closest aligned characters before or
  // after the click position.
  for (let i = offset - 1; i >= 0; i--) {
    if (alignment[i] > -1) {
      return alignment[i] + 1
    }
  }

  for (let i = offset; i < rendered.length; i++) {
    if (alignment[i] > -1) {
      return alignment[i]
    }
  }

  // Nothing could be aligned. Estimate the position proportionally.
  if (rendered.length === 0) {
    return 0
  }

  return Math.round(offset / rendered.length * source.length)
}

/**
 * Returns the DOM position (node and offset) closest to the given viewport
 * coordinates, or `undefined` if the browser cannot determine one.
 *
 * @param   {number}  x  The horizontal viewport coordinate
 * @param   {number}  y  The vertical viewport coordinate
 *
 * @return  {{ node: Node, offset: number }|undefined}  The DOM position
 */
function domPositionFromPoint (x: number, y: number): { node: Node, offset: number }|undefined {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y)
    if (position !== null) {
      return { node: position.offsetNode, offset: position.offset }
    }
  }

  if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(x, y)
    if (range !== null) {
      return { node: range.startContainer, offset: range.startOffset }
    }
  }

  return undefined
}

/**
 * Determines which offset in the Markdown source of a rendered (non-editing)
 * table cell corresponds to the provided viewport coordinates, typically the
 * coordinates of a mouse click into the cell.
 *
 * @param   {HTMLElement}  content  The cell's content wrapper
 * @param   {string}       source   The Markdown source of the cell
 * @param   {number}       x        The horizontal viewport coordinate
 * @param   {number}       y        The vertical viewport coordinate
 *
 * @return  {number}                The offset into `source`
 */
export function sourceOffsetFromPoint (content: HTMLElement, source: string, x: number, y: number): number {
  const rendered = content.textContent ?? ''
  const position = domPositionFromPoint(x, y)

  if (position === undefined || !content.contains(position.node)) {
    // The click did not hit the cell's text (e.g., it went into the padding
    // below the text in a row that is taller than this cell's content). Put
    // the cursor at the start or end, depending on where the click went.
    const { top, bottom, left } = content.getBoundingClientRect()
    if (y < top || (y <= bottom && x < left)) {
      return 0
    }
    return source.length
  }

  const range = document.createRange()
  range.setStart(content, 0)
  range.setEnd(position.node, position.offset)
  const renderedOffset = range.toString().length

  return mapRenderedOffsetToSource(rendered, source, renderedOffset)
}
