/** The colors offered by the highlight picker, stored by name in Markdown. */
export const highlightPalette = {
  orange: '#ffcd3666',
  green: '#65d68a66',
  blue: '#67bfff66',
  pink: '#ff83b466',
  purple: '#ba9fff66'
} as const

export type HighlightColorName = keyof typeof highlightPalette

const names = Object.keys(highlightPalette) as HighlightColorName[]

/** Match both current settings and palette hex values saved by earlier versions. */
export function highlightColorName (value: string|null|undefined): HighlightColorName|undefined {
  const color = value?.toLowerCase()
  return names.find(name => name === color || highlightPalette[name] === color)
}

/** Resolve a named span color while allowing explicit inline CSS to override it. */
export function namedHighlightStyle (
  name: string|undefined,
  style?: string,
  palette: Record<HighlightColorName, string> = highlightPalette
): string|undefined {
  const color = names.find(nameInPalette => nameInPalette === name?.toLowerCase())
  if (color === undefined) {
    return undefined
  }

  const background = `background-color: ${palette[color]}`
  return style === undefined || style === '' ? background : `${background}; ${style}`
}
