export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

export function parserPlugins(lang: Lang): readonly ('typescript' | 'jsx')[] {
  if (lang === 'tsx') return ['typescript', 'jsx']
  if (lang === 'ts') return ['typescript']
  if (lang === 'jsx') return ['jsx']
  return []
}
