import {z} from 'zod'
import {isEqual} from 'es-toolkit'
import {rootFibers} from './react.js'
import {dehydrate} from './dehydrate.js'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'

const RedactedPair = z.record(z.string(), z.string())

const MAX_FIBER_NODES = 50_000

const RouteMatch = z.object({fullPath: z.string(), params: z.record(z.string(), z.unknown())})

const Params = z.record(z.string(), z.unknown())

type Router = {
  readonly state: {readonly matches: readonly unknown[]}
  readonly buildLocation: (options: {to: string; params: Record<string, unknown>}) => {pathname: string}
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRouter(candidate: unknown): candidate is Router {
  if (!isRecord(candidate)) return false
  const state = candidate.state
  return isRecord(state) && Array.isArray(state.matches) && typeof candidate.buildLocation === 'function'
}

function routerIn(fiber: ReactFiber): Router | undefined {
  const props: unknown = fiber.memoizedProps
  const candidate = isRecord(props) ? props.router : undefined
  return isRouter(candidate) ? candidate : undefined
}

function findRouter(): Router | undefined {
  const stack: ReactFiber[] = [...rootFibers()]
  for (let seen = 0; seen < MAX_FIBER_NODES; seen++) {
    const fiber = stack.pop()
    if (!fiber) return undefined
    const router = routerIn(fiber)
    if (router) return router
    if (fiber.child) stack.push(fiber.child)
    if (fiber.sibling) stack.push(fiber.sibling)
  }
  return undefined
}

function vouchedPathname(pathname: string): string | null {
  const router = findRouter()
  const match = RouteMatch.safeParse(router?.state.matches.at(-1))
  if (!router || !match.success) return null
  const redacted = Params.safeParse(dehydrate(match.data.params))
  if (!redacted.success) return null
  if (isEqual(redacted.data, match.data.params)) return pathname
  return router.buildLocation({to: match.data.fullPath, params: redacted.data}).pathname
}

function redactedValue(key: string, value: string): string {
  const pair = RedactedPair.safeParse(dehydrate({[key]: value}, {stringCap: Number.POSITIVE_INFINITY}))

  return pair.success ? (pair.data[key] ?? value) : value
}

function partKey(part: string): string {
  return part.split('=')[0] ?? ''
}

function redactedPart(part: string): string {
  const key = partKey(part)
  const value = part.slice(key.length + 1)
  const redacted = redactedValue(key, value)
  return redacted === value ? part : `${key}=${encodeURIComponent(redacted)}`
}

function redactedFragment(hash: string): string {
  const fragment = hash.replace(/^#/, '')
  const queryAt = fragment.indexOf('?')
  const route = queryAt === -1 ? '' : fragment.slice(0, queryAt + 1)
  const parts = fragment.slice(route.length).split('&')
  const redacted = parts.filter((part) => partKey(part) !== MAGIC_LINK_PARAM).map(redactedPart)
  if (redacted.length === parts.length && redacted.every((part, index) => part === parts[index])) return fragment
  const query = redacted.join('&')
  return query === '' ? route.slice(0, -1) : `${route}${query}`
}

function redactedPairs(text: string): string {
  const pairs = [...new URLSearchParams(text)]
  const kept = pairs.filter(([key]) => key !== MAGIC_LINK_PARAM)
  const redacted = kept.map(([key, value]) => [key, redactedValue(key, value)])

  if (kept.length === pairs.length && redacted.every(([, value], index) => value === pairs[index]?.[1])) return text
  return new URLSearchParams(redacted).toString()
}

function redactedQuery(url: URL): URL {
  url.username = ''
  url.password = ''
  url.search = redactedPairs(url.search.slice(1))
  url.hash = redactedFragment(url.hash)
  return url
}

export function redactedResourceUrl(url: URL): string {
  return redactedQuery(new URL(url)).href
}

export function redactedUrl(href: string): string {
  const url = redactedQuery(new URL(href))

  url.pathname = vouchedPathname(url.pathname) ?? '/'
  return url.href
}
