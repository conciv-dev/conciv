import {handlerGen} from '@orpc/effect'
import {implement, type Router} from '@orpc/server'
import {Effect} from 'effect'
import {z} from 'zod'
import type {EvlogError} from 'evlog'
import {
  dispatchHandshake,
  SemanticSnapshotSchema,
  uiContract,
  UiStateSchema,
  type UiCapability,
  type WidgetOutcome,
  type WidgetRequest,
} from '@conciv/protocol/simulation'
import type {Context} from '../control-connection.js'
import {simulationErrors} from '@conciv/errors'

const WIDGET_CAPABILITIES: readonly UiCapability[] = [
  'ui.type',
  'ui.press',
  'ui.enter',
  'ui.arrow',
  'ui.focus',
  'ui.click',
  'ui.click.semantic',
  'ui.matches',
  'ui.state',
  'ui.snapshot',
]

export type Ask = (request: WidgetRequest) => Effect.Effect<WidgetOutcome, unknown>

export function makeUiRouter(ask: Ask, version: string): Router<Context> {
  const os = implement(uiContract).$context<Context>()
  const forward = <T>(schema: z.ZodType<T>, request: WidgetRequest): Effect.Effect<T, unknown> =>
    ask(request).pipe(
      Effect.flatMap((outcome) =>
        outcome.type === 'failure'
          ? Effect.fail(simulationErrors.UI_ACTION_FAILED({message: outcome.message}))
          : Effect.try({try: () => schema.parse(outcome.value), catch: (error) => error}),
      ),
    )
  const unsupported = (name: string): Effect.Effect<never, EvlogError> =>
    Effect.fail(simulationErrors.UI_ACTION_FAILED({message: `the widget does not support ${name}`}))
  return os.router({
    handshake: os.handshake.handler(
      handlerGen(function* ({input}) {
        const outcome = dispatchHandshake(
          {role: 'ui', server: {name: 'conciv', version}, capabilities: WIDGET_CAPABILITIES},
          input,
        )
        if (outcome.type === 'accepted') return outcome.response
        return yield* Effect.fail(outcome.refusal)
      }),
    ),
    ui: {
      state: os.ui.state.handler(
        handlerGen(function* () {
          return yield* forward(UiStateSchema, {type: 'ui.state'})
        }),
      ),
      snapshot: os.ui.snapshot.handler(
        handlerGen(function* () {
          return yield* forward(SemanticSnapshotSchema, {type: 'ui.snapshot'})
        }),
      ),
      matches: os.ui.matches.handler(
        handlerGen(function* ({input}) {
          return yield* forward(z.boolean(), {type: 'ui.matches', ...input})
        }),
      ),
      type: os.ui.type.handler(
        handlerGen(function* ({input}) {
          return yield* forward(UiStateSchema, {type: 'ui.type', ...input})
        }),
      ),
      press: os.ui.press.handler(
        handlerGen(function* ({input}) {
          return yield* forward(UiStateSchema, {type: 'ui.press', ...input})
        }),
      ),
      enter: os.ui.enter.handler(
        handlerGen(function* () {
          return yield* forward(UiStateSchema, {type: 'ui.enter'})
        }),
      ),
      arrow: os.ui.arrow.handler(
        handlerGen(function* ({input}) {
          return yield* forward(UiStateSchema, {type: 'ui.arrow', ...input})
        }),
      ),
      focus: os.ui.focus.handler(
        handlerGen(function* ({input}) {
          return yield* forward(UiStateSchema, {type: 'ui.focus', ...input})
        }),
      ),
      click: os.ui.click.handler(
        handlerGen(function* ({input}) {
          return yield* forward(UiStateSchema, {type: 'ui.click', ...input})
        }),
      ),
      capture: os.ui.capture.handler(
        handlerGen(function* () {
          return yield* unsupported('ui.capture')
        }),
      ),
      recording: {
        finish: os.ui.recording.finish.handler(
          handlerGen(function* () {
            return yield* unsupported('ui.recording.finish')
          }),
        ),
      },
      mouse: os.ui.mouse.handler(
        handlerGen(function* () {
          return yield* unsupported('ui.mouse')
        }),
      ),
      resize: os.ui.resize.handler(
        handlerGen(function* () {
          return yield* unsupported('ui.resize')
        }),
      ),
    },
  })
}
