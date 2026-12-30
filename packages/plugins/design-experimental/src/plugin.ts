import {contributeSkill} from './skill.js'
import {Cel, celLayer} from './store/cel.js'
import {FigmaApi} from './figma/figma-api.js'
import {Stamper} from './services/stamper.js'
import {makeTargets} from './tools/targets.js'
import {ImageStore} from './services/images.js'
import {Resolver} from './services/resolver.js'
import {storeDbLayer} from './store/database.js'
import {imageStoreLayer} from './store/images.js'
import {stamperLayer} from './identity/stamper.js'
import {PageShots} from './services/page-shots.js'
import {ScorerFactory} from './services/scorer.js'
import {Candidates} from './services/candidates.js'
import {KindMatchers} from './services/matchers.js'
import {Covers, Solver} from './services/solver.js'
import {Stabiliser} from './services/stabiliser.js'
import {Vocabulary} from './services/vocabulary.js'
import {designGetTool} from './tools/design-get.js'
import {pageShotsLayer} from './shots/page-shots.js'
import {PageWidths} from './services/page-widths.js'
import {ChosenStrategies} from './services/chosen.js'
import type {Revised} from './overlay/overlay-rpc.js'
import {rankingOptions} from './components/ranking.js'
import {designStrategies} from './pairing/registry.js'
import {pageWidthsLayer} from './shots/page-widths.js'
import {CheckScorer} from './services/check-scorer.js'
import type {SettleServices} from './pairing/settle.js'
import {designCheckTool} from './tools/design-check.js'
import {designQueryTool} from './tools/design-query.js'
import {checkScorerLayer} from './check/check-scorer.js'
import {FigmaBrowser} from './services/figma-browser.js'
import {MappingStore} from './services/mapping-store.js'
import {routeReader} from './components/route-sources.js'
import {ProjectComponents} from './services/components.js'
import {mappingStoreLayer} from './store/mapping-store.js'
import {makeHeldDocuments} from './tools/held-documents.js'
import {Log, Plugin} from '@conciv/backend-plugin-api/effect'
import {cssHarvestHooks} from './vocabulary/harvest-hooks.js'
import {registerOverlay} from './overlay/overlay-register.js'
import type {BundlerHarvest} from './vocabulary/css-harvest.js'
import {ladderResolverLayer} from './resolve/ladder-resolver.js'
import {designComponentsTool} from './tools/design-components.js'
import {browserMeasurerLayer} from './measure/browser-measurer.js'
import {playwrightFigmaBrowser} from './figma/playwright-browser.js'
import {componentsCatalogLayer} from './components/components-catalog.js'
import {compositionsFrom, pairingOptions} from './pairing/composition.js'
import {projectVocabularyLayer} from './vocabulary/project-vocabulary.js'
import {type Announced, announcingStore} from './overlay/overlay-announced.js'
import {declareFigmaAgentMcp, FIGMA_AGENT_MCP_NAME} from './figma/agent-mcp.js'
import {type ComposedPairing, pairingFrom} from './pairing/composed-pairing.js'
import {Context, Effect, FileSystem, Layer, Path, Queue, Ref, Result} from 'effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {DESIGN_NAMESPACE, DESIGN_NAMESPACE_DESCRIPTION} from './tools/tool-options.js'
import {asksForRecordedPage, PAGE_FROM_STORE_OPTION, recordedMeasurerLayer} from './measure/recorded-measurer.js'
import {
  asksForBrowser,
  asksForFigmaMcp,
  browserProfile,
  figmaApiLayerFor,
  figmaDesignSourceLayer,
} from './figma/design-source.js'

const pairingLayer = (composed: ComposedPairing) =>
  Layer.mergeAll(
    Layer.succeed(Candidates)(composed.pairing.candidates),
    Layer.succeed(ScorerFactory)(composed.pairing.scorer),
    Layer.succeed(Solver)(composed.pairing.solver),
    Layer.succeed(Covers)({completions: composed.pairing.covers}),
    Layer.succeed(Stabiliser)(composed.pairing.stabiliser),
    Layer.succeed(ChosenStrategies)(composed.chosen),
    Layer.succeed(KindMatchers)(composed.pairing.matchers),
  )

const start = Effect.fn('design-experimental.start')(function* (ctx: PluginContext) {
  const platform = yield* Effect.context<FileSystem.FileSystem | Path.Path>()
  const path = yield* Path.Path
  const harvest = yield* Ref.make<BundlerHarvest>(new Map())
  const strategies = designStrategies()
  const ranking = yield* Effect.orDie(rankingOptions(ctx.options))
  const configured = yield* Effect.orDie(pairingOptions(ctx.options))
  const compositions = yield* Effect.orDie(compositionsFrom({strategies, configured}))
  const composed = yield* Effect.orDie(pairingFrom({compositions, strategies}))
  yield* Log.debug('design registered the strategies every slot can be swapped for', {
    strategies: strategies.listed.map(
      (one) => `${one.slot}:${one.stage ? 'stage:' : ''}${one.name}${one.byDefault ? ' (default)' : ''}`,
    ),
    composed: Object.entries(composed.chosen).map(([slot, name]) => `${slot}:${name}`),
  })
  if (asksForFigmaMcp(ctx.options)) {
    yield* declareFigmaAgentMcp(ctx)
    yield* Log.info('the project asked for the Figma MCP, so the agent is given it under the name its CLI knows', {
      server: FIGMA_AGENT_MCP_NAME,
    })
  }
  const browser = asksForBrowser(ctx.options)
    ? yield* Effect.orDie(
        Layer.build(
          playwrightFigmaBrowser({storage: ctx.storage.directory, profile: browserProfile(ctx.options)}),
        ).pipe(Effect.map((held) => Context.get(held, FigmaBrowser))),
      )
    : null
  const stored = yield* Layer.build(
    mappingStoreLayer(ctx.location.directory).pipe(
      Layer.provideMerge(Layer.merge(storeDbLayer(path.join(ctx.storage.directory, 'store')), celLayer)),
      Layer.provide(Layer.succeed(ChosenStrategies)(composed.chosen)),
    ),
  ).pipe(Effect.provideContext(platform), Effect.orDie)
  const store = Layer.succeedContext(stored)
  const figmaApi = figmaApiLayerFor(ctx).pipe(Layer.provide(store))
  const fromStore = asksForRecordedPage(ctx.options)
  if (fromStore)
    yield* Log.info('the project asked for the page reading its runs recorded, no browser is measured', {
      option: PAGE_FROM_STORE_OPTION,
    })
  const measure = fromStore ? recordedMeasurerLayer.pipe(Layer.provide(store)) : browserMeasurerLayer(ctx)
  const routes = routeReader({rpc: ctx.rpc, store: Context.get(stored, MappingStore)})
  const resolve = (asked: {readonly specifier: string; readonly importer: string}) =>
    ctx.bundler.resolve(asked.specifier, asked.importer).pipe(
      Effect.map((resolved) => resolved.id),
      Effect.orElseSucceed(() => null),
    )
  const services: Context.Context<
    | SettleServices
    | CheckScorer
    | Resolver
    | Vocabulary
    | Stamper
    | ProjectComponents
    | PageShots
    | PageWidths
    | ImageStore
    | Cel
    | FigmaApi
  > = yield* Layer.build(
    Layer.provideMerge(
      stamperLayer({resolve}),
      Layer.mergeAll(
        store,
        componentsCatalogLayer({
          root: ctx.location.project.directory,
          storage: ctx.storage,
          ranking,
          routes,
          resolve,
        }),
        pairingLayer(composed),
        figmaDesignSourceLayer(ctx, browser).pipe(Layer.provideMerge(Layer.merge(store, figmaApi))),
        measure,
        pageShotsLayer(ctx),
        pageWidthsLayer(ctx),
        imageStoreLayer(path.join(ctx.storage.directory, 'store')).pipe(Layer.provide(store)),
        checkScorerLayer,
        ladderResolverLayer,
        projectVocabularyLayer({root: ctx.location.project.directory, harvest}),
      ),
    ),
  ).pipe(Effect.provideContext(platform), Effect.orDie)
  const stamper = Context.get(services, Stamper)
  yield* ctx.bundler.transform((editor) => {
    editor.add(cssHarvestHooks(harvest))
    editor.add({
      transform: (code, id) => stamper.transform({code, file: id, root: ctx.location.project.directory}),
    })
  })
  const swept = yield* Effect.result(Context.get(services, ImageStore).sweep({plan: false}))
  if (Result.isFailure(swept))
    yield* Log.warn('design could not sweep its assets as it started, it starts anyway', {
      cause: swept.failure.message,
    })
  const sweptReadings = yield* Effect.result(Context.get(stored, MappingStore).sweepReadings({plan: false}))
  if (Result.isFailure(sweptReadings))
    yield* Log.warn('design could not sweep the page readings its runs recorded as it started, it starts anyway', {
      cause: sweptReadings.failure.message,
    })
  const sweptKept = yield* Effect.result(Context.get(stored, MappingStore).sweepKept({plan: false}))
  if (Result.isFailure(sweptKept))
    yield* Log.warn('design could not sweep the rows its runs leave behind as it started, it starts anyway', {
      cause: sweptKept.failure.message,
    })
  const targets = yield* makeTargets(Context.get(stored, MappingStore))
  const documents = yield* makeHeldDocuments()
  const announced: Announced = yield* Queue.unbounded<Revised>()
  const announcing = Context.add(
    services,
    MappingStore,
    announcingStore({store: Context.get(services, MappingStore), announced}),
  )
  yield* registerOverlay({ctx, services: announcing, targets, announced}).pipe(Effect.orDie)
  const tabs = {byId: ctx.browserTabs.byId}
  yield* contributeSkill(ctx)
  yield* ctx.tool.transform((editor) => {
    editor.namespace({name: DESIGN_NAMESPACE, description: DESIGN_NAMESPACE_DESCRIPTION})
    editor.add(designGetTool({services: announcing, tabs, targets, documents}))
    editor.add(designCheckTool({services: announcing, tabs, targets, documents}))
    editor.add(designQueryTool({services: announcing, tabs, targets, documents}))
    editor.add(designComponentsTool({services: announcing}))
  })
})

export default Plugin.define({id: 'design-experimental', effect: start})
