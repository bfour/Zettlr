/**
 * @ignore
 * BEGIN HEADER
 *
 * Contains:        Quarto image preview sources
 * CVM-Role:        Utility Function
 * License:         GNU GPL v3
 *
 * Description:     Supplies image candidates for extensionless Quarto figures.
 *
 * END HEADER
 */

const previewExtensions = [ '.svg', '.png', '.webp', '.jpg', '.jpeg', '.gif', '.avif', '.bmp' ]

/** Returns the explicit URL followed by displayable variants of a local image stem. */
export function quartoImagePreviewSources (source: string): [string, ...string[]] {
  if (!source.startsWith('safe-file://')) {
    return [source]
  }

  const url = new URL(source)
  const path = url.pathname
  const filename = path.slice(path.lastIndexOf('/') + 1)
  if (filename === '' || /\.|%2e/i.test(filename)) {
    return [source]
  }

  return [
    source,
    ...previewExtensions.map(extension => {
      url.pathname = path + extension
      return url.href
    })
  ]
}
