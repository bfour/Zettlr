/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        citationTooltips
 * CVM-Role:        View
 * Maintainer:      Hendrik Erz
 * License:         GNU GPL v3
 *
 * Description:     Implements a tooltip extension that displays tooltips with
 *                  pre-rendered citations upon hovering with the mouse over a
 *                  citation cluster in the text.
 *
 * END HEADER
 */
import { syntaxTree } from '@codemirror/language'
import { type EditorView, hoverTooltip, type Tooltip } from '@codemirror/view'
import { NODES, nodeToCiteItem } from '../parser/citation-parser'
import { configField } from '../util/configuration'
import { CITEPROC_MAIN_DB } from 'source/types/common/citeproc'
import type { CiteprocProviderIPCAPI } from 'source/app/service-providers/citeproc'
import { trans } from 'source/common/i18n-renderer'
import type { SyntaxNode } from '@lezer/common'
import { openInZotero } from '@common/util/open-in-zotero'
import { sanitizeHTML } from 'source/common/util/sanitize-html'
import { hoverCorridor } from './hover-corridor'

const ipcRenderer = window.ipc

/**
 * Fetches a bibliography for the provided citekeys from main
 *
 * @param   {string[]}  citekeys  The cite keys
 * @param   {string}    database  The library to use
 *
 * @return  {Promise<[BibliographyOptions, string[]]|undefined>} The bibliography
 */
async function fetchBibliography (citekeys: string[], database: string): Promise<[BibliographyOptions, string[]]|undefined> {
  return await ipcRenderer.invoke('citeproc-provider', {
    command: 'get-bibliography',
    payload: {
      database,
      citations: [...new Set(citekeys)]
    }
  } as CiteprocProviderIPCAPI)
}

function renderReference (html: string, citekeys: string[], database: string, options: BibliographyOptions): HTMLElement {
  const reference = document.createElement('div')
  const description = document.createElement('div')
  description.innerHTML = sanitizeHTML(html)
  // Keep the text readable even if the style specifies single spacing.
  description.style.lineHeight = `max(${options.linespacing}em, 1.1em)`
  if (options.hangingindent) {
    description.style.textIndent = '-1em'
    description.style.paddingInlineStart = '1em'
  }
  reference.appendChild(description)

  if (citekeys.length > 0) {
    const actions = document.createElement('div')
    actions.className = 'citation-preview-actions'
    for (const citekey of citekeys) {
      const button = document.createElement('button')
      button.type = 'button'
      const label = trans('Open %s in Zotero', citekey)
      button.textContent = citekeys.length === 1 ? trans('Open in Zotero') : label
      button.setAttribute('aria-label', label)
      button.addEventListener('click', () => openInZotero(citekey, database))
      actions.appendChild(button)
    }
    reference.appendChild(actions)
  }
  return reference
}

/**
 * Shows the bibliography for the citation under the pointer.
 */
function citationTooltip (view: EditorView, pos: number, side: 1 | -1): Tooltip|null {
  let nodeAt: SyntaxNode|null = syntaxTree(view.state).resolve(pos, side)

  while (nodeAt !== null && nodeAt.type.name !== NODES.CITATION) {
    nodeAt = nodeAt.parent
  }

  if (nodeAt === null) {
    return null
  }

  return {
    pos: nodeAt.from,
    end: nodeAt.to,
    above: true,
    create (view) {
      const dom = document.createElement('div')
      dom.className = 'citation-preview'
      dom.textContent = trans('Loading…')

      const citation = nodeToCiteItem(nodeAt, view.state.sliceDoc())
      const config = view.state.field(configField).metadata.library
      const database = config === '' ? CITEPROC_MAIN_DB : config

      fetchBibliography(citation.items.map(item => item.id), database)
        .then(bibliography => {
          if (bibliography === undefined || bibliography[1].length === 0) {
            dom.textContent = trans('Could not fetch bibliography for citation.')
            return
          }

          const [ options, entries ] = bibliography
          dom.style.rowGap = `max(${options.entryspacing}em, 0.75em)`
          dom.replaceChildren(...entries.map((html, index) => {
            const citekeys = [...new Set(options.entry_ids[index])]
            return renderReference(html, citekeys, database, options)
          }))
        })
        .catch(err => {
          console.error(err)
          dom.textContent = trans('Could not fetch bibliography for citation.')
        })

      return { dom }
    }
  }
}

/**
 * Whether the position is within a citation, i.e., shows a citation preview.
 */
function isCitationAt (view: EditorView, pos: number): boolean {
  for (const side of [ -1, 1 ] as const) {
    for (let node: SyntaxNode|null = syntaxTree(view.state).resolveInner(pos, side); node !== null; node = node.parent) {
      if (node.type.name === NODES.CITATION) {
        return true
      }
    }
  }
  return false
}

export const citationTooltips = [
  hoverTooltip(citationTooltip, { hoverTime: 500 }),
  // Keep the preview open on the way to its buttons, even if it is placed away
  // from the citation.
  hoverCorridor('.cm-tooltip-hover:has(> .citation-preview)', isCitationAt)
]
