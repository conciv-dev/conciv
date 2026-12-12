import {z} from 'zod'
import {onCleanup} from 'solid-js'
import {useQueryClient, type QueryClient} from '@conciv/client'
import {
  createKeyed,
  Plugin,
  Slot,
  Style,
  ToolRegistry,
  type BaseContext,
  type MountedSession,
} from '@conciv/frontend-plugin-api'
import {NoteCard, OpaqueNoteCard} from '@internal/frontend-app-api'
import {BrowserTabUrl, Page, PageOperation, ReactTree} from '@conciv/frontend-plugin-api/page'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {answerCommands} from './attachment.js'
import {makeHighlight} from './highlight.js'
import {makePageOperations} from './operations.js'
import {GrabNoteCard} from './grab-card.js'
import {PageFailedTool, PageToolCard} from './cards.js'
import {SessionCaptures} from './captures.js'
import {Definition, Operations} from '@conciv/protocol/page'
import {PAGE_TOOL_PREFIX, GRAB_NOTE_ORIGIN} from './page-helpers.js'
import {pageErrors} from './errors/errors.js'
import {makeSimulator} from './simulator.js'
import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import {addRef, type Refs} from './snapshot.js'
import {dehydrate} from './dehydrate.js'
import {describe, followRootFibers, installReactBridge, locate, makeTracker, reactBridge, watchFibers} from './react.js'
import {createReactGrab} from './grab.js'
import {makeGrabNotePicker} from './grab-note.js'
import {capturePlugins} from './screenshot.js'
import {redactedUrl} from './redacted-url.js'
import pluginCss from './.generated/css.js'

const PageOptionsSchema = z
  .object({taskTimeoutMs: z.number().int().positive().optional(), root: z.string().min(1).optional()})
  .catch({})

export default Plugin.define({
  enforce: 'pre',
  beforeRegister: installReactBridge,
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const routed = () => ctx.sessions.current()
    const attached = () => ctx.sessions.attached()

    const queryClient = useQueryClient()
    const symbolicate = symbolicateInSession(routed, queryClient)

    const root = () => PageOptionsSchema.parse(ctx.options).root
    const highlight = makeHighlight({
      opener: {symbolicate, desktop: ctx.desktop},
      toast: (title, variant) => void ctx.toast.show({title, variant}),
      root,
    })
    const simulator = makeSimulator({
      session: () => attached()?.id ?? null,
      taskTimeoutMs: () => PageOptionsSchema.parse(ctx.options).taskTimeoutMs,
      log: ctx.log,
      signal: ctx.signal,
      onStop: (sessionId) => {
        const session = attached()

        if (session?.id === sessionId) void session.run.interrupt()
      },
    })
    const tracker = makeTracker(ctx.log)
    onCleanup(tracker.dispose)
    const operations = makePageOperations(
      [highlight.effect],
      simulator,
      tracker,
      (title) => void ctx.toast.show({title, variant: 'error'}),
      ctx.log,
      root,
      () => ctx.servers.list().flatMap((id) => ctx.servers.get(id)?.url ?? []),
      () => ctx.app.inspectable(),
    )

    createKeyed(
      () => {
        const session = ctx.sessions.attached()

        return session?.server.compatible && session.server.connected ? session : undefined
      },
      (session) => {
        const answering = new AbortController()
        void answerCommands(
          {session, operations, registered: () => ctx.list(PageOperation), log: ctx.log},
          answering.signal,
        )

        onCleanup(() => answering.abort())
      },
    )

    ctx.add(Slot, {
      at: 'page.overlay',
      hides: false,
      render: () => <div ref={(element) => onCleanup(simulator.mount(element))} />,
    })

    createKeyed(
      () => {
        const session = attached()

        const going = session?.run.status() === 'running' || session?.run.outside() === 'running'

        return session?.server.connected && going ? session : undefined
      },
      (session) => onCleanup(simulator.hold(session.id)),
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
      capture: {
        get exclude() {
          return ctx.app.inspectable() ? '' : CONCIV_UI_SELECTOR
        },
        plugins: capturePlugins,
      },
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

function makeReactTree(log: BaseContext['log']): ReactTree {
  const refs: Refs = {map: new Map(), n: 0}
  return {
    rootFibers: followRootFibers(log),
    watch: (match) => watchFibers(log, match),
    dehydrate,
    describe,
    locate: (element) => locate(element, (found) => addRef(found, refs)),
    frames: (element) => reactBridge.framesForElement(element, log),
  }
}

function symbolicateInSession(routed: () => MountedSession | undefined, queryClient: QueryClient) {
  return (frames: Parameters<Page['symbolicate']>[0]['frames']) => {
    const session = routed()

    if (!session) return Promise.reject(pageErrors.SESSION_NOT_ROUTED())

    return queryClient.fetchQuery(
      session.server.client.rpc(Definition).symbolicate.queryOptions({input: {frames: [...frames]}}),
    )
  }
}
