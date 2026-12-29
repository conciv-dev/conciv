import * as ourReact from 'react'

const CLIENT_INTERNALS = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE'

const SCRIPT_LIKE: readonly string[] = ['script', 'fetch', 'link', 'xmlhttprequest']

const REACT_MODULE = /\/deps\/react\.js(\?|$)/

const OUR_INTERNALS: unknown = Reflect.get(ourReact, CLIENT_INTERNALS)

export type PageReact = {readonly internals: object; readonly version: string}

export type ResourceEntry = {
  readonly entryType: string
  readonly name: string
  readonly initiatorType?: string
}

function field(holder: unknown, name: string): unknown {
  return typeof holder === 'object' && holder !== null ? Reflect.get(holder, name) : undefined
}

function servedByThisOrigin(url: string): boolean {
  try {
    return new URL(url, location.href).origin === location.origin
  } catch {
    return false
  }
}

export function reactModuleUrl(entries: readonly ResourceEntry[]): string | undefined {
  return entries
    .filter((entry) => entry.entryType === 'resource')
    .filter((entry) => SCRIPT_LIKE.includes(entry.initiatorType ?? '') && servedByThisOrigin(entry.name))
    .map((entry) => entry.name)
    .filter((name) => REACT_MODULE.test(name))
    .at(-1)
}

export function pageReactFrom(loaded: unknown): PageReact | undefined {
  const exported = field(loaded, CLIENT_INTERNALS) === undefined ? field(loaded, 'default') : loaded
  const internals = field(exported, CLIENT_INTERNALS)
  const version = field(exported, 'version')
  if (typeof internals !== 'object' || internals === null) return undefined
  if (internals === OUR_INTERNALS || typeof version !== 'string') return undefined
  return {internals, version}
}

export async function findPageReact(): Promise<PageReact | undefined> {
  const url = reactModuleUrl(performance.getEntriesByType('resource'))
  if (url === undefined || !servedByThisOrigin(url)) return undefined
  return pageReactFrom(await import(/* webpackIgnore: true */ /* @vite-ignore */ url))
}
