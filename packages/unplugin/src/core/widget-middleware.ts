import type {IncomingMessage, OutgoingHttpHeader, ServerResponse} from 'node:http'
import {log} from 'evlog'
import {PRELUDE_ROUTE, WIDGET_DOCK_ROUTE} from './widget-module.js'
import type {ConcivSettingsInit} from '@conciv/types/config-types'

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

export type HtmlPosition = 'head' | 'head-prepend'

export type HtmlTag = {tag: string; attrs: Record<string, string | boolean>; injectTo: HtmlPosition}

function entryScriptTag(entry: string): HtmlTag {
  if (entry === PRELUDE_ROUTE) return {tag: 'script', attrs: {src: entry}, injectTo: 'head-prepend'}
  return {tag: 'script', attrs: {type: 'module', src: entry}, injectTo: 'head'}
}

export function htmlTags(corePort: number, opts: {widget?: ConcivSettingsInit | false; entry: string}): HtmlTag[] {
  const base: HtmlTag[] = [
    {tag: 'meta', attrs: {name: 'conciv-api-base', content: `http://127.0.0.1:${corePort}`}, injectTo: 'head'},
  ]
  if (opts.widget === false) return base
  return [
    ...base,
    {tag: 'meta', attrs: {name: 'conciv-widget', content: JSON.stringify(opts.widget ?? {})}, injectTo: 'head'},
    entryScriptTag(opts.entry),
  ]
}

type WidgetTag = {present: (html: string) => boolean; html: string; injectTo: HtmlPosition}

function metaPresent(name: string): (html: string) => boolean {
  const marker = new RegExp(`\\bname\\s*=\\s*["']?${name}(?=["'\\s/>])`, 'i')
  return (html) => marker.test(html)
}

function widgetTags(apiBase: string, widgetConfig?: ConcivSettingsInit | false): WidgetTag[] {
  const base: WidgetTag = {
    present: metaPresent('conciv-api-base'),
    html: `<meta name="conciv-api-base" content="${escapeAttr(apiBase)}">`,
    injectTo: 'head',
  }
  if (widgetConfig === false) return [base]
  return [
    base,
    {
      present: metaPresent('conciv-widget'),
      html: `<meta name="conciv-widget" content="${escapeAttr(JSON.stringify(widgetConfig ?? {}))}">`,
      injectTo: 'head',
    },
    {
      present: (html) => [PRELUDE_ROUTE, WIDGET_DOCK_ROUTE].some((route) => html.includes(route)),
      html: `<script src="${escapeAttr(PRELUDE_ROUTE)}"></script>`,
      injectTo: 'head-prepend',
    },
  ]
}

function missingTags(html: string, tags: readonly WidgetTag[], at: HtmlPosition): string {
  return tags
    .filter((tag) => tag.injectTo === at && !tag.present(html))
    .map((tag) => tag.html)
    .join('')
}

const OPENING_HEAD = /<head[^>]*>/i

function injectInto(html: string, tags: string, at: HtmlPosition): string {
  if (tags === '') return html
  if (at === 'head-prepend') {
    const opening = OPENING_HEAD.exec(html)
    return opening === null ? `${tags}${html}` : html.replace(opening[0], () => `${opening[0]}${tags}`)
  }
  if (html.includes('</head>')) return html.replace('</head>', () => `${tags}</head>`)
  if (html.includes('</body>')) return html.replace('</body>', () => `${tags}</body>`)
  return `${tags}${html}`
}

type HeadlessTemplates = {count: number}

const HEADLESS_WARN_EVERY = 100

function reportHeadlessTemplate(headless: HeadlessTemplates): void {
  headless.count += 1
  if (headless.count !== 1 && headless.count % HEADLESS_WARN_EVERY !== 0) return
  log.warn({
    message: 'the page has no head, so the prelude was prepended to the whole document instead',
    action: 'unplugin',
    templates: headless.count,
  })
}

function toBuffer(chunk: unknown): Buffer | null {
  if (typeof chunk === 'string') return Buffer.from(chunk)
  if (Buffer.isBuffer(chunk)) return chunk
  if (chunk instanceof Uint8Array) return Buffer.from(chunk)
  return null
}

function toHeaderValue(v: unknown): OutgoingHttpHeader {
  if (typeof v === 'string' || typeof v === 'number') return v
  if (Array.isArray(v) && v.every((x): x is string => typeof x === 'string')) return v
  return String(v)
}

function headerPairs(headers: unknown): Array<[string, OutgoingHttpHeader]> {
  if (Array.isArray(headers)) {
    const pairs: Array<[string, OutgoingHttpHeader]> = []
    for (let i = 0; i + 1 < headers.length; i += 2) pairs.push([String(headers[i]), toHeaderValue(headers[i + 1])])
    return pairs
  }
  if (headers && typeof headers === 'object') {
    return Object.entries(headers)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]): [string, OutgoingHttpHeader] => [k, toHeaderValue(v)])
  }
  return []
}

function contentTypeFromPairs(pairs: Array<[string, OutgoingHttpHeader]>): string {
  const hit = pairs.find(([k]) => k.toLowerCase() === 'content-type')
  if (!hit) return ''
  const v = hit[1]
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.join(' ')
  return String(v)
}

function trailingCallback(args: ReadonlyArray<unknown>): (() => void) | undefined {
  const last = args[args.length - 1]
  return typeof last === 'function' ? () => void last() : undefined
}

const NESTED_FETCH_DESTS = ['iframe', 'frame', 'embed', 'object']

export function makeWidgetInject(apiBase: string, widgetConfig?: ConcivSettingsInit | false): Middleware {
  const tags = widgetTags(apiBase, widgetConfig)
  const headless: HeadlessTemplates = {count: 0}
  return (req, res, next) => {
    const fetchDest = req.headers['sec-fetch-dest']
    if (typeof fetchDest === 'string' && NESTED_FETCH_DESTS.includes(fetchDest)) return next()

    const chunks: Buffer[] = []
    const realWrite = res.write
    const realEnd = res.end
    const realWriteHead = res.writeHead

    const forward = <R>(fn: (...a: never[]) => R, args: unknown[]): R => Reflect.apply(fn, res, args)

    const state: {mode: 'undecided' | 'buffer' | 'passthrough'} = {mode: 'undecided'}
    const isNonHtml = (ct: string): boolean => ct !== '' && !ct.includes('text/html')
    const ensureMode = (ctHint: string): void => {
      if (state.mode !== 'undecided') return
      const ct = ctHint || String(res.getHeader('content-type') ?? '')
      state.mode = isNonHtml(ct) ? 'passthrough' : 'buffer'
    }

    const patchedWriteHead = (...args: unknown[]): ServerResponse => {
      const status = typeof args[0] === 'number' ? args[0] : res.statusCode
      const pairs = headerPairs(args.find((x, i) => i > 0 && x !== null && typeof x === 'object'))
      ensureMode(contentTypeFromPairs(pairs))
      if (state.mode === 'passthrough') return forward(realWriteHead, args)

      res.statusCode = status
      for (const [k, v] of pairs) res.setHeader(k, v)
      return res
    }
    res.writeHead = patchedWriteHead

    const patchedWrite = (...args: unknown[]): boolean => {
      ensureMode('')
      if (state.mode === 'passthrough') return forward(realWrite, args)
      const buf = toBuffer(args[0])
      if (buf) chunks.push(buf)
      const cb = trailingCallback(args)
      if (cb) cb()
      return true
    }
    res.write = patchedWrite

    const patchedEnd = (...args: unknown[]): ServerResponse => {
      ensureMode('')
      if (state.mode === 'passthrough') return forward(realEnd, args)
      const tail = toBuffer(args[0])
      if (tail) chunks.push(tail)
      const cb = trailingCallback(args)
      const body = Buffer.concat(chunks).toString('utf8')

      const isHtml = String(res.getHeader('content-type') ?? '').includes('text/html')
      const inHead = isHtml ? missingTags(body, tags, 'head') : ''
      const firstInHead = isHtml ? missingTags(body, tags, 'head-prepend') : ''
      if (firstInHead !== '' && !OPENING_HEAD.test(body)) reportHeadlessTemplate(headless)
      const out = injectInto(injectInto(body, inHead, 'head'), firstInHead, 'head-prepend')

      res.write = realWrite
      res.end = realEnd
      res.writeHead = realWriteHead
      res.removeHeader('transfer-encoding')
      res.setHeader('content-length', Buffer.byteLength(out))
      return cb ? forward(realEnd, [out, cb]) : forward(realEnd, [out])
    }
    res.end = patchedEnd

    next()
  }
}
