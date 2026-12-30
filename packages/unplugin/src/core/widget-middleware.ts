import {log} from 'evlog'
import {createHash} from 'node:crypto'
import {WIDGET_DOCK_ROUTE, WIDGET_ROUTE} from './widget-module.js'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {IncomingMessage, OutgoingHttpHeader, ServerResponse} from 'node:http'

export type Preambles = ReadonlyArray<{readonly plugin: string; readonly source: string}>

const PREAMBLE_PREFIX = '/@conciv/plugin-preamble/'
const REPORTER_ROUTE = '/@conciv/plugin-preamble-reporter.js'

function preambleRoute(plugin: string, source: string): string {
  const digest = createHash('sha256').update(`${plugin}\u0000${source}`).digest('base64url').slice(0, 16)
  return `${PREAMBLE_PREFIX}${encodeURIComponent(plugin)}-${digest}.js`
}

const REPORTER = `const records = (globalThis.__concivPreambles ??= [])
addEventListener('error', (event) => {
  const from = typeof event.filename === 'string' ? event.filename : ''
  if (!from.includes(${JSON.stringify(PREAMBLE_PREFIX)})) return
  records.push({preamble: from, ok: false, message: String(event.message ?? '')})
  console.error('conciv: a preamble a plugin put in the page failed', from, event.error)
})
`

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

export type HtmlTag = {tag: string; attrs: Record<string, string | boolean>; injectTo: 'head' | 'head-prepend'}

export function htmlTags(
  corePort: number,
  opts: {widget?: ConcivSettingsInit | false; entry: string; preambles?: Preambles},
): HtmlTag[] {
  const base: HtmlTag[] = [
    ...((opts.preambles ?? []).length === 0
      ? []
      : [
          {
            tag: 'script',
            attrs: {type: 'module', src: REPORTER_ROUTE},
            injectTo: 'head-prepend',
          } satisfies HtmlTag,
        ]),
    ...(opts.preambles ?? []).map(({plugin, source}): HtmlTag => ({
      tag: 'script',
      attrs: {type: 'module', src: preambleRoute(plugin, source)},
      injectTo: 'head-prepend',
    })),
    {tag: 'meta', attrs: {name: 'conciv-api-base', content: `http://127.0.0.1:${corePort}`}, injectTo: 'head'},
  ]
  if (opts.widget === false) return base
  return [
    ...base,
    {tag: 'meta', attrs: {name: 'conciv-widget', content: JSON.stringify(opts.widget ?? {})}, injectTo: 'head'},
    {tag: 'script', attrs: {type: 'module', src: opts.entry}, injectTo: 'head'},
  ]
}

type WidgetTag = {present: (html: string) => boolean; html: string; first?: boolean}

function metaPresent(name: string): (html: string) => boolean {
  const marker = new RegExp(`\\bname\\s*=\\s*["']?${name}(?=["'\\s/>])`, 'i')
  return (html) => marker.test(html)
}

function widgetTags(apiBase: string, preambles: Preambles, widgetConfig?: ConcivSettingsInit | false): WidgetTag[] {
  const tags: WidgetTag[] = preambles.flatMap(({plugin, source}, index) => [
    ...(index === 0
      ? [
          {
            present: (html: string) => html.includes(REPORTER_ROUTE),
            html: `<script type="module" src="${escapeAttr(REPORTER_ROUTE)}"></script>`,
            first: true,
          },
        ]
      : []),
    {
      present: (html: string) => html.includes(preambleRoute(plugin, source)),
      html: `<script type="module" src="${escapeAttr(preambleRoute(plugin, source))}"></script>`,
      first: true,
    },
  ])
  const base = {
    present: metaPresent('conciv-api-base'),
    html: `<meta name="conciv-api-base" content="${escapeAttr(apiBase)}">`,
  }
  if (widgetConfig === false) return [...tags, base]
  return [
    ...tags,
    base,
    {
      present: metaPresent('conciv-widget'),
      html: `<meta name="conciv-widget" content="${escapeAttr(JSON.stringify(widgetConfig ?? {}))}">`,
    },
    {
      present: (html) => html.includes(WIDGET_ROUTE) || html.includes(WIDGET_DOCK_ROUTE),
      html: `<script type="module" src="${escapeAttr(WIDGET_ROUTE)}"></script>`,
    },
  ]
}

function missingTags(html: string, tags: readonly WidgetTag[]): string {
  return tags
    .filter((tag) => !tag.present(html))
    .map((tag) => tag.html)
    .join('')
}

function injectInto(html: string, tags: string): string {
  if (html.includes('</head>')) return html.replace('</head>', `${tags}</head>`)
  if (html.includes('</body>')) return html.replace('</body>', `${tags}</body>`)
  return `${tags}${html}`
}

function openHeadWith(html: string, tags: string): string {
  if (tags === '') return html
  const opens = /<head[^>]*>/iu.exec(html)
  if (opens === null) return `${tags}${html}`
  const at = opens.index + opens[0].length
  return `${html.slice(0, at)}${tags}${html.slice(at)}`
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

function underBase(asked: string, base: string): string {
  const root = base.endsWith('/') ? base.slice(0, -1) : base
  return root !== '' && asked.startsWith(root) ? asked.slice(root.length) : asked
}

export function makeWidgetInject(
  apiBase: string,
  widgetConfig: ConcivSettingsInit | false | undefined,
  preambles: Preambles,
  base = '/',
): Middleware {
  const tags = widgetTags(apiBase, preambles, widgetConfig)
  return (req, res, next) => {
    const asked = req.url?.split(/[?#]/u)[0] ?? ''
    const route = underBase(asked, base)
    if (route === REPORTER_ROUTE) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.end(REPORTER)
      return
    }
    if (route.startsWith(PREAMBLE_PREFIX)) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      const found = preambles.find((preamble) => preambleRoute(preamble.plugin, preamble.source) === route)
      if (found === undefined) {
        log.warn({message: 'the page asked for a preamble no plugin answered', action: 'unplugin', route})
        res.statusCode = 404
        res.end('')
        return
      }
      res.end(found.source)
      return
    }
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
      const opening = isHtml
        ? missingTags(
            body,
            tags.filter((tag) => tag.first === true),
          )
        : ''
      const missing = isHtml
        ? missingTags(
            body,
            tags.filter((tag) => tag.first !== true),
          )
        : ''
      const out = injectInto(openHeadWith(body, opening), missing)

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
