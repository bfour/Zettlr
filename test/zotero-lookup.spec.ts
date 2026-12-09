/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Zotero lookup tests
 * CVM-Role:        TESTING
 * License:         GNU GPL v3
 *
 * Description:     Tests lookup of personal and group library references.
 *
 * END HEADER
 */

import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { citekeySelectionLink, searchBetterBibTeX, searchZotero, zoteroLinkFromBibliography } from '../source/app/service-providers/citeproc/util/zotero-lookup'

describe('Zotero reference lookup', function () {
  afterEach(function () {
    mock.restoreAll()
  })

  it('uses a Zotero item URI embedded in a bibliography entry', function () {
    const item = { id: 'Doe2026', type: 'book', custom: { uri: 'http://zotero.org/users/local/abc123/items/ABCD1234' } }
    assert.equal(zoteroLinkFromBibliography(item), 'zotero://select/library/items/ABCD1234')
    assert.equal(zoteroLinkFromBibliography({ ...item, custom: { uri: 'zotero://open-pdf/library/items/ABCD1234' } }), undefined)
    assert.equal(zoteroLinkFromBibliography({
      id: 'Doe2026',
      type: 'book',
      URL: 'https://www.zotero.org/groups/123/items/ABCD4321'
    }), 'zotero://select/groups/123/items/ABCD4321')
  })

  it('finds exact citekeys across personal and group libraries using Zotero’s local API', async function () {
    mock.method(globalThis, 'fetch', async (request: Request) => {
      const url = new URL(request.url)
      assert.equal(url.origin, 'http://127.0.0.1:23119')
      if (url.pathname === '/api/users/0/groups') {
        return Response.json([{ id: 123 }])
      }

      assert.equal(url.searchParams.get('q'), 'Doe2026')
      if (url.pathname === '/api/users/0/items/top') {
        return Response.json([
          { key: 'ABCD1234', data: { citationKey: 'Doe2026' } },
          { key: 'ABCD0000', data: { citationKey: 'Doe2026b' } }
        ])
      }

      assert.equal(url.pathname, '/api/groups/123/items/top')
      return Response.json([{ key: 'ABCD4321', data: { citationKey: 'Doe2026' } }])
    })

    assert.deepEqual(await searchZotero('Doe2026'), [
      'zotero://select/library/items/ABCD1234',
      'zotero://select/groups/123/items/ABCD4321'
    ])
  })

  it('uses the title as a search hint while still requiring an exact citation key', async function () {
    mock.method(globalThis, 'fetch', async (request: Request) => {
      const url = new URL(request.url)
      if (url.pathname === '/api/users/0/groups' || url.searchParams.get('q') === 'Doe2026') {
        return Response.json([])
      }

      assert.equal(url.searchParams.get('q'), 'A book')
      return Response.json([
        { key: 'ABCD0000', data: { title: 'A book' } },
        { key: 'ABCD1234', data: { title: 'A book', citationKey: 'Doe2026' } }
      ])
    })

    assert.deepEqual(await searchZotero('Doe2026', 'A book'), ['zotero://select/library/items/ABCD1234'])
  })

  it('supports Better BibTeX group results and preserves RPC error details', async function () {
    const fetch = mock.method(globalThis, 'fetch', async (request: Request) => {
      assert.equal(new URL(request.url).pathname, '/better-bibtex/json-rpc')
      assert.deepEqual(await request.json(), { jsonrpc: '2.0', id: 1, method: 'item.search', params: [ 'Doe2026', '*' ] })
      return Response.json({ result: [{ citekey: 'Doe2026', id: 'http://zotero.org/groups/123/items/ABCD4321' }] })
    })
    fetch.mock.mockImplementationOnce(async () => Response.json({ error: { message: 'Search unavailable' } }), 1)

    assert.deepEqual(await searchBetterBibTeX('Doe2026'), ['zotero://select/groups/123/items/ABCD4321'])
    await assert.rejects(searchBetterBibTeX('Doe2026'), /Search unavailable/)
  })

  it('still searches the personal library when group libraries cannot be listed', async function () {
    mock.method(globalThis, 'fetch', async (request: Request) => {
      const url = new URL(request.url)
      if (url.pathname === '/api/users/0/groups') {
        return Response.json({ message: 'No endpoint found' }, { status: 404 })
      }

      assert.equal(url.pathname, '/api/users/0/items/top')
      return Response.json([{ key: 'ABCD1234', data: { citationKey: 'Doe2026' } }])
    })

    assert.deepEqual(await searchZotero('Doe2026'), ['zotero://select/library/items/ABCD1234'])
  })

  it('builds a Better BibTeX selection link from a citation key', function () {
    assert.equal(citekeySelectionLink('Doe:2026'), 'zotero://select/items/@Doe:2026')
    assert.equal(citekeySelectionLink('a b/c'), 'zotero://select/items/@a%20b%2Fc')
  })
})
