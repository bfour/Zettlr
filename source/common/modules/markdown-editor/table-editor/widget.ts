/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        TableEditor Widgets
 * CVM-Role:        View
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     This module holds the graphical representations and
 *                  associated functions for the table editor.
 *
 * END HEADER
 */

import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import type { Rect, DecorationSet } from '@codemirror/view'
import { WidgetType, EditorView, Decoration } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import type { TableRow, Table } from '../../markdown-utils/markdown-ast'
import { parseTableNode } from '../../markdown-utils/markdown-ast/parse-table-node'
import { nodeToHTML } from '../../markdown-utils/markdown-to-html'
import { createSubviewForCell, hiddenSpanField, tableCellWasEdited } from './subview'
import { getCoordinatesForRange } from './commands/util'
import { generateColumnControls, generateEmptyTableWidgetElement, generateRowControls, tableTD, tableTH, tableTR } from './widget-dom'
import { displayTableContextMenu } from './context-menu'
import { CITEPROC_MAIN_DB } from 'source/types/common/citeproc'
import { configField } from '../util/configuration'
import { interceptAnchorClicks } from './util/anchor-callbacks'
import openMarkdownLink from '../util/open-markdown-link'
import { sanitizeHTML } from 'source/common/util/sanitize-html'
import { getTableNodes } from './util/table-nodes'
import { alignEditedPipeTable } from './util/pipe-table-layout'
import makeValidUri from 'source/common/util/make-valid-uri'
import { pathDirname } from 'source/common/util/renderer-path-polyfill'
import { sourceOffsetFromPoint } from './util/cell-click-position'

/**
 * This holds the last measured height of each rendered table to provide
 * values for the `estimatedHeight` getter. It implements a simple LRU
 * cache so that the cache size does not get out of hand, otherwise we
 * would end up with an entry for essentially every position in every
 * open document.
 */
const TABLE_HEIGHT_CACHE = new (class {
  private readonly cache = new Map<string, number>()
  private readonly maxSize = 100 // Limit the number of entries. Currently an arbitrary number.

  get (key: string): number|undefined {
    const value = this.cache.get(key)
    if (value !== undefined) {
      // Refresh the key's position
      this.cache.delete(key)
      this.cache.set(key, value)
    }
    return value
  }

  set (key: string, value: number): void {
    // Refresh the key's position
    if (this.cache.has(key)) {
      this.cache.delete(key)
    // Prune the cache entries
    } else if (this.cache.size === this.maxSize) {
      const first = this.cache.keys().next().value
      if (first !== undefined) {
        this.cache.delete(first)
      }
    }
    this.cache.set(key, value)
  }
})()

// This widget holds a visual DOM representation of a table.
export class TableWidget extends WidgetType {
  // TODO: This number appears to be highly important to preventing sudden
  // jumping behavior in editors with large tables that have wrapped lines. What
  // we have found so far is that this number simply needs to be larger than the
  // highest wrapped cell in a table to prevent any jumping. But I'll keep the
  // TODO here for as long as we don't really know why this works.
  // For more background, see issue #5940.
  private readonly meanRowHeight = 100

  constructor (readonly ast: Table, readonly node: SyntaxNode) {
    super()
  }

  // Okay, this is wild. So, this getter (plus the `coordsAt` overwrite below)
  // fixes the scroll-jumping issue that many users (incl. me) have experienced
  // and reported. It turns out that Codemirror really relies on estimates from
  // the widgets ESPECIALLY for large block ones like tables. If you don't give
  // it an estimated height (again, does not need to be pixel perfect), it will
  // apparently assume a zero height for calculating viewpoint positions. This
  // will cause scroll jumps, because Codemirror does not know how much space
  // our widget takes up. With even a rough estimate, Codemirror will jump just
  // a little bit the first time you select inside a cell (depending, of course,
  // on how wrong this estimate is), but then it will actually measure it and no
  // more jumping occurs. "Why does the jumping continue if we just don't
  // provide an estimate here?" you may ask now. Well, as far as I'm concerned,
  // I believe if the actual cursor position jumps out of the viewport,
  // Codemirror will re-calculate everything once you're back at the correct
  // position, because you changed the viewport, and only if not you but
  // Codemirror changed the viewport will it believe (itself). Anyways, now it
  // works -- much better than before.
  get estimatedHeight (): number {
    const height = TABLE_HEIGHT_CACHE.get(this.cacheKey) ?? 0
    if (height > 0) {
      return height
    }

    // We base our height estimate off the mean row height.
    return this.ast.rows.length * this.meanRowHeight
  }

  // By setting the cache key to the node's `from` position,
  // we stabilize the cache while edits happen within the table.
  private get cacheKey (): string {
    return `${this.node.from}`
  }

  toDOM (view: EditorView): HTMLElement {
    try {
      const { wrapper, table } = generateEmptyTableWidgetElement()
      const tableAST = parseTableNode(this.node, view.state.sliceDoc())
      if (tableAST.type !== 'Table') {
        throw new Error('Cannot render table: Likely malformed')
      }

      updateTable(table, tableAST, view)

      const cacheKey = this.cacheKey
      view.requestMeasure({
        read () {
          const height = wrapper.getBoundingClientRect().height
          TABLE_HEIGHT_CACHE.set(cacheKey, height)
        },
        key: cacheKey
      })

      interceptAnchorClicks(wrapper, href => openMarkdownLink(href, view))

      return wrapper
    } catch (err: unknown) {
      console.error(err)
      const error = document.createElement('div')
      error.classList.add('error')
      error.textContent = `Could not render table: ${err instanceof Error ? err.message : 'Unknown error'}`
      return error
    }
  }

  updateDOM (dom: HTMLElement, view: EditorView): boolean {
    // `dom` is the widget wrapper.
    const table: HTMLTableElement|null = dom.querySelector('table')

    // This check allows us to, e.g., create error divs
    if (table === null) {
      return false
    }

    const tableAST = parseTableNode(this.node, view.state.sliceDoc())
    if (tableAST.type === 'Table') {
      const prevHeight = TABLE_HEIGHT_CACHE.get(this.cacheKey) ?? 0
      updateTable(table, tableAST, view)
      // Instruct the editor to remeasure its height; see
      // https://discuss.codemirror.net/t/5604
      const height = table.getBoundingClientRect().height
      if (prevHeight !== height) {

        const cacheKey = this.cacheKey
        view.requestMeasure({
          read () {
            const height = table.getBoundingClientRect().height
            TABLE_HEIGHT_CACHE.set(cacheKey, height)
          },
          key: cacheKey
        })
      }
      return true
    }

    return false
  }

  destroy (dom: HTMLElement): void {
    // Here we ensure that we completely detach any active subview from the rest
    // of the document so that the garbage collector can remove the subview.
    // NOTE that all content, including the subviews, are mounted into a content
    // wrapper DIV element within the table cell elements.
    const cells = [...dom.querySelectorAll<HTMLDivElement>('div.content')]

    for (const cell of cells) {
      const subview = EditorView.findFromDOM(cell)
      if (subview !== null) {
        subview.destroy()
      }
    }
  }

  // This is the second secret to preventing scroll jumping-issues: Give
  // Codemirror approximate pixel positions of a position its requesting within
  // the table widget.
  coordsAt (dom: HTMLElement, pos: number, side: number): Rect | null {
    // We use this helper function to help Codemirror determine the exact, pixel
    // perfect position of a given position inside our table so that it can
    // correctly calculate viewpoint positions where necessary.
    const cells = [...dom.querySelectorAll<HTMLDivElement>('td, th')]
      .map(cell => {
        return {
          td: cell,
          from: parseInt(cell.dataset.cellFrom!, 10),
          to: parseInt(cell.dataset.cellTo!, 10)
        }
      })

    const realPos = pos + this.node.from // NOTE that `pos` is only an offset.

    for (const cell of cells) {
      const { from, to, td } = cell
      if ((from <= realPos && to >= realPos) || realPos < from) {
        // Found it: The pos is somewhere within this cell, or it was after the
        // previous cell (but before this one), or in the leading formatting
        // characters of the table. In any case, report back the correct pixel
        // position of this cell
        const content = td.querySelector<HTMLElement>('.content')
        if (content !== null) {
          // If the cell is being edited, its subview knows the exact position.
          const subviewRect = coordsInSubview(content, realPos, side)
          if (subviewRect !== null) {
            return subviewRect
          }

          // Otherwise, report the start of the cell's first line of text.
          // NOTE: The rect must not span the entire cell, since the main view
          // draws its cursor with this height whenever it has focus.
          // Found via https://github.com/codemirror/view/blob/45268f0eb62d1c6a0d70952ebdeb2e5ac898109d/src/dom.ts#L89
          return firstLineStart(content)
        } else {
          console.warn('[TableEditor] Cannot provide accurate client rect: no `.content`-element found in table cell.')
          return td.getBoundingClientRect()
        }
      }
    }

    // Not found in the table -> fall back to the rect of the entire table
    return dom.getBoundingClientRect()
  }

  ignoreEvent (event: Event): boolean {
    return true // In this plugin case, the table should handle everything
  }

  /**
   * Takes an EditorState and returns a DecorationSet containing TableWidgets
   * for each Table node found in the state.
   *
   * @param   {EditorState}    state  The EditorState
   *
   * @return  {DecorationSet}         The DecorationSet
   */
  public static createForState (state: EditorState): DecorationSet {
    // We try to retrieve the full syntax tree, and if that fails, fall back to
    // the (possibly incomplete) syntax tree.
    const tree = ensureSyntaxTree(state, state.doc.length, 500) ?? syntaxTree(state)
    // Constantly calling `sliceDoc()` within the tree traversal
    // below has some negative performance impacts, so we extract
    // the markdown text outside of the loop
    const markdown = state.sliceDoc()

    const newDecos: Array<Range<Decoration>> = getTableNodes(tree)
      .map(node => {
        return { node, ast: parseTableNode(node, markdown) }
      })
      .filter(({ ast }) => {
        // The TableEditor cannot support grid tables, since they can have
        // (a) colspans and rowspans, and (b) multiple lines, which is just
        // too difficult to represent using our approach here. (Also, grids
        // are much easier to parse visually than pipes and less common,
        // reducing the need for us to support them.)
        if (ast.type === 'Table' && ast.tableType === 'pipe') {
          const rowLength = ast.alignment?.length ?? 0
          return ast.rows.every(r => r.cells.length === rowLength)
        }

        return false
      })
      // Turn the nodes into Decorations
      .map(({ node, ast }) => {
        return Decoration.replace({
          widget: new TableWidget(ast as Table, node.node),
          // inclusive: false,
          block: true
        }).range(node.from, node.to)
      })
    return Decoration.set(newDecos, true)
  }
}

/**
 * This function takes a DOM-node and a string representing the same Markdown
 * table and ensures that the DOM-node representation conforms to the string.
 *
 * @param  {HTMLTableElement}  table     The DOM-element containing the table
 * @param  {Table}             tableAST  The table AST node
 * @param  {EditorView}        view      The EditorView
 */
function updateTable (table: HTMLTableElement, tableAST: Table, view: EditorView): void {
  // Before we get started in updating the table, we need to find and remove all
  // handle elements we have in the table. They will be re-inserted in the
  // updateRow function calls below.
  table.querySelectorAll('div.grab-handle').forEach(handle => handle.parentElement!.removeChild(handle))
  table.querySelectorAll('div.plus').forEach(plus => plus.parentElement!.removeChild(plus))

  const trs = [...table.querySelectorAll('tr')]
  const rowsChanged = trs.length !== tableAST.rows.length
  // Remove now-superfluous TRs. The for-loop below accounts for too few.
  while (trs.length > tableAST.rows.length) {
    const tr = trs.pop()!
    tr.parentElement?.removeChild(tr)
  }

  const coords = getCoordinatesForRange(view.state.selection.main, tableAST)

  for (let i = 0; i < tableAST.rows.length; i++) {
    const row = tableAST.rows[i]
    if (i === trs.length) {
      // We have to create a new TR
      const tr = tableTR()
      table.appendChild(tr)
      trs.push(tr)
    }
    // Transfer the contents
    updateRow(trs[i], row, i, tableAST.alignment, view, rowsChanged, coords)
  }
}

/**
 * This function takes a single table row to update it. This is basically the
 * second level of recursion for those tree structures, but since it is
 * noticeably different from the first level function above, and also the last
 * layer of recursion here, we use a second function for that.
 *
 * @param  {HTMLTableRowElement}  tr      The table row element
 * @param  {TableRow}             astRow  The AST table row element
 * @param  {number}               idx     The row's index in the table
 * @param  {EditorView}           view    The EditorView
 */
function updateRow (
  tr: HTMLTableRowElement,
  astRow: TableRow,
  idx: number,
  align: Array<'left'|'center'|'right'|null>,
  view: EditorView,
  rowsChanged: boolean,
  selectionCoords?: { col: number, row: number },
): void {
  const tds = [...tr.querySelectorAll(astRow.isHeaderOrFooter ? 'th' : 'td')]
  const columnsChanged = tds.length !== astRow.cells.length
  // Remove now-superfluous TRs. The for-loop below accounts for too few.
  while (tds.length > astRow.cells.length) {
    const td = tds.pop()!
    td.parentElement?.removeChild(td)
  }

  const { row, col } = selectionCoords !== undefined ? selectionCoords : { row: -1, col: -1 }

  // Prepare the citation callback
  let { library, path } = view.state.field(configField).metadata
  const basePath = pathDirname(path)
  library = library === '' ? CITEPROC_MAIN_DB : library
  const onCitation = window.getCitationCallback(library)

  // Also, prepare the onImage callback so that images are properly prerendered
  const onImageSrc = (src: string) => {
    const isDataUrl = /^data:[a-zA-Z0-9/;=]+(?:;base64){0,1},.+/.test(src)
    if (isDataUrl) {
      return src
    } else {
      console.log({ valid: makeValidUri(src, basePath), src, basePath })
      return makeValidUri(src, basePath)
    }
  }

  for (let i = 0; i < astRow.cells.length; i++) {
    const cell = astRow.cells[i]
    const selectionInCell = row === idx && col === i
    if (i === tds.length) {
      // We have to create a new TD
      const td = astRow.isHeaderOrFooter ? tableTH() : tableTD()

      const contentWrapper = document.createElement('div')
      contentWrapper.classList.add('content')
      td.appendChild(contentWrapper)

      const { zknLinkFormat } = view.state.field(configField)
      const html = nodeToHTML(cell.children, {
        onCitation, onImageSrc, zknLinkFormat,
      }, 0).trim()
      contentWrapper.innerHTML = html.length > 0 ? sanitizeHTML(html) : '&nbsp;'

      // NOTE: This handle gets attached once and then remains on the TD for
      // the existence of the table. Since the `view` will always be the same,
      // we only have to save the cellFrom and cellTo to the TDs dataset each
      // time around (see below).
      td.addEventListener('mousedown', (event) => {
        if (contentWrapper.classList.contains('editing')) {
          const subview = EditorView.findFromDOM(contentWrapper)
          if (subview === null || subview.dom.contains(event.target as Node|null)) {
            // There is already a subview inside this cell to handle selections.
            return
          }

          // The click hit the cell, but not the subview (e.g., the padding
          // below the text in a row that is taller than this cell's content).
          // Without handling it here, the browser would move the focus away
          // from the subview, so we move the cursor to the closest position.
          if (event.button !== 0) {
            return
          }

          event.preventDefault()
          event.stopPropagation()
          // Clicks above or below the text should go to the first or last line
          // of text instead of the start or end of the document.
          const { top, bottom } = subview.contentDOM.getBoundingClientRect()
          const y = Math.max(top + 1, Math.min(event.clientY, bottom - 1))
          const pos = subview.posAtCoords({ x: event.clientX, y }, false)
          subview.dispatch({ selection: { anchor: pos } })
          subview.focus()
          return
        }

        event.preventDefault()
        event.stopPropagation()

        setSelectionToCell(td, contentWrapper, view, event)
      })

      td.addEventListener('contextmenu', (event) => {
        const ctxEvent = event instanceof PointerEvent && event.button === 2
        if (!ctxEvent) {
          return
        }

        event.preventDefault()
        event.stopPropagation()

        const subview = EditorView.findFromDOM(td)

        if (subview === null) {
          setSelectionToCell(td, contentWrapper, view, event)
        }

        displayTableContextMenu(event, view, subview ?? view)
      })

      tr.appendChild(td)
      tds.push(td)
    }

    // At this point, there is guaranteed to be an element at i. We need to do
    // // two update operations here. First, insert handles to first row/col
    // cells, and second verify if we have to simply transfer the contents, or
    // add/remove a subview in this cell based on selection.
    if (idx === 0 && col === i) {
      // Selection is in this column
      for (const elem of generateColumnControls(view)) {
        tds[i].appendChild(elem)
      }
    }

    if (i === 0 && row === idx) {
      // Selection is in this row
      for (const elem of generateRowControls(view)) {
        tds[i].appendChild(elem)
      }
    }

    // Save the corresponding document offsets appropriately. NOTE that we
    // include whitespace here (minus one space padding if applicable).
    tds[i].dataset.cellFrom = String(cell.from)
    tds[i].dataset.cellTo = String(cell.to)
    tds[i].style.textAlign = align[i] ?? ''

    const contentWrapper: HTMLDivElement = tds[i].querySelector('div.content')!
    const subview = EditorView.findFromDOM(contentWrapper)

    const [ subviewFrom, subviewTo ] = subview?.state.field(hiddenSpanField).cellRange ?? [ -1, -1 ]

    if (subview !== null && !selectionInCell) {
      if (tableCellWasEdited(subview)) {
        alignEditedPipeTable(view, cell.from)
      }
      subview.destroy()
      contentWrapper.classList.remove('editing')
      const { zknLinkFormat } = view.state.field(configField)
      const html = nodeToHTML(cell.children, {
        onCitation, onImageSrc, zknLinkFormat,
      }, 0).trim()
      contentWrapper.innerHTML = html.length > 0 ? sanitizeHTML(html) : '&nbsp;'
      interceptAnchorClicks(contentWrapper, href => openMarkdownLink(href, view))
    } else if (subview === null && selectionInCell) {
      // Before we mount a subview, we need to normalize the selection if
      // necessary. The table commands are allowed to place the new selection
      // anywhere inside the table cell delimiters, and this will make
      // `selectionInCell` turn `true` because that only checks if we are
      // anywhere between the table cell delimiters. However, especially when
      // the selection is inside an empty cell with more than two spaces, it is
      // entirely arbitrary where the (synthetic) content span will end up.
      // Our AST parser will just decide on something, so before this point we
      // actually don't know if the selection will literally end up where the
      // AST has placed the cell content span. But that is important, because
      // that is where the subview will place the editable span of the cell. If
      // the selection is inside the table cell delimiters, but outside of what
      // the AST considers "content," this will lead to weird transactions that
      // won't pass either the transaction filter of the subview, or, worse, add
      // the inserted characters at completely arbitrary positions of the table.
      // So, here we enforce that the main selection is definitely somewhere
      // inside the table cell *content*.
      const sel = view.state.selection.main
      const doc = view.state.doc
      const newFrom = Math.min(Math.max(sel.from, cell.from), cell.to)
      const newTo = Math.min(Math.max(sel.to, cell.from), cell.to)

      // NOTE: This entire code runs during updates (since that's when the
      // widget's updateDOM function will be called), so we must wait until that
      // update is complete before we do anything.
      requestAnimationFrame(() => {
        // A more recent edit or selection can supersede this scheduled mount.
        if (view.state.doc !== doc || !view.state.selection.main.eq(sel) ||
          !view.dom.contains(contentWrapper) || EditorView.findFromDOM(contentWrapper) !== null) {
          return
        }

        if (newFrom !== sel.from || newTo !== sel.to) {
          view.dispatch({ selection: { anchor: newFrom, head: newTo } })
        }

        // Create a new subview to represent the selection here. Ensure the cell
        // itself is empty before we mount the subview.
        contentWrapper.innerHTML = ''
        createSubviewForCell(view, contentWrapper, { from: cell.from, to: cell.to })
        contentWrapper.classList.add('editing')
      })
    } else if (subview === null) {
      // Simply transfer the contents
      const { zknLinkFormat } = view.state.field(configField)
      const html = nodeToHTML(cell.children, {
        onCitation, onImageSrc, zknLinkFormat,
      }, 0).trim()
      if (html !== contentWrapper.innerHTML) {
        contentWrapper.innerHTML = html.length > 0 ? sanitizeHTML(html) : '&nbsp;'
        interceptAnchorClicks(contentWrapper, href => openMarkdownLink(href, view))
      }
    } else if ((subviewFrom !== cell.from || subviewTo !== cell.to) && (columnsChanged || rowsChanged)) {
      // Here, there is a subview in the cell and the selection is in this cell,
      // but the subview has been "carried over" from a different column or row,
      // which happens if the user adds or removes columns or rows. In this case
      // we basically have to remove and recreate the subview, to ensure it
      // grabs the correct cell's information.
      // NOTE: This is a potential point of failure. `cell.from` and `cell.to`
      // may not correspond to the subview range, since the user can insert
      // spaces which the parser will not consider part of the cell. This is why
      // we also check for whether the amount of columns or rows has changed.
      // This is usually a good indicator that the subview may contain an
      // outdated cell view.
      subview.destroy()
      createSubviewForCell(view, contentWrapper, { from: cell.from, to: cell.to })
    } // Else: The cell has a subview and the selection is still in there.
  }
}

/**
 * Sets the selection into a targeted cell in preparation for instantiating a
 * table editor here. The cursor is placed at the position in the Markdown
 * source that corresponds to where the user clicked into the rendered cell.
 *
 * @param   {HTMLTableCellElement}  td       The table cell element
 * @param   {HTMLDivElement}        content  The cell's content wrapper
 * @param   {EditorView}            view     The editor view
 * @param   {MouseEvent}            event    The mouse event
 */
function setSelectionToCell (td: HTMLTableCellElement, content: HTMLDivElement, view: EditorView, event: MouseEvent): void {
  // NOTE: Do not use `cell` from the closure here, since its offsets and
  // contents may be outdated. The dataset is updated on every table update.
  const cellFrom = parseInt(td.dataset.cellFrom ?? '0', 10)
  const cellTo = parseInt(td.dataset.cellTo ?? '0', 10)
  const source = view.state.sliceDoc(cellFrom, cellTo)
  const offset = sourceOffsetFromPoint(content, source, event.clientX, event.clientY)
  const anchor = Math.max(cellFrom, Math.min(cellFrom + offset, cellTo))
  view.dispatch({ selection: { anchor } })
}

/**
 * If the provided cell content wrapper hosts a subview (i.e., the cell is
 * being edited), returns the exact coordinates of `pos` in that subview.
 *
 * @param   {HTMLElement}  content  The cell's content wrapper
 * @param   {number}       pos      The (absolute) document position
 * @param   {number}       side     The side the position should be on
 *
 * @return  {Rect|null}             The coordinates, or null if unavailable
 */
function coordsInSubview (content: HTMLElement, pos: number, side: number): Rect|null {
  if (!content.classList.contains('editing')) {
    return null
  }

  const subview = EditorView.findFromDOM(content)
  const cellRange = subview?.state.field(hiddenSpanField, false)?.cellRange
  if (subview === null || cellRange === undefined) {
    return null
  }

  const [ from, to ] = cellRange
  if (pos < from || pos > to || pos > subview.state.doc.length) {
    return null
  }

  try {
    return subview.coordsAtPos(pos, side < 0 ? -1 : 1)
  } catch (err: unknown) {
    return null
  }
}

/**
 * Returns a caret-sized rect at the start of the first line of text within a
 * rendered table cell.
 *
 * @param   {HTMLElement}  content  The cell's content wrapper
 *
 * @return  {Rect}                  The rect
 */
function firstLineStart (content: HTMLElement): Rect {
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue === null || node.nodeValue.trim() === '') {
      continue
    }

    const range = document.createRange()
    range.selectNodeContents(node)
    const rect = range.getClientRects()[0]
    if (rect !== undefined && rect.height > 0) {
      return { left: rect.left, right: rect.left, top: rect.top, bottom: rect.bottom }
    }
  }

  // No text in the cell, so estimate the line from the cell's font metrics.
  const { left, top, bottom } = content.getBoundingClientRect()
  const style = getComputedStyle(content)
  let lineHeight = parseFloat(style.lineHeight)
  if (Number.isNaN(lineHeight)) {
    const fontSize = parseFloat(style.fontSize)
    lineHeight = Number.isNaN(fontSize) ? 20 : fontSize * 1.2
  }
  const lineTop = Math.min(bottom, top + (parseFloat(style.paddingTop) || 0))
  const textLeft = left + (parseFloat(style.paddingLeft) || 0)
  return { left: textLeft, right: textLeft, top: lineTop, bottom: Math.min(bottom, lineTop + lineHeight) }
}
