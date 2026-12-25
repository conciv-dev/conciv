import {Log, Plugin} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {Context, Effect, FileSystem, Layer, Path, Ref, Result} from 'effect'
import {checkScorerLayer} from './check/check-scorer.js'
import {componentsCatalogLayer} from './components/components-catalog.js'
import {rankingOptions} from './components/ranking.js'
import {routeReader} from './components/route-sources.js'
import {figmaApiLayerFor, figmaDesignSourceLayer, asksForBrowser, browserProfile} from './figma/design-source.js'
import {playwrightFigmaBrowser} from './figma/playwright-browser.js'
import {FigmaBrowser} from './services/figma-browser.js'
import {stamperLayer} from './identity/stamper.js'
import {browserMeasurerLayer} from './measure/browser-measurer.js'
import {asksForRecordedPage, PAGE_FROM_STORE_OPTION, recordedMeasurerLayer} from './measure/recorded-measurer.js'
import {nearestCandidates} from './pairing/candidates.js'
import {blendNearness, foldFraming} from './pairing/geometry.js'
import {kindMatchers} from './pairing/pair.js'
import {designStrategies, GUMTREE} from './pairing/registry.js'
import {chosenScorer} from './pairing/scorer.js'
import {bandStabiliser} from './pairing/stabiliser.js'
import {
  blendedParts,
  readCovers,
  readFramings,
  nameComposition,
  readChosen,
  type Compositions,
  type Strategies,
} from './pairing/strategies.js'
import {compositionsFrom, pairingOptions} from './pairing/composition.js'
import {ladderResolverLayer} from './resolve/ladder-resolver.js'
import {pageShotsLayer} from './shots/page-shots.js'
import {pageWidthsLayer} from './shots/page-widths.js'
import {Candidates} from './services/candidates.js'
import {KindMatchers, type NamedMatcher} from './services/matchers.js'
import {ImageStore} from './services/images.js'
import {PageShots} from './services/page-shots.js'
import {PageWidths} from './services/page-widths.js'
import {ChosenStrategies} from './services/chosen.js'
import {CheckScorer} from './services/check-scorer.js'
import {ProjectComponents} from './services/components.js'
import {ScorerFactory} from './services/scorer.js'
import {Resolver} from './services/resolver.js'
import {Covers, Solver} from './services/solver.js'
import {Stabiliser} from './services/stabiliser.js'
import {MappingStore} from './services/mapping-store.js'
import {Stamper} from './services/stamper.js'
import {Vocabulary} from './services/vocabulary.js'
import {Cel, celLayer} from './store/cel.js'
import {imageStoreLayer} from './store/images.js'
import {mappingStoreLayer, storeDbLayer} from './store/mapping-store.js'
import type {SettleServices} from './pairing/settle.js'
import type {BundlerHarvest} from './vocabulary/css-harvest.js'
import {cssHarvestHooks} from './vocabulary/harvest-hooks.js'
import {projectVocabularyLayer} from './vocabulary/project-vocabulary.js'
import {designCheckTool} from './tools/design-check.js'
import {designComponentsTool} from './tools/design-components.js'
import {designGetTool} from './tools/design-get.js'
import {designQueryTool} from './tools/design-query.js'
import {registerOverlay} from './overlay/overlay-register.js'
import {makeTargets} from './tools/targets.js'
import {DESIGN_NAMESPACE, DESIGN_NAMESPACE_DESCRIPTION} from './tools/tool-options.js'

const readSolver = (composed: Compositions['assignment']): Solver => {
  const [part] = blendedParts(composed)
  if (part === undefined) throw new Error('the assignment slot holds no strategy')
  return part.use
}

const readChosenMatcher = (composed: Compositions['structure'] | Compositions['naming']): NamedMatcher => {
  const [only] = composed
  return {named: only.strategy.name, use: only.strategy.use}
}

const readTree = (strategies: Strategies): NamedMatcher | null => {
  const found = strategies.named('structure', GUMTREE)
  return found === null ? null : {named: found.name, use: found.use}
}

const pairingLayer = (input: {readonly compositions: Compositions; readonly strategies: Strategies}) => {
  const {compositions} = input
  return Layer.mergeAll(
    Layer.succeed(Candidates)(nearestCandidates),
    Layer.succeed(ScorerFactory)(
      chosenScorer({
        text: compositions.text[0].strategy.use,
        nearness: blendNearness(blendedParts(compositions.nearness)),
        frame: foldFraming(readFramings(compositions.nearness)),
        shown: nameComposition(compositions.nearness),
      }),
    ),
    Layer.succeed(Solver)(readSolver(compositions.assignment)),
    Layer.succeed(Covers)({completions: readCovers(compositions.assignment)}),
    Layer.succeed(Stabiliser)(bandStabiliser),
    Layer.succeed(ChosenStrategies)(readChosen(compositions)),
    Layer.succeed(KindMatchers)(
      kindMatchers({
        structure: readChosenMatcher(compositions.structure),
        tree: readTree(input.strategies),
        naming: readChosenMatcher(compositions.naming),
      }),
    ),
  )
}

const start = Effect.fn('design-experimental.start')(function* (ctx: PluginContext) {
  const platform = yield* Effect.context<FileSystem.FileSystem | Path.Path>()
  const path = yield* Path.Path
  const harvest = yield* Ref.make<BundlerHarvest>(new Map())
  const strategies = designStrategies()
  const ranking = yield* Effect.orDie(rankingOptions(ctx.options))
  const configured = yield* Effect.orDie(pairingOptions(ctx.options))
  const compositions = yield* Effect.orDie(compositionsFrom({strategies, configured}))
  yield* Log.debug('design registered the strategies every slot can be swapped for', {
    strategies: strategies.listed.map(
      (one) => `${one.slot}:${one.stage ? 'stage:' : ''}${one.name}${one.byDefault ? ' (default)' : ''}`,
    ),
    composed: Object.entries(readChosen(compositions)).map(([slot, name]) => `${slot}:${name}`),
  })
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
  > = yield* Layer.build(
    Layer.provideMerge(
      stamperLayer({resolve}),
      Layer.mergeAll(
        store,
        componentsCatalogLayer({storage: ctx.storage, ranking, routes}),
        pairingLayer({compositions, strategies}),
        figmaDesignSourceLayer(ctx, browser).pipe(Layer.provide(Layer.merge(store, figmaApi))),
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
  yield* registerOverlay({ctx, services, targets}).pipe(Effect.orDie)
  const tabs = {byId: ctx.browserTabs.byId}
  yield* ctx.tool.transform((editor) => {
    editor.namespace({name: DESIGN_NAMESPACE, description: DESIGN_NAMESPACE_DESCRIPTION})
    editor.add(designGetTool({services, tabs, targets}))
    editor.add(designCheckTool({services, tabs, targets}))
    editor.add(designQueryTool({services, tabs, targets}))
    editor.add(designComponentsTool({services}))
  })
})

export default Plugin.define({id: 'design-experimental', effect: start})
