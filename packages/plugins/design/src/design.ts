import {Effect, FileSystem, Layer, Path} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type {KeyMap} from './com/key-map.js'
import {stampJsx} from './com/stamp.js'
import {FigmaKey, figmaApiLayer} from './figma/figma-api.js'
import {declareFigmaKey, findFigmaKey} from './figma/figma-key.js'
import {makeMachineDriver} from './machine-driver.js'
import {readOptions} from './options.js'
import {designCacheLayer} from './read/design-cache.js'
import {DesignReader, designReaderLayer} from './read/design-reader.js'
import {frameReaderLayer} from './read/frame-reader.js'
import {DesignSessionMachine} from './session/session-machine.js'
import {tolerances} from './tolerances.js'
import {designGetTool} from './tools/design-get.js'

const start = Effect.fn('design.start')(function* (ctx: Context) {
  yield* readOptions(ctx.options)
  const platform = yield* Effect.context<FileSystem.FileSystem | Path.Path>()
  yield* declareFigmaKey(ctx)
  const keyLayer = Layer.succeed(FigmaKey)({read: findFigmaKey(ctx)})
  const api = figmaApiLayer.pipe(Layer.provide(Layer.merge(keyLayer, FetchHttpClient.layer)))
  const reading = designReaderLayer(tolerances).pipe(
    Layer.provide(Layer.mergeAll(frameReaderLayer(ctx.location.directory), designCacheLayer(ctx.storage))),
    Layer.provideMerge(api),
  )
  const services = yield* Layer.build(reading).pipe(Effect.provideContext(platform))
  const reader = yield* DesignReader.pipe(Effect.provideContext(services))
  const session = yield* makeMachineDriver({
    initial: DesignSessionMachine.initial,
    transition: DesignSessionMachine.transition,
  })
  yield* ctx.tool.transform((editor) => {
    editor.namespace({
      name: 'design',
      description:
        'The Figma design the page is built from: read frames, check the page against them, query past checks.',
    })
    editor.add(designGetTool({reader, session}))
  })
  const keys: KeyMap = new Map()
  const root = ctx.location.directory
  yield* ctx.bundler.transform((editor) =>
    editor.add({transform: (code, id) => stampJsx({keys, root, code, id}).pipe(Effect.provideContext(platform))}),
  )
})

export default Plugin.define({id: 'design', effect: start})
