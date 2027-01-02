import type {Log} from 'evlog'
import {isEngineUnreachable, reportFault} from './unreachable.js'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, RPC_WS_PATH} from '@conciv/types/rpc-types'

const TOKEN_STORAGE_PREFIX = 'conciv:engine-token:'

export type EngineTokenSource = () => Promise<string>

function tokenStorage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : (localStorage ?? undefined)
}

function storageRefused(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'QuotaExceededError')
}

function withStorage<A>(read: (storage: Storage) => A, fallback: A, log: Log | undefined): A {
  try {
    const storage = tokenStorage()
    return storage === undefined ? fallback : read(storage)
  } catch (error) {
    if (!storageRefused(error))
      reportFault(log, {message: '[conciv] the engine token storage failed', action: 'engine', cause: error})
    return fallback
  }
}

export function normalizeApiBase(apiBase: string): string {
  const url = new URL(apiBase === '' ? '/' : apiBase, typeof location === 'undefined' ? undefined : location.href)
  const path = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname
  return `${url.origin}${path}`
}

export function engineTokenStorageKey(apiBase: string): string {
  return `${TOKEN_STORAGE_PREFIX}${normalizeApiBase(apiBase)}`
}

export function readStoredToken(key: string, log?: Log): string | undefined {
  return withStorage((storage) => storage.getItem(engineTokenStorageKey(key)) ?? undefined, undefined, log)
}

export function storeToken(key: string, token: string, log?: Log): void {
  withStorage((storage) => storage.setItem(engineTokenStorageKey(key), token), undefined, log)
}

export function forgetToken(key: string, token: string, log?: Log): void {
  if (readStoredToken(key, log) !== token) return
  withStorage((storage) => storage.removeItem(engineTokenStorageKey(key)), undefined, log)
}

export function watchStoredTokens(key: string, stored: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const arrived = (event: StorageEvent): void => {
    if (event.key === engineTokenStorageKey(key) && event.newValue !== null) stored()
  }
  window.addEventListener('storage', arrived)
  return () => window.removeEventListener('storage', arrived)
}

export async function sourcedToken(source: EngineTokenSource, log?: Log): Promise<string | undefined> {
  try {
    return await source()
  } catch (error) {
    if (!isEngineUnreachable(error))
      reportFault(log, {message: '[conciv] the host could not provide an engine token', action: 'engine', cause: error})
    return undefined
  }
}

export function connectToken(
  token: string | undefined,
  source: EngineTokenSource | undefined,
  log?: Log,
): Promise<string | undefined> {
  if (token !== undefined) return Promise.resolve(token)
  return source === undefined ? Promise.resolve(undefined) : sourcedToken(source, log)
}

export function rpcSocketUrl(key: string, token: string | undefined): string {
  const url = new URL(`${key}${RPC_WS_PATH}`)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (token !== undefined && token !== '') url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url.toString()
}
