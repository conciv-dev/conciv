import {createLazyFileRoute, useRouter} from '@tanstack/solid-router'
import {useQuery, useMutation} from '@conciv/client'
import {createHotkeys, formatForDisplay} from '@tanstack/solid-hotkeys'
import {makeEventListener} from '@solid-primitives/event-listener'
import {For, Show, Suspense, createMemo, createUniqueId, on, onCleanup, onMount, type JSX} from 'solid-js'
import {Button, buttonClass, createResizable, Kbd, Tooltip} from '@conciv/ui-kit-system'
import ChevronUp from 'lucide-solid/icons/chevron-up'
import Columns2 from 'lucide-solid/icons/columns-2'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import X from 'lucide-solid/icons/x'
import {useAppData, useConnectionGeneration, usePreferences, useSuppressed} from '../app/context.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {PaneProvider} from '../app/pane-provider.js'
import {useStartFailed} from '../app/start-session.js'
import {ChatPane} from '../pane/chat-pane.js'
import {RefreshButton} from '../shell/refresh-button.js'
import {ContextTracker} from '../pane/context-tracker.js'
import {SessionSelector} from '../composer/session-selector.js'
import {SessionPillPending, UsagePending} from '../shell/pending.js'
import {NoticeSurface} from '../shell/notice-context.js'
import {EngineUnreachableNotice} from '../shell/engine-notice.js'
import {quickExitOptions, quickSearchFor} from '../lib/quick-search.js'
import {usePopOut} from '../shell/pop-out.js'
import {Link} from '../lib/link.js'
import {PluginSession} from '../shell/plugin-surfaces.js'

const CLOSE =
  'bg-transparent border-none color-muted text-chat-xl leading-inherit cursor-pointer inline-flex items-center justify-center size-8 rounded-chat-surface-sm trans-color-bg hover:color-base hover:bg-active'

const HEADER_LINK = buttonClass({variant: 'ghost', size: 'icon-custom', class: CLOSE})

const PANE_ACTION = 'color-faint text-xs leading-3.5 pad-optical-1.75 svg:icon-line'

export const Route = createLazyFileRoute('/quick')({component: QuickLayer})

function qtShellClass(): string {
  return 'text-sm color-base leading-chat font-normal font-chat border-b border-base rounded-b-chat-surface-lg bg-raised flex flex-col pointer-events-auto transition-transform duration-300 ease-chat-expo shadow-lg left-0 right-0 top-0 fixed backdrop-blur-20 backdrop-saturate-140 after:accent-sweep after:opacity-55 after:h-px after:content-empty after:inset-x-0 after:absolute after:-bottom-px translate-y-0 starting:-translate-y-full'
}

function resetPaneFlex(row: HTMLDivElement | undefined): void {
  for (const el of row?.querySelectorAll<HTMLElement>('[data-conciv-qt-pane]') ?? []) el.style.flex = ''
}

const PANE_SESSIONS_SCOPE = {id: 'quick-pane-sessions'}

type GutterDrag = {prev: HTMLElement; next: HTMLElement; startX: number; prevW: number; total: number}

function createGutterDrag(): (e: PointerEvent) => void {
  let drag: GutterDrag | undefined
  makeEventListener(window, 'pointermove', (ev: PointerEvent) => {
    if (!drag) return
    const newPrev = Math.max(180, Math.min(drag.total - 180, drag.prevW + (ev.clientX - drag.startX)))
    drag.prev.style.flex = `0 0 ${newPrev}px`
    drag.next.style.flex = '1 1 0'
  })
  makeEventListener(window, 'pointerup', () => {
    drag = undefined
  })
  return (e) => {
    e.preventDefault()
    if (!(e.currentTarget instanceof HTMLElement)) return
    const gutter = e.currentTarget
    const prev = gutter.previousElementSibling
    const next = gutter.nextElementSibling
    if (!(prev instanceof HTMLElement) || !(next instanceof HTMLElement)) return
    const prevW = prev.getBoundingClientRect().width
    const nextW = next.getBoundingClientRect().width
    drag = {prev, next, startX: e.clientX, prevW, total: prevW + nextW}
  }
}

function PopOutLink(props: {sessionId: string}): JSX.Element {
  const popOut = usePopOut(() => props.sessionId)
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        class={HEADER_LINK}
        aria-label="Pop out to a window"
        asChild={(triggerProps) => (
          <Link {...popOut.link()} {...triggerProps({onClick: popOut.click})}>
            <PictureInPicture2 class="size-5 block" aria-hidden="true" />
          </Link>
        )}
      />
      <Tooltip.Content>Pop out to a window</Tooltip.Content>
    </Tooltip.Root>
  )
}

function QuickTerminalHeader(props: {
  splitShortcut: string | undefined
  focusedPane: string | undefined
  onSplit: () => void
  exit: ReturnType<typeof quickExitOptions>
}): JSX.Element {
  return (
    <header class="pad-optical-3.5 border-b border-base flex shrink-0 items-center">
      <span class="tracking-chat-tight font-semibold flex gap-2 items-center">
        <span class="text-base color-primary" aria-hidden="true">
          ✦
        </span>
        <span class="block text-cap-box">conciv</span>
      </span>
      <span class="text-chat-xs color-faint leading-4 tracking-widest font-medium font-chat-mono pad-optical-1 border border-strong rounded-chat-pill uppercase">
        <span class="block text-cap-box">quick terminal</span>
      </span>
      <span class="flex-1" />
      <Show when={props.focusedPane}>{(sessionId) => <PopOutLink sessionId={sessionId()} />}</Show>
      <SplitPaneButton shortcut={props.splitShortcut} onSplit={props.onSplit} />
      <CloseQuickTerminalLink exit={props.exit} />
    </header>
  )
}

function SplitPaneButton(props: {shortcut: string | undefined; onSplit: () => void}): JSX.Element {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        onClick={props.onSplit}
        asChild={(triggerProps) => (
          <Button {...triggerProps()} variant="ghost" size="icon-custom" class={CLOSE} aria-label="Split pane">
            <Columns2 class="size-5 block" aria-hidden="true" />
          </Button>
        )}
      />
      <Tooltip.Content>
        Split pane
        <Show when={props.shortcut}>{(shortcut) => <Kbd>{shortcut()}</Kbd>}</Show>
      </Tooltip.Content>
    </Tooltip.Root>
  )
}

function CloseQuickTerminalLink(props: {exit: ReturnType<typeof quickExitOptions>}): JSX.Element {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        class={HEADER_LINK}
        aria-label="Close quick terminal"
        asChild={(triggerProps) => (
          <Link {...props.exit} {...triggerProps()}>
            <ChevronUp class="size-1em block" aria-hidden="true" />
          </Link>
        )}
      />
      <Tooltip.Content>Close quick terminal</Tooltip.Content>
    </Tooltip.Root>
  )
}

function ClosePaneButton(props: {onClose: () => void}): JSX.Element {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        onClick={(event) => {
          event.stopPropagation()
          props.onClose()
        }}
        asChild={(triggerProps) => (
          <Button {...triggerProps()} variant="ghost" size="icon-custom" class={PANE_ACTION} aria-label="Close pane">
            <X size={14} aria-hidden="true" />
          </Button>
        )}
      />
      <Tooltip.Content>Close pane</Tooltip.Content>
    </Tooltip.Root>
  )
}

function PaneUsage(props: {sessionId: string}): JSX.Element {
  const appData = useAppData()
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: props.sessionId}}))
  return <ContextTracker usage={session.data?.usage ?? null} />
}

function QuickLayer(): JSX.Element {
  const appData = useAppData()
  const suppressed = useSuppressed()
  const preferences = usePreferences()
  const router = useRouter()
  const generation = useConnectionGeneration()
  const search = Route.useSearch()
  const onGutterDown = createGutterDrag()
  const paneIds = createMemo(
    on(
      () => search().panes,
      () => search().panes.filter((sessionId) => !appData.sessionDeleted(sessionId)),
    ),
  )
  const focusedIndex = () => Math.min(search().focus, Math.max(0, paneIds().length - 1))

  let rowEl: HTMLDivElement | undefined

  const exit = () => quickExitOptions(search().from)
  const leave = () => void router.navigate(exit())
  const navigateSearch = (ids: string[], focus: number) =>
    router.navigate({to: '/quick', search: quickSearchFor(ids, focus)})
  const setSearch = (ids: string[], focus: number) => void navigateSearch(ids, focus)

  const openPane = (sessionId: string): void => {
    const ids = [...paneIds(), sessionId]
    setSearch(ids, ids.length - 1)
    void appData.invalidateSession(sessionId)
    resetPaneFlex(rowEl)
  }

  const startFailed = useStartFailed()
  const createFreshPane = useMutation(() =>
    appData.utils.sessions.create.mutationOptions({
      scope: PANE_SESSIONS_SCOPE,
      onSuccess: appData.sessionCreated,
      onError: startFailed,
    }),
  )

  const addFreshPane = (): void => {
    if (createFreshPane.isPending) return
    createFreshPane.mutate(undefined, {onSuccess: ({sessionId}) => openPane(sessionId)})
  }

  const deletePaneSession = useMutation(() =>
    appData.utils.sessions.delete.mutationOptions({
      scope: PANE_SESSIONS_SCOPE,
      onSettled: (_outcome, _error, input) => appData.invalidateSession(input.sessionId),
    }),
  )

  const closePane = (index: number) => {
    const ids = paneIds()
    const closed = ids[index]
    if (closed) deletePaneSession.mutate({sessionId: closed})
    const remaining = ids.filter((_, i) => i !== index)
    if (remaining.length === 0) {
      leave()
      return
    }
    setSearch(remaining, Math.min(focusedIndex(), remaining.length - 1))
    resetPaneFlex(rowEl)
  }

  const focusPane = (index: number) => {
    if (index !== search().focus) setSearch(paneIds(), index)
  }

  const activatePane = (index: number, id: string) => {
    const ids: string[] = [...paneIds()]
    ids[index] = id
    return navigateSearch(ids, index)
  }

  const resize = createResizable({
    initial: Math.round(window.innerHeight * 0.52),
    min: 200,
    collapseAt: 120,
    storageKey: 'conciv-qt-height',
    grow: () => 'down',
    onCollapse: leave,
  })

  createHotkeys(() =>
    preferences
      .shortcut('quickNewPane')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => addFreshPane()})),
  )

  const splitBinding = () => {
    const binding = preferences.shortcut('quickNewPane')[0]
    return binding ? formatForDisplay(binding) : undefined
  }

  let restoreFocus: HTMLElement | null = null
  onMount(() => {
    restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  })
  onCleanup(() => restoreFocus?.focus())

  return (
    <section
      class={qtShellClass()}
      data-conciv-qt
      data-conciv-suppressed={suppressed()}
      inert={suppressed() !== undefined}
      aria-hidden={suppressed() === undefined ? undefined : true}
      style={{height: `${resize.size()}px`}}
      role="dialog"
      aria-label="conciv quick terminal"
    >
      <EngineUnreachableNotice />
      <QuickTerminalHeader
        splitShortcut={splitBinding()}
        focusedPane={paneIds()[focusedIndex()]}
        onSplit={() => addFreshPane()}
        exit={exit()}
      />
      <NoticeSurface />
      <div
        class="flex flex-1 min-h-0 overflow-x-auto"
        ref={(el) => {
          rowEl = el
        }}
      >
        <For each={paneIds()}>
          {(id, index) => {
            const sessionPillId = createUniqueId()
            return (
              <>
                <Show when={index() > 0}>
                  <div
                    class="shrink-0 grow-0 basis-1.75 cursor-col-resize relative before:bg-active before:content-empty before:transition-colors before:duration-120 before:ease-chat before:inset-x-0.75 before:inset-y-0 before:absolute hover:before:bg-primary"
                    aria-hidden="true"
                    onPointerDown={onGutterDown}
                  />
                </Show>
                <PaneProvider
                  sessionId={id}
                  onNewSession={addFreshPane}
                  onReplaceSession={(next) => activatePane(index(), next)}
                >
                  <Show when={focusedIndex() === index()}>
                    <PluginSession sessionId={id} />
                  </Show>
                  <section
                    aria-labelledby={sessionPillId}
                    data-conciv-qt-pane
                    data-agent-hidden={focusedIndex() === index() ? undefined : ''}
                    class={`flex flex-1 flex-col min-h-0 min-w-55 transition-opacity duration-160 ease-chat relative ${focusedIndex() === index() ? 'before:content-empty before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-primary before:opacity-90' : 'opacity-62'}`}
                    onPointerDown={() => focusPane(index())}
                    on:focusin={() => {
                      if (focusedIndex() !== index()) focusPane(index())
                    }}
                  >
                    <div class="text-xs color-faint font-chat-mono pad-optical-2.25 border-b border-base flex shrink-0 items-center">
                      <Suspense fallback={<SessionPillPending />}>
                        <SessionSelector
                          activeId={() => id}
                          onActivate={(next) => activatePane(index(), next)}
                          onNewSession={addFreshPane}
                          triggerId={sessionPillId}
                        />
                      </Suspense>
                      <Suspense fallback={<UsagePending />}>
                        <PaneUsage sessionId={id} />
                      </Suspense>
                      <span class="flex-1" />
                      <RefreshButton class={PANE_ACTION} />
                      <ClosePaneButton onClose={() => closePane(index())} />
                    </div>
                    <Show when={{sessionId: id, generation: generation()}} keyed>
                      {(paneKey) => <ChatPane sessionId={paneKey.sessionId} />}
                    </Show>
                  </section>
                </PaneProvider>
              </>
            )
          }}
        </For>
      </div>
      <div
        class="rounded-full bg-active color-faint h-2 w-11.5 cursor-ns-resize bottom-1.25 left-1/2 absolute z-2 focus-visible:outline-none focus-visible:bg-primary hover:bg-current -translate-x-1/2"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize quick terminal height"
        aria-valuemin={200}
        aria-valuenow={Math.round(resize.size())}
        tabindex={0}
        onPointerDown={resize.onPointerDown}
        onKeyDown={resize.onKeyDown}
      />
    </section>
  )
}
