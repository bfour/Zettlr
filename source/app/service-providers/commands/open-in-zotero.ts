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
import { trans } from '@common/i18n-main'
import { showNativeNotification } from '@common/util/show-notification'
import type { AppServiceContainer } from 'source/app/app-service-container'
import { searchBetterBibTeX, searchZotero, zoteroLinkFromBibliography } from '../citeproc/util/zotero-lookup'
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
    const database = 'database' in arg && typeof arg.database === 'string' ? arg.database : undefined
    const item = database === undefined ? undefined : this._app.citeproc.getLoadedItem(database, citekey)
    const title = typeof item?.title === 'string' ? item.title.trim() : undefined
    const directLink = zoteroLinkFromBibliography(item)
    const matches = directLink === undefined ? await this.lookup(citekey, title) : [directLink]

    if (matches === undefined) {
      showNativeNotification(trans('Could not look up the entry. Open Zotero on this computer and enable local access in Zotero’s advanced settings.'))
      return false
    }

    const [link] = matches
    if (matches.length > 1) {
      showNativeNotification(trans('Multiple Zotero entries match %s.', citekey))
      return false
    }
    if (link === undefined) {
      showNativeNotification(trans('No Zotero entry found for %s.', citekey))
      return false
    }

    try {
      await shell.openExternal(link)
      return true
    } catch (error) {
      this._app.log.error(`Could not open the Zotero link for ${citekey}`, error)
      showNativeNotification(trans('Could not open the Zotero link. Check that Zotero can open zotero:// links on this computer.'))
      return false
    }
  }

  private async lookup (citekey: string, title?: string): Promise<Array<string|undefined>|undefined> {
    let matches: string[]|undefined
    try {
      matches = await searchZotero(citekey, title)
      if (matches.length > 0) {
        return matches
      }
    } catch (error) {
      this._app.log.warning(`Zotero local API lookup failed for ${citekey}`, error)
    }

    try {
      return await searchBetterBibTeX(citekey)
    } catch (error) {
      this._app.log.warning(`Better BibTeX lookup failed for ${citekey}`, error)
      return matches
    }
  }
}
