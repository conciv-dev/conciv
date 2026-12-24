import {extname} from 'node:path'

export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

export function parserPlugins(lang: Lang): readonly ('typescript' | 'jsx')[] {
  if (lang === 'tsx') return ['typescript', 'jsx']
  if (lang === 'ts') return ['typescript']
  if (lang === 'jsx') return ['jsx']
  return []
}

export function langOfFile(file: string): Lang {
  const extension = extname(file)
  if (extension === '.tsx') return 'tsx'
  if (extension === '.jsx') return 'jsx'
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') return 'ts'
  return 'js'
}
