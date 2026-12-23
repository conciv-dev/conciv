import {join} from 'node:path'
import * as Agent from '@conciv/protocol/schema/agent'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as Tool from '@conciv/protocol/schema/tool'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Context, Effect, Layer, Ref} from 'effect'
import {checkScorerLayer} from '../../../src/check/check-scorer.js'
import {ladderResolverLayer} from '../../../src/resolve/ladder-resolver.js'
import {PageShots} from '../../../src/services/page-shots.js'
import {PageWidths} from '../../../src/services/page-widths.js'
import {imageStoreLayer} from '../../../src/store/images.js'
import {MappingStore} from '../../../src/services/mapping-store.js'
import {designCheckTool} from '../../../src/tools/design-check.js'
import {designGetTool} from '../../../src/tools/design-get.js'
import type {OpenTabs} from '../../../src/tools/page.js'
import {
  CheckInputSchema,
  CheckOutputSchema,
  GetInputSchema,
  GetOutputSchema,
  type CheckOutput,
  type GetOutput,
} from '../../../src/tools/schemas.js'
import {makeTargets} from '../../../src/tools/targets.js'
import {unreadable} from '../../../src/measure/reading.js'
import type {BundlerHarvest} from '../../../src/vocabulary/css-harvest.js'
import {projectVocabularyLayer} from '../../../src/vocabulary/project-vocabulary.js'
import {corpusSettleServices} from '../corpus-settle.js'
import type {Pairing} from '../../../src/services/pair.js'
import type {ChosenStrategies} from '../../../src/services/chosen.js'
import {PLAYGROUND_PROJECT, type PlaygroundPair} from '../playground/playground-pair.js'
import {playgroundShots} from '../playground/playground-shots.js'

const GRADE_SESSION = SessionId.make('ses_grade')

const FIGMA_LINK = 'https://www.figma.com/design'

export type ToolAnswers = {readonly get: GetOutput; readonly check: CheckOutput}

const NO_VIEWPORT =
  'this run reads recordings, which picture the page at the width they were taken at, so no viewport can be set here'

const pageWidthsThePlaygroundCannotChange = (): PageWidths => ({
  read: (input) => Effect.fail(unreadable(input.page, NO_VIEWPORT)),
  put: (input) => Effect.fail(unreadable(input.page, NO_VIEWPORT)),
})

const openTabs: OpenTabs = {
  byId: (tabId) =>
    Effect.succeed({id: tabId, url: `https://playground.test/`, title: 'playground', focused: true, visible: true}),
}

const callerContext = (): Tool.Context => ({
  sessionId: GRADE_SESSION,
  agent: Agent.Id.make('agent_grade'),
  messageId: undefined,
  id: Tool.CallId.make('call_grade'),
  origin: 'hub',
  client: null,
  clientSession: null,
  browserTabId: null,
  progress: () => Effect.void,
  permission: {assert: () => Effect.void},
})

const designLink = (pair: PlaygroundPair): string =>
  `${FIGMA_LINK}/${pair.design.file}/playground?node-id=${pair.design.node.replace(':', '-')}`

const servicesFor = (input: {
  readonly directory: string
  readonly pairing?: Pairing
  readonly chosen?: ChosenStrategies
}) => {
  const store = join(input.directory, 'store')
  const settle = corpusSettleServices({
    project: PLAYGROUND_PROJECT,
    directory: input.directory,
    pairing: input.pairing,
    chosen: input.chosen,
  })
  return Layer.provideMerge(
    Layer.mergeAll(
      checkScorerLayer,
      ladderResolverLayer,
      imageStoreLayer(store),
      Layer.succeed(PageShots)(playgroundShots()),
      Layer.succeed(PageWidths)(pageWidthsThePlaygroundCannotChange()),
      Layer.unwrap(
        Effect.map(Ref.make<BundlerHarvest>(new Map()), (harvest) =>
          projectVocabularyLayer({root: PLAYGROUND_PROJECT, harvest}),
        ),
      ),
    ),
    settle,
  ).pipe(Layer.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer)))
}

export const designToolsFor = (input: {
  readonly directory: string
  readonly pairing?: Pairing
  readonly chosen?: ChosenStrategies
}) =>
  Effect.gen(function* build() {
    const services = yield* Layer.build(servicesFor(input))
    const targets = yield* makeTargets(Context.get(services, MappingStore))
    return {
      get: designGetTool({services, tabs: openTabs, targets}),
      check: designCheckTool({services, tabs: openTabs, targets}),
      caller: callerContext(),
    }
  })

export const askedThroughTools = (input: {
  readonly pair: PlaygroundPair
  readonly directory: string
  readonly pairing?: Pairing
  readonly chosen?: ChosenStrategies
}): Effect.Effect<ToolAnswers, Error> =>
  Effect.gen(function* ask() {
    const {check, get} = yield* designToolsFor(input)
    const page = {tab: input.pair.tab, route: input.pair.route}
    const asked = yield* get.execute(
      GetInputSchema.parse({design: designLink(input.pair), page, region: null, document: null}),
      callerContext(),
    )
    const checked = yield* check.execute(
      CheckInputSchema.parse({region: {model: 'fom', key: input.pair.design.node}, page}),
      callerContext(),
    )
    return {get: GetOutputSchema.parse(asked.output), check: CheckOutputSchema.parse(checked.output)}
  }).pipe(Effect.scoped)
