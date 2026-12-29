import {createMemo, onCleanup, onMount, Show, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Panel, type BaseContext, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {prepareDevtoolsHook, type DevtoolsHook} from './react-devtools-hook.js'
import {DevtoolsReport, type PanelReport} from './react-devtools-report.js'

const THEME_KEY = 'React::DevTools::theme'

const FRAME_READY = 'conciv-devtools-frame-ready'

const FRAME_FAILED = 'conciv-devtools-frame-failed'

export function installReactDevtools(log: BaseContext['log']): DevtoolsHook {
  const hook = prepareDevtoolsHook()
  log.info({
    message: `react devtools hook: ${hook.report().incumbent}, ${hook.state}`,
    action: 'page',
  })
  return hook
}

function writeTheme(mode: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(mode))
    window.dispatchEvent(new Event(THEME_KEY))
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
    wall.toFrame()
    if (name === 'operations') wall.operations()
    target.postMessage(event.data, '*')
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}

function mountReactDevtools(
  frame: HTMLIFrameElement,
  hook: DevtoolsHook,
  log: BaseContext['log'],
  mode: 'light' | 'dark',
  report: PanelReport,
  update: (next: Partial<PanelReport['frame']>) => void,
): () => void {
  writeTheme(mode)
  let live = true

  const announce = () => {
    const found = hook.report()
    log.info({
      message: `react devtools attached: hook ${found.incumbent}, ${found.renderers} renderers, ${found.roots} roots, page react ${report.frame.pageReact ? 'found' : 'not reachable'}`,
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
  const ticking = setInterval(() => update({waitedMs: performance.now() - started}), 500)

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
    const refused = () =>
      hook.state === 'conflict' || (report.frame.ready && (report.frame.renderers === 0 || !report.frame.pageReact))
    let frame: HTMLIFrameElement | undefined
    onMount(() => {
      if (frame === undefined || hook.state === 'conflict') return
      onCleanup(mountReactDevtools(frame, hook, log, props.mode, report, update))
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

export function addReactDevtoolsPanel(ctx: Context, hasReact: Accessor<boolean>, hook: DevtoolsHook): void {
  const tab: PanelTab = {id: 'react-devtools', title: 'React', pinned: true}
  const sawReact = createMemo((seen: boolean) => seen || hasReact(), false)
  const DevtoolsPane = makeDevtoolsPane(hook, ctx.log)

  ctx.add(Panel, {
    id: tab.id,
    region: 'pane',
    list: () => (sawReact() ? [tab] : []),
    render: () => (
      <Show when={ctx.appearance.mode()} keyed>
        {(mode) => <DevtoolsPane mode={mode} />}
      </Show>
    ),
  })
}
