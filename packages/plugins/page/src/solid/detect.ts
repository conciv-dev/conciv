import type {SolidDetection} from './types.js'

const OPTIMIZED_DEP = /\/deps\/solid-js\.js(\?|$)/
const SERVED_SOURCE = /solid-js.*\.js(\?|$)/
const STORE_OR_WEB = /solid-js[/_](store|web)\b/

const devMarked = (scope: typeof globalThis): boolean => 'Solid$$' in scope && scope.Solid$$ === true

const resourceNames = (): string[] => performance.getEntriesByType('resource').map((entry) => entry.name)

const newest = (names: readonly string[], keep: (name: string) => boolean): string | undefined => {
  const kept = names.filter(keep)
  return kept[kept.length - 1]
}

const hostModuleUrl = (names: readonly string[]): string | undefined =>
  newest(names, (name) => OPTIMIZED_DEP.test(name)) ??
  newest(names, (name) => SERVED_SOURCE.test(name) && !STORE_OR_WEB.test(name))

export function detectSolidHost(): SolidDetection {
  if (!devMarked(globalThis)) return {kind: 'no-solid'}
  const names = resourceNames()
  const url = hostModuleUrl(names)
  return url === undefined ? {kind: 'module-not-served', resources: names.length} : {kind: 'host', host: {url}}
}
