import {Link} from '../lib/link.js'
import X from 'lucide-solid/icons/x'
import {toRawHotkey} from '../lib/hotkey.js'
import {ChatPane} from '../pane/chat-pane.js'
import {usePopOut} from '../shell/pop-out.js'
import {leaveOnEscape} from '../lib/escape.js'
import {useRpc} from '../app/engine-provider.js'
import type {SessionMeta} from '@conciv/protocol'
import {SessionId} from '@conciv/types/chat-types'
import Columns2 from 'lucide-solid/icons/columns-2'
import {useWidgetAddress} from '../lib/navigate.js'
import {PaneProvider} from '../app/pane-provider.js'
import ChevronUp from 'lucide-solid/icons/chevron-up'
import {useSessions} from '../app/sessions-provider.js'
import {RefreshButton} from '../shell/refresh-button.js'
import {NoticeSurface} from '../shell/notice-context.js'
import {usePageHost} from '../app/page-host-provider.js'
import {ContextTracker} from '../pane/context-tracker.js'
import {PluginSession} from '../shell/plugin-surfaces.js'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {usePreferences} from '../app/preferences-provider.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {SessionSelector} from '../composer/session-selector.js'
import {EngineUnreachableNotice} from '../shell/engine-notice.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {useMutation, useQuery, useQueryClient} from '@conciv/client'
import {SessionPillPending, UsagePending} from '../shell/pending.js'
import {createHotkeys, formatForDisplay} from '@tanstack/solid-hotkeys'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import {quickExitOptions, quickSearchFor} from '../lib/quick-search.js'
import {Button, buttonClass, createResizable, Kbd, Tooltip} from '@conciv/ui-kit-system'
import {createUniqueId, For, type JSX, onCleanup, onMount, Show, Suspense, untrack} from 'solid-js'

const HEADER_LINK = buttonClass({variant: 'ghost', size: 'icon'})

export const Route = createLazyFileRoute('/quick')({component: QuickLayer})

function qtShellClass(): string {
  return 'text-base color-base leading-chat font-normal font-sans border-b border-base rounded-b-xl bg-raised flex flex-col pointer-events-auto transition-transform duration-300 ease-expo shadow-lg left-0 right-0 top-0 fixed backdrop-blur-20 backdrop-saturate-140 after:bg-[linear-gradient(90deg,transparent,var(--chat-accent),transparent)] after:opacity-55 after:h-px after:content-empty after:inset-x-0 after:absolute after:-bottom-px translate-y-0 starting:-translate-y-full'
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

function QuickTerminalHeader(props: {
  splitShortcut: string | undefined
  focusedPane: string | undefined
  onSplit: () => void
  exit: ReturnType<typeof quickExitOptions>
}): JSX.Element {
  return (
    <header class="pad-optical-3.5 border-b border-base flex shrink-0 items-center">
      <span class="tracking-chat-tight font-semibold flex gap-2 items-center">
        <span class="text-lg color-primary" aria-hidden="true">
          ✦
        </span>
        <span class="block text-cap-box">conciv</span>
      </span>
      <span class="text-xs color-faint leading-4 tracking-widest font-medium font-mono pad-optical-1 border border-strong rounded-pill min-w-0 me-auto uppercase">
        <span class="block min-w-0 truncate text-cap-box">quick terminal</span>
      </span>
      <div class="flex shrink-0 items-center">
        <Show when={props.focusedPane}>
          {(sessionId) => {
            const popOut = usePopOut(sessionId)
            return (
              <Tooltip.Root>
                <Tooltip.Trigger
                  asChild={(triggerProps) => (
                    <Link
                      {...popOut.link()}
                      {...triggerProps({onClick: popOut.click})}
                      class={HEADER_LINK}
                      aria-label="Pop out to a window"
                    >
                      <PictureInPicture2 class="block" aria-hidden="true" />
                    </Link>
                  )}
                />
                <Tooltip.Content>Pop out to a window</Tooltip.Content>
              </Tooltip.Root>
            )
          }}
        </Show>
        <Tooltip.Root>
          <Tooltip.Trigger
            asChild={(triggerProps) => (
              <Button {...triggerProps({onClick: props.onSplit})} variant="ghost" size="icon" aria-label="Split pane">
                <Columns2 class="block" aria-hidden="true" />
              </Button>
            )}
          />
          <Tooltip.Content>
            Split pane
            <Show when={props.splitShortcut}>{(shortcut) => <Kbd>{shortcut()}</Kbd>}</Show>
          </Tooltip.Content>
        </Tooltip.Root>
        <Tooltip.Root>
          <Tooltip.Trigger
            asChild={(triggerProps) => (
              <Link {...props.exit} {...triggerProps()} class={HEADER_LINK} aria-label="Close quick terminal">
                <ChevronUp class="block" aria-hidden="true" />
              </Link>
            )}
          />
          <Tooltip.Content>Close quick terminal</Tooltip.Content>
        </Tooltip.Root>
      </div>
    </header>
  )
}

function PaneUsage(props: {session: SessionMeta | undefined}): JSX.Element {
  return <ContextTracker usage={props.session?.usage ?? null} />
}

function QuickLayer(): JSX.Element {
  const {utils} = useRpc()
  const queryClient = useQueryClient()
  const sessions = useSessions()
  const layers = useLayers()
  const preferences = usePreferences()
  const {navigate} = useWidgetAddress('quick')
  const search = Route.useSearch()
  const onGutterDown = createGutterDrag()
  const context = Route.useRouteContext()
  const paneIds = () => context().panes
  const focusedIndex = () => Math.min(search().focus, Math.max(0, paneIds().length - 1))

  let rowEl: HTMLDivElement | undefined

  const exit = () => quickExitOptions(search().from)
  const leave = () => navigate(exit())
  const navigateSearch = (ids: string[], focus: number) => navigate({to: '/quick', search: quickSearchFor(ids, focus)})

  const openPane = (sessionId: string): void => {
    const ids = [...paneIds(), sessionId]
    navigateSearch(ids, ids.length - 1)
    void sessions.refresh(sessionId)
    resetPaneFlex(rowEl)
  }

  const addFreshPane = (): void => openPane(SessionId.parse(`ses_${crypto.randomUUID()}`))

  const deletePaneSession = useMutation(() => utils.sessions.delete.mutationOptions({scope: PANE_SESSIONS_SCOPE}))

  const closePane = (index: number) => {
    const ids = paneIds()
    const closed = ids[index]
    const made =
      closed !== undefined && queryClient.getQueryData(utils.sessions.get.queryKey({input: {sessionId: closed}}))
    if (made) deletePaneSession.mutate({sessionId: closed})
    const remaining = ids.filter((_, i) => i !== index)
    if (remaining.length === 0) {
      leave()
      return
    }
    navigateSearch(remaining, Math.min(focusedIndex(), remaining.length - 1))
    resetPaneFlex(rowEl)
  }

  const focusPane = (index: number) => {
    if (index !== search().focus) navigateSearch(paneIds(), index)
  }

  const activatePane = async (index: number, id: string) => {
    const ids: string[] = [...paneIds()]
    ids[index] = id
    await navigateSearch(ids, index)
  }

  const resize = createResizable({
    initial: Math.round(untrack(() => usePageHost().height()) * 0.52),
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

  const escape = leaveOnEscape(leave)

  let restoreFocus: HTMLElement | null = null
  onMount(() => {
    restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  })
  onCleanup(() => restoreFocus?.focus())

  return (
    <section
      class={qtShellClass()}
      data-conciv-qt
      onKeyDown={escape}
      data-conciv-suppressed={layers.anyHiding() ? '' : undefined}
      inert={layers.anyHiding()}
      aria-hidden={layers.anyHiding() || undefined}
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
            const session = useQuery(() => utils.sessions.get.queryOptions({input: {sessionId: id}}))
            const row = () => (session.isSuccess || session.isRefetchError ? session.data : undefined)
            return (
              <>
                <Show when={index() > 0}>
                  <div
                    class="shrink-0 grow-0 basis-1.75 cursor-col-resize relative before:bg-active before:content-empty before:transition-colors before:duration-120 before:ease-out before:inset-x-0.5 before:inset-y-0 before:absolute hover:before:bg-primary"
                    aria-hidden="true"
                    onPointerDown={onGutterDown}
                  />
                </Show>
                <PaneProvider
                  sessionId={id}
                  session={row()}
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
                    class={`flex flex-1 flex-col min-h-0 min-w-56 transition-opacity duration-160 ease-out relative ${focusedIndex() === index() ? 'before:content-empty before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-primary before:opacity-90' : 'opacity-62'}`}
                    onPointerDown={() => focusPane(index())}
                    on:focusin={() => {
                      if (focusedIndex() !== index()) focusPane(index())
                    }}
                  >
                    <div class="text-sm color-faint font-mono pad-optical-2.25 border-b border-base flex shrink-0 items-center gap-[var(--optical-px)]">
                      <Suspense fallback={<SessionPillPending />}>
                        <SessionSelector
                          activeId={() => id}
                          session={row()}
                          onActivate={(next) => activatePane(index(), next)}
                          onNewSession={addFreshPane}
                          triggerId={sessionPillId}
                        />
                      </Suspense>
                      <Suspense fallback={<UsagePending />}>
                        <PaneUsage session={row()} />
                      </Suspense>
                      <span class="flex-1" />
                      <RefreshButton size="icon-xs" />
                      <Tooltip.Root>
                        <Tooltip.Trigger
                          asChild={(triggerProps) => (
                            <Button
                              {...triggerProps({
                                onClick: (event: MouseEvent) => {
                                  event.stopPropagation()
                                  closePane(index())
                                },
                              })}
                              variant="ghost"
                              size="icon-xs"
                              aria-label="Close pane"
                            >
                              <X aria-hidden="true" />
                            </Button>
                          )}
                        />
                        <Tooltip.Content>Close pane</Tooltip.Content>
                      </Tooltip.Root>
                    </div>
                    <ChatPane sessionId={id} session={row()} />
                  </section>
                </PaneProvider>
              </>
            )
          }}
        </For>
      </div>
      <div
        class="rounded-full bg-active color-faint h-2 w-11 cursor-ns-resize bottom-1 left-1/2 absolute z-raised focus-visible:outline-none focus-visible:bg-primary hover:bg-current -translate-x-1/2"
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
