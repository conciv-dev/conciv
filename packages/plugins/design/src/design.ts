import {Clock, Effect, FileSystem, Layer, Option, Path, Ref, Stream} from 'effect'
import {FetchHttpClient, HttpClient} from 'effect/http'
import {Log, Plugin} from '@conciv/backend-plugin-api/effect'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import {readReactVersion, stampHooks} from './com/stamp.js'
import type {StampMachine} from './com/stamp-machine.js'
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
import {designCheckTools} from './tools/design-check.js'
import {Checker, checkerLayer} from './check/checker.js'
import {DesignPage, designPageLayer} from './check/page.js'
import {CompileMachine} from './check/compile-machine.js'
import {photonLayer} from './raster/photon.js'
import {pixelLayers, pngLayer} from './raster/raster.js'
import {designAssetsLayer} from './assets/design-assets.js'
import {Cel, celLayer} from './store/cel.js'
import {CheckStore, checkStoreLayer, storeDbLayer} from './store/check-store.js'
import {designQueryTool} from './tools/design-query.js'
import {DESIGN_NAMESPACE} from './tools/tool-options.js'
import {designComponentsTool} from './tools/design-components.js'
import {Catalog, catalogLayer} from './catalog/catalog.js'
import {moduleWalkLayer} from './catalog/module-walk.js'
import {projectFactsLayer} from './catalog/project-facts.js'
import type {ChildProcessSpawner} from 'effect/process/ChildProcessSpawner'

const start = Effect.fn('design.start')(function* (ctx: Context) {
  const options = yield* readOptions(ctx.options)
  const platform = yield* Effect.context<FileSystem.FileSystem | Path.Path | ChildProcessSpawner>()
  const client = yield* Effect.serviceOption(HttpClient.HttpClient)
  const http = Option.match(client, {
    onNone: () => FetchHttpClient.layer,
    onSome: (found) => Layer.succeed(HttpClient.HttpClient)(found),
  })
  const path = yield* Path.Path
  yield* declareFigmaKey(ctx)
  const keyLayer = Layer.succeed(FigmaKey)({read: findFigmaKey(ctx)})
  const api = figmaApiLayer.pipe(Layer.provide(Layer.merge(keyLayer, http)))
  const keys = yield* Ref.make<StampMachine.KeyFiles>({})
  const session = yield* makeMachineDriver({
    initial: DesignSessionMachine.initial,
    transition: DesignSessionMachine.transition,
  })
  const compile = yield* makeMachineDriver({
    initial: CompileMachine.initialCompile,
    transition: CompileMachine.compileTransition,
  })
  yield* ctx.event.subscribe({types: ['bundler.diagnostic']}).pipe(
    Stream.runForEach((event) =>
      Effect.flatMap(Clock.currentTimeMillis, (at) =>
        compile.dispatch({type: 'diagnostic', diagnostic: event.data.diagnostic, cwd: ctx.location.directory, at}),
      ),
    ),
    Effect.forkScoped({startImmediately: true}),
  )
  yield* ctx.event.subscribe({types: ['bundler.status']}).pipe(
    Stream.runForEach((event) => compile.dispatch({type: 'status', status: event.data.status})),
    Effect.forkScoped({startImmediately: true}),
  )
  const cache = designCacheLayer(ctx.storage)
  const reading = designReaderLayer(tolerances).pipe(
    Layer.provide(
      Layer.mergeAll(
        frameReaderLayer(ctx.location.directory),
        cache,
        designAssetsLayer({project: ctx.location.directory, storage: ctx.storage.directory, rules: tolerances}).pipe(
          Layer.provide(Layer.merge(pngLayer, photonLayer)),
        ),
        pngLayer,
      ),
    ),
    Layer.provideMerge(api),
  )
  const storeDb = storeDbLayer(path.join(ctx.storage.directory, 'store'))
  const store = checkStoreLayer.pipe(Layer.provideMerge(storeDb))
  const cwd = ctx.location.directory
  const catalogging = catalogLayer({cwd, options: options.catalog}).pipe(
    Layer.provide(Layer.merge(projectFactsLayer(cwd), moduleWalkLayer(cwd))),
    Layer.provideMerge(store),
  )
  const catalogSettings = {cwd, hint: options.catalog.hint, hintConfidence: options.catalog.hintConfidence}
  const pageLayer = designPageLayer(ctx)
  const checking = checkerLayer({session, compile, keys, catalogSettings, rules: tolerances}).pipe(
    Layer.provide(Layer.mergeAll(cache, pixelLayers(tolerances.perceptualThreshold))),
    Layer.provideMerge(Layer.merge(catalogging, pageLayer)),
  )
  const services = yield* Layer.build(Layer.mergeAll(reading, checking, celLayer)).pipe(Effect.provideContext(platform))
  const page = yield* DesignPage.pipe(Effect.provideContext(services))
  const reader = yield* DesignReader.pipe(Effect.provideContext(services))
  const checker = yield* Checker.pipe(Effect.provideContext(services))
  const checkStore = yield* CheckStore.pipe(Effect.provideContext(services))
  const cel = yield* Cel.pipe(Effect.provideContext(services))
  const catalog = yield* Catalog.pipe(Effect.provideContext(services))
  yield* ctx.event.subscribe({types: ['session.deleted']}).pipe(
    Stream.runForEach((event) => checker.ended(event.data.sessionID)),
    Effect.forkScoped({startImmediately: true}),
  )
  yield* ctx.tool.transform((editor) => {
    editor.namespace({
      name: DESIGN_NAMESPACE,
      description:
        'The Figma design the page is built from: read frames, check the page against them, query past checks.',
    })
    editor.add(
      designGetTool({reader, page, session, catalog, store: checkStore, options: options.catalog, rules: tolerances}),
    )
    designCheckTools({checker, options}).forEach((tool) => editor.add(tool))
    editor.add(designQueryTool({store: checkStore, cel}))
    editor.add(designComponentsTool({catalog, store: checkStore, options: options.catalog}))
  })
  const fs = yield* FileSystem.FileSystem
  const react = yield* readReactVersion(cwd).pipe(
    Effect.catch((failure) =>
      Effect.as(
        Log.warn('design could not read the React version, component refs stamped as React 19', {cause: failure}),
        null,
      ),
    ),
  )
  yield* ctx.bundler.transform((editor) => editor.add(stampHooks({keys, root: cwd, fs, react})))
})

export default Plugin.define({id: 'design', effect: start})
