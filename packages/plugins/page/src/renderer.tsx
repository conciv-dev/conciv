import {Effect, Fiber, Layer, Scope} from 'effect'
import {z} from 'zod'
import {lazy, onCleanup} from 'solid-js'
import {useQueryClient} from '@conciv/client'
import {
  createScopedRuntime,
  createKeyed,
  Plugin,
  Slot,
  Style,
  ToolRegistry,
  type BaseContext,
} from '@conciv/frontend-plugin-api'
import {NoteCard, OpaqueNoteCard} from '@internal/frontend-app-api'
import {BrowserTabUrl, Page, PageOperation, ReactTree} from '@conciv/frontend-plugin-api/page'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {answerCommands} from './attachment.js'
import {makeHighlight} from './highlight.js'
import {symbolicateInSession} from './open-source.js'
import {makePageOperations} from './operations.js'
import {GrabNoteCard} from './grab-card.js'
import {PageSessionCard} from './page-session.js'
import {SessionCaptures} from './captures.js'
import {Definition, Operations, PAGE_TOOL_PREFIX} from './rpc.js'
import {makeSimulator} from './simulator.js'
import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import {addRef, type Refs} from './snapshot.js'
import {dehydrate} from './dehydrate.js'
import {describe, installReactBridge, locate, makeTracker, reactBridge, rootFibers} from './react.js'
import {createReactGrab} from './grab.js'
import {makeGrabNotePicker} from './grab-note.js'
import {GRAB_NOTE_ORIGIN} from './rpc.js'
import {capturePlugins} from './screenshot.js'
import {redactedUrl} from './redacted-url.js'
import pluginCss from './.generated/css.js'

const PageOptionsSchema = z
  .object({taskTimeoutMs: z.number().int().positive().optional(), root: z.string().min(1).optional()})
  .catch({})

type PageOptions = z.output<typeof PageOptionsSchema>

const NO_OPTIONS: PageOptions = {}

function loadCards() {
  return import('./cards.js')
}

const PageToolCard = lazy(() => loadCards().then((cards) => ({default: cards.PageToolCard})))

const PageFailedTool = lazy(() => loadCards().then((cards) => ({default: cards.PageFailedTool})))

export default Plugin.define({
  enforce: 'pre',
  beforeRegister: installReactBridge,
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const parsedOptions = new WeakMap<object, PageOptions>()
    const pageOptions = (): PageOptions => {
      const raw = ctx.options
      if (Object.keys(raw).length === 0) return NO_OPTIONS
      const known = parsedOptions.get(raw)
      if (known !== undefined) return known
      const parsed = PageOptionsSchema.parse(raw)
      parsedOptions.set(raw, parsed)
      return parsed
    }
    void PageToolCard.preload()
    void PageFailedTool.preload()
    void PageSessionCard.preload()
    const routed = () => ctx.sessions.current()

    const queryClient = useQueryClient()
    const symbolicate = symbolicateInSession(routed, queryClient)

    const highlight = makeHighlight({
      opener: {symbolicate, desktop: ctx.desktop},
      toast: (title, variant) => void ctx.toast.show({title, variant}),
      root: () => pageOptions().root,
    })
    const {runtime, scope} = createScopedRuntime(Layer.empty)
    const simulator = runtime.runSync(
      makeSimulator({
        session: () => routed()?.id ?? null,
        running: (sessionId) => routed()?.id === sessionId && routed()?.run.status() === 'running',
        taskTimeoutMs: () => pageOptions().taskTimeoutMs,
        log: ctx.log,
        onStop: (sessionId) => {
          const session = routed()

          if (session?.id === sessionId) void session.run.interrupt()
        },
      }).pipe(Scope.provide(scope)),
    )
    const tracker = makeTracker(ctx.log)
    onCleanup(tracker.dispose)
    const operations = makePageOperations(
      [highlight.effect],
      simulator,
      tracker,
      (title) => void ctx.toast.show({title, variant: 'error'}),
      ctx.log,
      () => pageOptions().root,
    )

    createKeyed(
      () => {
        const session = ctx.sessions.attached()

        return session?.server.compatible && session.server.connected ? session : undefined
      },
      (session) => {
        const answering = Effect.runFork(
          answerCommands({session, operations, registered: () => ctx.list(PageOperation), log: ctx.log}),
        )

        onCleanup(() => void Effect.runFork(Fiber.interrupt(answering)))
      },
    )

    ctx.add(Slot, {
      at: 'page.overlay',
      hides: false,
      render: () => <div ref={(element) => onCleanup(simulator.mount(element))} />,
    })

    createKeyed(
      () => {
        const session = routed()

        return session?.run.status() === 'running' ? session : undefined
      },
      (session) => onCleanup(() => simulator.endRun(session.id)),
    )

    createKeyed(
      () => routed()?.server.client,
      (client) => {
        const page = client.rpc(Definition)
        onCleanup(
          page.events.on('captures.saved', (event) =>
            queryClient.invalidateQueries({queryKey: page['captures.list'].key({input: event.data})}),
          ),
        )
      },
    )

    onCleanup(highlight.mount(ctx.overlay().element))

    Operations.forEach((operation) =>
      ctx.add(ToolRegistry, {
        name: `${PAGE_TOOL_PREFIX}${operation.name}`,
        render: (props) => (
          <SessionCaptures sessionID={props.sessionID}>
            <PageToolCard {...props} />
          </SessionCaptures>
        ),
        errorComponent: PageFailedTool,
      }),
    )
    const grab = createReactGrab(ctx.log)
    ctx.add(
      GrabPicker,
      makeGrabNotePicker(grab.api, {
        session: routed,
        screen: ctx.screen,
        symbolicate: (input) => symbolicate(input.frames),
      }),
    )
    ctx.add(OpaqueNoteCard.toInternal(NoteCard), {
      origins: [GRAB_NOTE_ORIGIN],
      render: (props) => <GrabNoteCard {...props} />,
    })
    ctx.provide(Page, {
      toast: (message, tone) =>
        void ctx.toast.show({title: message, variant: tone === 'error' || tone === 'success' ? tone : 'default'}),
      capture: {exclude: CONCIV_UI_SELECTOR, plugins: capturePlugins},
      pick: () => grab.api.comment(),
      symbolicate: (input) => symbolicate(input.frames),
    })
    ctx.provide(ReactTree, makeReactTree(ctx.log))
    ctx.add(BrowserTabUrl, {redact: redactedUrl})

    return () => {
      operations.dispose()
      grab.dispose()
    }
  },
})

export function makeReactTree(log: BaseContext['log']): ReactTree {
  const refs: Refs = {map: new Map(), n: 0}
  return {
    rootFibers,
    dehydrate,
    describe,
    locate: (element) => locate(element, (found) => addRef(found, refs)),
    frames: (element) => reactBridge.framesForElement(element, log),
  }
}
