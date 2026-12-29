import type {SolidDetection} from './types.js'

const OPTIMIZED_DEP = /\/deps\/solid-js\.js(\?|$)/
const CORE_SOURCE = /(^|\/)solid-js\/dist\/[^/]+\.js(\?|$)/

const SCRIPT_LIKE: readonly string[] = ['script', 'fetch', 'link', 'xmlhttprequest']

export type ServedResource = {readonly name: string; readonly initiatorType: string}

const isResourceTiming = (entry: PerformanceEntry): entry is PerformanceResourceTiming =>
  entry.entryType === 'resource' && 'initiatorType' in entry

export function servedByThisOrigin(url: string): boolean {
  try {
    return new URL(url, location.href).origin === location.origin
  } catch {
    return false
  }
}

const servedResources = (): ServedResource[] =>
  performance
    .getEntriesByType('resource')
    .filter(isResourceTiming)
    .map((entry) => ({name: entry.name, initiatorType: entry.initiatorType}))

const importableNames = (served: readonly ServedResource[]): string[] =>
  served
    .filter((entry) => SCRIPT_LIKE.includes(entry.initiatorType) && servedByThisOrigin(entry.name))
    .map((entry) => entry.name)

const newest = (names: readonly string[], keep: (name: string) => boolean): string | undefined => {
  const kept = names.filter(keep)
  return kept[kept.length - 1]
}

export function hostModuleUrl(served: readonly ServedResource[]): string | undefined {
  const names = importableNames(served)
  return newest(names, (name) => OPTIMIZED_DEP.test(name)) ?? newest(names, (name) => CORE_SOURCE.test(name))
}

export function detectSolidHost(): SolidDetection {
  const url = hostModuleUrl(servedResources())
  return url === undefined ? {kind: 'no-solid'} : {kind: 'host', host: {url}}
}
