import {createMemo, onCleanup, onMount, Show, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  createKeyed,
  Panel,
  SettingsPage,
  type BaseContext,
  type Context,
  type PanelTab,
} from '@conciv/frontend-plugin-api'
import type {DevtoolsHook} from './react-devtools-hook.js'
import {DevtoolsReport, type PanelReport} from './react-devtools-report.js'
import {DEVTOOLS_CHOICE_KEY, DevtoolsChoiceSchema, devtoolsChoiceInitial, devtoolsWanted} from './stores.js'

const THEME_KEY = 'React::DevTools::theme'

const FRAME_READY = 'conciv-devtools-frame-ready'

const FRAME_FAILED = 'conciv-devtools-frame-failed'

const ROW = 'react-devtools-panel'

const LABEL = 'React DevTools panel'

function writeTheme(frame: HTMLIFrameElement, mode: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(mode))
    window.dispatchEvent(new Event(THEME_KEY))
    frame.contentWindow?.dispatchEvent(new Event(THEME_KEY))
  } catch {}
}

function messagePayload(data: unknown): unknown {
  return typeof data === 'object' && data !== null && 'payload' in data ? data.payload : undefined
}

function messageEvent(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || !('event' in data)) return undefined
  const name = data.event
  return typeof name === 'string' ? name : undefined
}

function runFrameBundle(frame: HTMLIFrameElement, source: string): void {
  const framed = frame.contentDocument
  if (framed === null) return
  const script = framed.createElement('script')
  script.textContent = source
  framed.head.append(script)
}

type Wall = {
  readonly onReady: () => void
  readonly onFailed: (reason: string) => void
  readonly toFrame: () => void
  readonly fromFrame: () => void
  readonly operations: () => void
}

function relay(frame: HTMLIFrameElement, wall: Wall): () => void {
  const onMessage = (event: MessageEvent) => {
    const target = frame.contentWindow
    const name = messageEvent(event.data)
    if (target === null || name === undefined) return
    if (event.source === target) {
      if (name === FRAME_READY) wall.onReady()
      else if (name === FRAME_FAILED) wall.onFailed(String(messagePayload(event.data)))
      else wall.fromFrame()
      return
    }
    if (event.source !== window) return
    wall.toFrame()
    if (name === 'operations') wall.operations()
    target.postMessage(event.data, location.origin)
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}

function mountReactDevtools(
  frame: HTMLIFrameElement,
  hook: DevtoolsHook,
  log: BaseContext['log'],
  mode: Accessor<'light' | 'dark'>,
  report: PanelReport,
  update: (next: Partial<PanelReport['frame']>) => void,
  tick: (waitedMs: number) => void,
): () => void {
  createKeyed(mode, (chosen) => writeTheme(frame, chosen))
  let live = true

  const announce = () => {
    const found = hook.report()
    log.info({
      message: `react devtools attached: hook ${found.incumbent}, ${found.renderers} renderers, ${found.roots} roots`,
      action: 'page',
    })
  }

  const stopRelay = relay(frame, {
    onReady: () => {
      if (!live) return
      update({ready: true})
      if (hook.state === 'conflict') return
      void hook.read().then((result) => {
        if (!live) return
        update({pageReact: result.pageReact, renderers: result.renderers})
        announce()
      })
    },
    onFailed: (failure) => {
      update({failed: failure})
      log.warn({message: `react devtools failed while reading a component: ${failure}`, action: 'page'})
    },
    toFrame: () => update({toFrame: report.frame.toFrame + 1}),
    fromFrame: () => update({fromFrame: report.frame.fromFrame + 1}),
    operations: () => update({operations: report.frame.operations + 1}),
  })

  const started = performance.now()
  const ticking = setInterval(() => {
    if (report.frame.operations > 0 || report.frame.failed !== '') clearInterval(ticking)
    else tick(performance.now() - started)
  }, 500)

  void Promise.all([import('react-dom/client'), import('./.generated/devtools-frame.js')]).then(
    ([, {default: source}]) => {
      if (!live) return
      runFrameBundle(frame, source)
      update({loaded: true})
    },
  )

  return () => {
    live = false
    clearInterval(ticking)
    stopRelay()
  }
}

function makeDevtoolsPane(hook: DevtoolsHook, log: BaseContext['log']) {
  return (props: {readonly mode: 'light' | 'dark'}): JSX.Element => {
    const [report, setReport] = createStore<PanelReport>({
      state: hook.state,
      hook: hook.report(),
      frame: {
        loaded: false,
        ready: false,
        pageReact: false,
        renderers: 0,
        toFrame: 0,
        fromFrame: 0,
        operations: 0,
        waitedMs: 0,
        failed: '',
      },
    })
    const update = (next: Partial<PanelReport['frame']>) => {
      setReport('frame', next)
      setReport('hook', hook.report())
    }
    const tick = (waitedMs: number) => setReport('frame', 'waitedMs', waitedMs)
    const refused = () =>
      hook.state === 'conflict' || (report.frame.ready && (report.frame.renderers === 0 || !report.frame.pageReact))
    let frame: HTMLIFrameElement | undefined
    onMount(() => {
      if (frame === undefined || hook.state === 'conflict') return
      onCleanup(mountReactDevtools(frame, hook, log, () => props.mode, report, update, tick))
    })
    return (
      <div class="flex flex-col h-full min-h-0 w-full">
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- the frame runs our own bundle and must stay same-origin to share localStorage and take the script */}
        <iframe
          class="border-none flex-1 min-h-0 w-full"
          classList={{hidden: refused()}}
          title="React DevTools"
          src="about:blank"
          ref={(element) => (frame = element)}
        />
        <Show when={report.frame.operations === 0 || report.frame.failed !== ''}>
          <DevtoolsReport report={report} />
        </Show>
      </div>
    )
  }
}

export function addReactDevtools(ctx: Context, hasReact: Accessor<boolean>): void {
  const ui = ctx.ui
  const stored = ctx.storage.store(DEVTOOLS_CHOICE_KEY, {
    schema: DevtoolsChoiceSchema,
    initial: devtoolsChoiceInitial,
  })
  const choice = () => stored.value?.enabled ?? null
  const sawReact = createMemo((seen: boolean) => seen || hasReact(), false)
  const [prepared, setPrepared] = createStore<{hook: DevtoolsHook | undefined}>({hook: undefined})
  const running = () => prepared.hook !== undefined
  const enabled = () => devtoolsWanted(choice(), sawReact())
  const pending = () => enabled() && !running()
  const listed = () => sawReact() && running() && choice() !== false

  const wanted = createMemo((once: boolean) => once || enabled(), false)

  createKeyed(
    () => (wanted() ? true : undefined),
    () =>
      void import('./react-devtools-hook.js').then(({prepareDevtoolsHook}) => {
        const hook = prepareDevtoolsHook()
        ctx.log.info({
          message: 'react devtools hook prepared',
          action: 'page',
          hook: hook.report().incumbent,
          state: hook.state,
        })
        setPrepared('hook', hook)
      }),
  )

  ctx.add(SettingsPage, {
    id: ROW,
    page: 'general',
    section: 'general',
    title: LABEL,
    entries: [{id: ROW, title: LABEL, keywords: 'react devtools components panel'}],
    render: () => (
      <Show when={sawReact()}>
        <ui.SettingsRow
          id={ROW}
          title={LABEL}
          description="On, conciv shows a React tab beside Chat and Terminal and installs the React DevTools hook on this page. Off, none of it runs."
        >
          <div class="flex gap-2 items-center">
            <Show when={pending()}>
              <span class="text-sm color-muted">Starts on the next page load</span>
              <ui.Button variant="neutral" onClick={() => window.location.reload()}>
                Reload now
              </ui.Button>
            </Show>
            <ui.Switch
              label={LABEL}
              hideLabel
              checked={enabled()}
              onChange={(checked: boolean) =>
                stored.update((draft: {enabled: boolean | null}) => {
                  draft.enabled = checked
                })
              }
            />
          </div>
        </ui.SettingsRow>
      </Show>
    ),
  })

  const tab: PanelTab = {id: 'react-devtools', title: 'React', pinned: true}
  ctx.add(Panel, {
    id: tab.id,
    region: 'pane',
    list: () => (listed() ? [tab] : []),
    render: () => (
      <Show when={prepared.hook} keyed>
        {(hook) => {
          const Pane = makeDevtoolsPane(hook, ctx.log)
          return <Pane mode={ctx.appearance.mode()} />
        }}
      </Show>
    ),
  })
}
