/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Zotero reference lookup
 * CVM-Role:        Utility Function
 * License:         GNU GPL v3
 *
 * Description:     Resolves citation keys to Zotero desktop selection links.
 *
 * END HEADER
 */

import ky from 'ky'

const zotero = ky.create({
  baseUrl: 'http://127.0.0.1:23119/',
  redirect: 'error',
  retry: 0,
  timeout: 5000
})

const itemKeyPattern = /^[A-Z0-9]{8}$/

export function zoteroSelectionLink (value: unknown): string|undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const uri = value.trim()
  const desktop = /^zotero:\/\/select\/(library|groups\/[1-9]\d*)\/items\/([A-Z0-9]{8})$/.exec(uri)
  if (desktop !== null) {
    return `zotero://select/${desktop[1]}/items/${desktop[2]}`
  }

  const item = /^https?:\/\/(?:www\.)?zotero\.org\/(?:users\/(?:\d+|local\/[A-Za-z0-9]+)|groups\/([1-9]\d*))\/items\/([A-Z0-9]{8})$/.exec(uri)
  if (item !== null) {
    const library = item[1] === undefined ? 'library' : `groups/${item[1]}`
    return `zotero://select/${library}/items/${item[2]}`
  }

  return undefined
}

export function zoteroLinkFromBibliography (item: CSLItem|undefined): string|undefined {
  const custom = item?.custom
  const customURI = custom !== null && typeof custom === 'object' && 'uri' in custom ? custom.uri : undefined
  return zoteroSelectionLink(customURI) ??
    zoteroSelectionLink(item?.uri) ??
    zoteroSelectionLink(item?.id) ??
    zoteroSelectionLink(item?.URL)
}

export async function searchZotero (citekey: string, title?: string): Promise<string[]> {
  const groups = await zotero.get('api/users/0/groups').json<Array<{ id: number }>>()
  if (!Array.isArray(groups) || !groups.every(group =>
    Number.isSafeInteger(group?.id) && group.id > 0
  )) {
    throw new Error('Zotero returned an invalid group list')
  }

  const libraries = [ 'users/0', ...groups.map(({ id }) => `groups/${id}`) ]
  const matches = await Promise.all(libraries.map(async library => {
    const selectionLibrary = library === 'users/0' ? 'library' : library
    async function searchItems (query: string): Promise<string[]> {
      const items = await zotero.get(`api/${library}/items/top`, {
        searchParams: { q: query }
      }).json<Array<{ key?: unknown, data?: { citationKey?: unknown } }>>()
      if (!Array.isArray(items)) {
        throw new Error('Zotero returned an invalid item list')
      }

      return items.filter(item => item?.data?.citationKey === citekey).map(({ key }) => {
        if (typeof key !== 'string' || !itemKeyPattern.test(key)) {
          throw new Error('Zotero returned an invalid item key')
        }
        return `zotero://select/${selectionLibrary}/items/${key}`
      })
    }

    const matchesByKey = await searchItems(citekey)
    // Older versions of Zotero do not include citation keys in quick search.
    // Use the title to find candidates and still require an exact citation key.
    return matchesByKey.length === 0 && title !== undefined && title !== '' && title !== citekey
      ? await searchItems(title)
      : matchesByKey
  }))

  return [...new Set(matches.flat())]
}

export async function searchBetterBibTeX (citekey: string): Promise<Array<string|undefined>> {
  const response = await zotero.post('better-bibtex/json-rpc', {
    json: { jsonrpc: '2.0', id: 1, method: 'item.search', params: [ citekey, '*' ] }
  }).json<{ result?: Array<{ citekey?: unknown, id?: unknown, uri?: unknown }>, error?: { message?: unknown } }>()

  if (response?.error !== undefined || !Array.isArray(response?.result)) {
    const detail = response?.error?.message
    throw new Error(typeof detail === 'string' ? detail : 'Better BibTeX returned an invalid search response')
  }

  const links = response.result
    .filter(item => item?.citekey === citekey)
    .map(item => zoteroSelectionLink(item.uri) ?? zoteroSelectionLink(item.id))
  if (links.length === 1 && links[0] === undefined) {
    throw new Error('Better BibTeX did not return a Zotero item URI')
  }
  return links
}
