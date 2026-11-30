import {env, waitUntil} from 'cloudflare:workers'
import {captureException} from '@sentry/cloudflare'
import {createBlobStorage, defineCachedFunction} from 'ocache'
import {gitConfig} from '@/lib/shared'
import {parseStarCount} from '@/lib/star-count'

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {accept: 'application/vnd.github+json', 'user-agent': 'conciv-site'}
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`
  return headers
}

async function fetchStarCount(): Promise<number> {
  const response = await fetch(`https://api.github.com/repos/${gitConfig.user}/${gitConfig.repo}`, {
    headers: githubHeaders(),
  })
  if (!response.ok) throw new Error(`GitHub repo API answered ${response.status}`)
  const payload: unknown = await response.json()
  return parseStarCount(payload)
}

function cacheUrl(key: string): string {
  return `https://ocache.conciv.dev/${encodeURIComponent(key)}`
}

function workersCacheStorage() {
  return createBlobStorage({
    async get(key) {
      const cache = await caches.open('ocache')
      const hit = await cache.match(cacheUrl(key))
      return hit === undefined ? null : await hit.arrayBuffer()
    },
    async set(key, value, opts) {
      const cache = await caches.open('ocache')
      if (value === null) {
        await cache.delete(cacheUrl(key))
        return
      }
      const headers = {'cache-control': `max-age=${opts?.ttl ?? 0}`}
      await cache.put(cacheUrl(key), new Response(new Uint8Array(value), {headers}))
    },
  })
}

export function readStarCount(): Promise<number> {
  const cachedStarCount = defineCachedFunction(fetchStarCount, {
    name: 'github-stars',
    maxAge: 600,
    swr: true,
    staleMaxAge: 86_400,
    storage: workersCacheStorage,
    waitUntil,
    onError: captureException,
  })
  return cachedStarCount()
}
