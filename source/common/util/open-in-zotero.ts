/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        openInZotero
 * CVM-Role:        Utility Function
 * License:         GNU GPL v3
 *
 * Description:     Opens a bibliography entry in Zotero from the renderer.
 *
 * END HEADER
 */

export function openInZotero (citekey: string, database: string): void {
  window.ipc.invoke('application', { command: 'open-in-zotero', payload: { citekey, database } })
    .catch((error: unknown) => console.error(error))
}
