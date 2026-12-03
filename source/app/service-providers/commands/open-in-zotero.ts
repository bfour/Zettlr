/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        OpenInZotero command
 * CVM-Role:        <none>
 * License:         GNU GPL v3
 *
 * Description:     Selects a bibliography entry in Zotero using its citekey.
 *
 * END HEADER
 */

import { shell } from 'electron'
import ky from 'ky'
import { trans } from '@common/i18n-main'
import { showNativeNotification } from '@common/util/show-notification'
import type { AppServiceContainer } from 'source/app/app-service-container'
import ZettlrCommand from './zettlr-command'

export default class OpenInZotero extends ZettlrCommand {
  constructor (app: AppServiceContainer) {
    super(app, 'open-in-zotero')
  }

  async run (_evt: string, arg: unknown): Promise<boolean> {
    if (arg === null || typeof arg !== 'object' || !('citekey' in arg) ||
        typeof arg.citekey !== 'string' || arg.citekey.trim() === '') {
      return false
    }

    const { citekey } = arg
    try {
      const response = await ky.post('http://127.0.0.1:23119/better-bibtex/json-rpc', {
        json: { jsonrpc: '2.0', id: 1, method: 'item.search', params: [ citekey, '*' ] },
        redirect: 'error',
        timeout: 5000
      }).json<{ result?: unknown, error?: unknown }>()

      if (response?.error !== undefined || !Array.isArray(response?.result)) {
        throw new Error('Unexpected Better BibTeX search response')
      }

      const matches = response.result.filter((item: unknown) =>
        item !== null && typeof item === 'object' && 'citekey' in item && item.citekey === citekey
      )
      if (matches.length !== 1) {
        showNativeNotification(matches.length === 0
          ? trans('No Zotero entry found for %s.', citekey)
          : trans('Multiple Zotero entries match %s.', citekey))
        return false
      }

      // Better BibTeX returns Zotero's item URI as the CSL ID. Only accept
      // Zotero item URIs and construct the desktop selection link ourselves.
      const match: unknown = matches[0]
      const id = match !== null && typeof match === 'object' && 'id' in match ? match.id : undefined
      const item = typeof id === 'string'
        ? /^https?:\/\/zotero\.org\/(?:users\/(?:[0-9]+|local\/[A-Za-z0-9]+)|groups\/([0-9]+))\/items\/([A-Z0-9]{8})$/.exec(id)
        : null
      if (item === null) {
        throw new Error('Unexpected Zotero item URI')
      }

      const library = item[1] === undefined ? 'library' : `groups/${item[1]}`
      await shell.openExternal(`zotero://select/${library}/items/${item[2]}`)
      return true
    } catch (error) {
      this._app.log.error(`Could not open Zotero entry for ${citekey}`, error)
      showNativeNotification(trans('Could not open the Zotero entry. Make sure Zotero is running with Better BibTeX installed.'))
      return false
    }
  }
}
