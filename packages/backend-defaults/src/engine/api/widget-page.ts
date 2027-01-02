import {z} from 'zod'
import {Hono} from 'hono'
import {join} from 'node:path'
import {Log} from '@internal/log/effect'
import {Effect, FileSystem} from 'effect'
import type {EngineRuntime} from '../lib/logging.js'
import {causeFrom, engineRuntimeErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'

export const WIDGET_PAGE_PATH = '/widget'
const WIDGET_BUNDLE = 'conciv-widget-native.global.js'
const WIDGET_CHUNKS = 'widget'
const BundleFileSchema = z.literal(WIDGET_BUNDLE)
const ChunkFileSchema = z.string().regex(/^[\w-]+(?:\.[\w-]+)*\.js$/)

export function hostDocument(): string {
  return [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">',
    '<title>conciv</title>',
    '<style>',
    ':root{color-scheme:dark}',
    'html,body{margin:0;padding:0;height:100%;background:transparent !important;background-color:transparent !important}',
    'body{font-family:-apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}',
    '</style>',
    '</head>',
    '<body>',
    '<div data-conciv-native-root></div>',
    `<script src="widget/${WIDGET_BUNDLE}"></script>`,
    '</body>',
    '</html>',
  ].join('')
}

export function makeWidgetPageApp(dir: string, runtime: EngineRuntime): Hono {
  return new Hono()
    .get('/', (c) => c.html(hostDocument()))
    .get(`/${WIDGET_CHUNKS}/:file`, (c) => {
      const parsed = ChunkFileSchema.safeParse(c.req.param('file'))
      if (!parsed.success) return Promise.resolve(c.text('not found', 404))
      return runtime.runUnit('widget.file', serveFile(join(dir, WIDGET_CHUNKS, parsed.data)), {
        signal: c.req.raw.signal,
      })
    })
    .get('/:file', (c) => {
      const parsed = BundleFileSchema.safeParse(c.req.param('file'))
      if (!parsed.success) return Promise.resolve(c.text('not found', 404))
      return runtime.runUnit('widget.file', serveFile(join(dir, parsed.data)), {signal: c.req.raw.signal})
    })
}

const serveFile = Effect.fn('core.widget.file')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFile(path).pipe(
    Effect.map(
      (body) => new Response(new Uint8Array(body), {headers: {'content-type': 'text/javascript; charset=utf-8'}}),
    ),
    Effect.catch((error) =>
      error.reason._tag === 'NotFound'
        ? Effect.succeed(new Response('not found', {status: 404}))
        : Log.error('The widget asset could not be read.', {
            path,
            cause: engineRuntimeErrors.WIDGET_FILE_FAILED(causeFrom(error)),
          }).pipe(Effect.as(new Response(null, {status: 500}))),
    ),
  )
}, Effect.provide(NodeFileSystem.layer))
