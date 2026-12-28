import type {SolidDetection} from './types.js'

const OPTIMIZED_DEP = /\/deps\/solid-js\.js(\?|$)/
const SERVED_SOURCE = /solid-js.*\.js(\?|$)/
const STORE_OR_WEB = /solid-js[/_](store|web)\b/

const resourceNames = (): string[] => performance.getEntriesByType('resource').map((entry) => entry.name)

const newest = (names: readonly string[], keep: (name: string) => boolean): string | undefined => {
  const kept = names.filter(keep)
  return kept[kept.length - 1]
}

const hostModuleUrl = (names: readonly string[]): string | undefined =>
  newest(names, (name) => OPTIMIZED_DEP.test(name)) ??
  newest(names, (name) => SERVED_SOURCE.test(name) && !STORE_OR_WEB.test(name))

export function detectSolidHost(): SolidDetection {
  const url = hostModuleUrl(resourceNames())
  return url === undefined ? {kind: 'no-solid'} : {kind: 'host', host: {url}}
}
