import {z} from 'zod'
import {from, onCleanup} from 'solid-js'
import {dehydrate} from './dehydrate.js'
import {createReactGrab} from './grab.js'
import {GrabNoteCard} from './grab-card.js'
import pluginCss from './.generated/css.js'
import {makeHighlight} from './highlight.js'
import {makeSimulator} from './simulator.js'
import {SessionCaptures} from './captures.js'
import {redactedUrl} from './redacted-url.js'
import {capturePlugins} from './screenshot.js'
import {answerCommands} from './attachment.js'
import {addRef, type Refs} from './snapshot.js'
import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import {makeGrabNotePicker} from './grab-note.js'
import {makePageOperations} from './operations.js'
import {symbolicateInSession} from './open-source.js'
import {PageFailedTool, PageToolCard} from './cards.js'
import {addReactDevtools} from './react-devtools/index.js'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {Definition, Operations} from '@conciv/protocol/page'
import {NoteCard, OpaqueNoteCard} from '@internal/frontend-app-api'
import {GRAB_NOTE_ORIGIN, PAGE_TOOL_PREFIX} from './page-helpers.js'
import {describe, followRootFibers, locate, makeTracker, reactBridge, watchFibers} from './react.js'
import {BrowserTabUrl, Page, PageOperation, ReactTree, SolidTree} from '@conciv/frontend-plugin-api/page'
import {makePageIntrospector, type PageFramework, type PageIntrospector, type SolidPage} from './framework.js'
import {
  type BaseContext,
  createKeyed,
  Plugin,
  Slot,
  Style,
  ToolRegistry,
  useQueryClient,
} from '@conciv/frontend-plugin-api'

const PageOptionsSchema = z
  .object({taskTimeoutMs: z.number().int().positive().optional(), root: z.string().min(1).optional()})
  .catch({})

export default Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const routed = () => ctx.sessions.current()
    const attached = () => ctx.sessions.attached()

    const queryClient = useQueryClient()
    const symbolicate = symbolicateInSession(routed, queryClient)

    const root = () => PageOptionsSchema.parse(ctx.options).root
    const highlight = makeHighlight({
      opener: {symbolicate, desktop: ctx.desktop},
      log: ctx.log,
      signal: ctx.signal,
      toast: (title, variant) => {
        if (!ctx.signal.aborted) ctx.toast.show({title, variant})
      },
      root,
    })
    const simulator = makeSimulator({
      session: () => attached()?.id ?? null,
      taskTimeoutMs: () => PageOptionsSchema.parse(ctx.options).taskTimeoutMs,
      log: ctx.log,
      onStop: (sessionId) => {
        const session = attached()

        if (session?.id === sessionId) void session.run.interrupt()
      },
    })
    const tracker = makeTracker(ctx.log)
    onCleanup(tracker.dispose)
    const resolveFramework = makePageIntrospector(ctx.log)
    const published: {set: ((resolved: PageFramework | null) => void) | null} = {set: null}
    const pageIntrospector: PageIntrospector = async () => {
      const resolved = await resolveFramework()
      if (ctx.signal.aborted) {
        if (resolved?.kind === 'solid') resolved.dispose()
        return null
      }
      if (resolved !== null) published.set?.(resolved)
      return resolved
    }
    const framework = from<PageFramework | null>((set) => {
      published.set = set
      void pageIntrospector()
      return () => {
        published.set = null
      }
    })
    const operations = makePageOperations(ctx, {
      effects: [highlight.effect],
      simulator,
      tracker,
      notify: (title) => void ctx.toast.show({title, variant: 'error'}),
      root,
      engines: () => ctx.servers.list().flatMap((id) => ctx.servers.get(id)?.url ?? []),
      inspectable: () => ctx.app.inspectable(),
      introspect: pageIntrospector,
    })

    createKeyed(
      () => {
        const read = framework()
        return read?.kind === 'solid' ? read : undefined
      },
      (solid) => {
        onCleanup(ctx.provide(SolidTree, makeSolidTree(solid)))
        onCleanup(solid.dispose)
      },
    )

    createKeyed(
      () => {
        const server = ctx.servers
          .list()
          .flatMap((id) => ctx.servers.get(id) ?? [])
          .find((listed) => listed.builtin)

        return server?.compatible && server.connected ? server : undefined
      },
      (server) => {
        onCleanup(
          answerCommands({
            signal: ctx.signal,
            client: server.client,
            tabId: ctx.browserTab.id,
            operations,
            registered: () => ctx.list(PageOperation),
            log: ctx.log,
          }),
        )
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
    const reactTree = makeReactTree(ctx.log)
    addReactDevtools(ctx, reactTree)
    ctx.provide(ReactTree, reactTree)
    ctx.add(BrowserTabUrl, {redact: redactedUrl})

    return grab.dispose
  },
})

function makeSolidTree(page: SolidPage): SolidTree {
  const refs: Refs = {map: new Map(), n: 0}
  return {
    major: () => page.major,
    describe: (element) => page.introspector.describe(element),
    locate: (element) => page.introspector.locate(element, (found) => addRef(found, refs)),
  }
}

function makeReactTree(log: BaseContext['log']): ReactTree {
  const refs: Refs = {map: new Map(), n: 0}
  return {
    rootFibers: followRootFibers(log),
    watch: (match, onValue) => watchFibers(log, match, onValue),
    dehydrate,
    describe,
    locate: (element) => locate(element, (found) => addRef(found, refs)),
    frames: (element) => reactBridge.framesForElement(element, log),
  }
}
