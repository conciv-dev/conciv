import type {SolidDetection} from './types.js'

const OPTIMIZED_DEP = /\/deps\/solid-js\.js(\?|$)/
const CORE_SOURCE = /(^|\/)solid-js\/dist\/[^/]+\.js(\?|$)/

const SCRIPT_LIKE: readonly string[] = ['script', 'fetch', 'link', 'xmlhttprequest']

const MAX_CANDIDATES = 4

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

const newestFirst = (names: readonly string[], keep: (name: string) => boolean): string[] =>
  names.filter(keep).toReversed()

export function hostModuleUrls(served: readonly ServedResource[]): string[] {
  const names = importableNames(served)
  const ordered = [
    ...newestFirst(names, (name) => OPTIMIZED_DEP.test(name)),
    ...newestFirst(names, (name) => CORE_SOURCE.test(name)),
  ]
  return [...new Set(ordered)].slice(0, MAX_CANDIDATES)
}

export function detectSolidHost(): SolidDetection {
  const [url, ...rest] = hostModuleUrls(servedResources())
  if (url === undefined) return {kind: 'no-solid'}
  return {kind: 'host', host: {url}, alternates: rest.map((other) => ({url: other}))}
}
