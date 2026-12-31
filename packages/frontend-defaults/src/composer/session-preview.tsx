import {widgetErrors} from '@conciv/errors'
import {useInfiniteQuery} from '@conciv/client'
import {useRpc} from '../app/engine-provider.js'
import {createResumeCopy} from './resume-copy.js'
import {useAnnounce} from '../shell/notice-context.js'
import {HIGHLIGHT_MARKS} from './highlight-classes.js'
import {ConversationSkeleton} from '../pane/indicators.js'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import type {HarnessSessionId, SessionId} from '@conciv/types/chat-types'
import {type Chat, ChatProvider, Icon, MarkdownHighlightProvider, Thread} from '@conciv/ui-kit-chat'
import {createMemo, createUniqueId, type JSX, Match, Show, Suspense, Switch, untrack} from 'solid-js'
import {
  Button,
  ClipboardCopyButton,
  Empty,
  Kbd,
  Popover,
  TruncatedText,
  useFormatHotkey,
  useHotkeys,
} from '@conciv/ui-kit-system'

type PreviewTarget = {
  title: string
  project: string
  read: {harness: string; nativeId: HarnessSessionId; cwd?: string} | {sessionId: SessionId}
  matched: string[]
  resume: string | null
}

const PAGE_LIMIT = 40
const FOCUS_THREAD = 'Alt+ArrowRight'
const BACK_TO_SEARCH = 'Alt+ArrowLeft'
const CLOSE = 'Escape'
const RESUME_TOOLTIPS = {idle: 'Copy resume command', copied: 'Copied', failed: 'Copy failed'}
const FROM_THE_INPUT = {enableOnFormTags: true, preventDefault: true}
const FAILED = 'flex items-center gap-[var(--optical-px)] pad-optical-2 color-error text-sm leading-inherit'
const EARLIER = 'absolute inset-inline-0 top-0 z-raised flex flex-col gap-2 px-4 py-2.5 bg-base'

export function SessionPreview(props: {
  target: PreviewTarget | null
  open: boolean
  onDismiss: () => void
  anchor: () => HTMLElement | null
  input: () => HTMLElement | null
}): JSX.Element {
  const titleId = createUniqueId()
  return (
    <Popover.Root
      ids={{title: titleId}}
      open={props.open && props.target !== null}
      onOpenChange={(details) => {
        if (!details.open) props.onDismiss()
      }}
      modal={false}
      autoFocus={false}
      portalled={false}
      lazyMount
      unmountOnExit
      positioning={{placement: 'right-start', flip: ['left-start', 'bottom-start'], getAnchorElement: props.anchor}}
      persistentElements={[props.anchor, props.input]}
      finalFocusEl={props.input}
    >
      <Popover.Positioner>
        <Popover.Content class="w-sm max-w-viewport-inset overflow-hidden" aria-labelledby={titleId}>
          <Show when={props.target} keyed>
            {(target) => <PreviewBody target={target} input={props.input} />}
          </Show>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}

function PreviewBody(props: {target: PreviewTarget; input: () => HTMLElement | null}): JSX.Element {
  const {utils} = useRpc()
  const formatHotkey = useFormatHotkey()
  let viewport: HTMLElement | undefined
  const input = (before: string | null) => ({...props.target.read, before, limit: PAGE_LIMIT})
  const pages = useInfiniteQuery(() => ({
    ...utils.sessions.preview.infiniteOptions({
      input,
      initialPageParam: null,
      getNextPageParam: (page) => page.earlier,
    }),
    retry: false,
  }))
  useHotkeys({
    commands: [
      {hotkey: FOCUS_THREAD, action: () => viewport?.focus(), options: FROM_THE_INPUT},
      {hotkey: BACK_TO_SEARCH, action: () => props.input()?.focus(), options: FROM_THE_INPUT},
    ],
  })
  return (
    <div class="flex flex-col h-sm min-h-0 anim-combo">
      <header class="text-sm leading-inherit pad-optical-2.5 border-b border-base flex min-w-0 items-center gap-[var(--optical-px)]">
        <Popover.Title class="text-cap-box color-base font-medium flex-1 min-w-0">
          <span class="sr-only">Preview of </span>
          <TruncatedText text={props.target.title} />
        </Popover.Title>
        <TruncatedText class="text-cap-box text-xs leading-inherit color-faint max-w-2/5" text={props.target.project} />
        <Show when={props.target.resume}>{(command) => <ResumeCopyButton command={command()} />}</Show>
      </header>
      <div class={`flex flex-1 flex-col min-h-0 ${HIGHLIGHT_MARKS}`}>
        <Suspense fallback={<PreviewLoading />}>
          <Switch>
            <Match when={pages.isError && pages.data === undefined}>
              <div class={FAILED} role="alert">
                <span class="flex-1 text-cap-box">Couldn’t load this session.</span>
                <Button variant="outline-danger" onClick={() => void pages.refetch()}>
                  Retry
                </Button>
              </div>
            </Match>
            <Match when={pages.isLoading}>
              <PreviewLoading />
            </Match>
            <Match when={pages.data}>
              {(data) => (
                <PreviewThread
                  windows={data().pages}
                  matched={props.target.matched}
                  loading={pages.isFetchingNextPage}
                  failed={pages.isFetchNextPageError}
                  load={() => void pages.fetchNextPage()}
                  onNearStart={() => {
                    if (pages.hasNextPage && !pages.isFetchingNextPage && !pages.isFetchNextPageError)
                      void pages.fetchNextPage()
                  }}
                  onViewport={(element) => {
                    viewport = element
                  }}
                />
              )}
            </Match>
          </Switch>
        </Suspense>
      </div>
      <footer class="text-xs leading-inherit color-faint pad-optical-2.25 border-t border-base flex items-center gap-[var(--optical-px)]">
        <span class="flex items-center gap-1">
          <Kbd>{formatHotkey(FOCUS_THREAD)}</Kbd>
          <span class="block text-cap-box">read</span>
        </span>
        <span class="flex items-center gap-1">
          <Kbd>{formatHotkey(BACK_TO_SEARCH)}</Kbd>
          <span class="block text-cap-box">search</span>
        </span>
        <span class="flex items-center gap-1">
          <Kbd>{formatHotkey(CLOSE)}</Kbd>
          <span class="block text-cap-box">close</span>
        </span>
      </footer>
    </div>
  )
}

function ResumeCopyButton(props: {command: string}): JSX.Element {
  const announce = useAnnounce()
  const resume = createResumeCopy(() => props.command, announce)
  return (
    <ClipboardCopyButton
      clipboard={resume}
      tooltips={RESUME_TOOLTIPS}
      size="icon-sm"
      class="shrink-0 relative after:absolute after:-inset-2 after:content-empty"
    />
  )
}

function PreviewThread(props: {
  windows: readonly {messages: ChatMessage[]}[]
  matched: string[]
  loading: boolean
  failed: boolean
  load: () => void
  onNearStart: () => void
  onViewport: (element: HTMLElement) => void
}): JSX.Element {
  const matched = untrack(() => props.matched)
  const messages = createMemo(() => props.windows.toReversed().flatMap((window) => window.messages))
  const readOnly = () => Promise.reject(widgetErrors.PREVIEW_READ_ONLY())
  const chat: Chat = {
    messages,
    error: () => undefined,
    queue: () => [],
    cancelQueued: () => {},
    sendMessage: readOnly,
    stop: () => {},
    reload: readOnly,
    status: () => 'ready',
    sessionGenerating: () => false,
  }
  return (
    <MarkdownHighlightProvider value={matched}>
      <ChatProvider chat={chat}>
        <Thread onNearStart={props.onNearStart}>
          <Thread.Viewport ref={props.onViewport}>
            <EarlierMessages loading={props.loading} failed={props.failed} load={props.load} />
            <Thread.Welcome>
              <Empty.Root>
                <Empty.Header>
                  <Empty.Media variant="icon">
                    <Icon name="message-square" />
                  </Empty.Media>
                  <Empty.Title>No messages yet</Empty.Title>
                </Empty.Header>
              </Empty.Root>
            </Thread.Welcome>
            <Thread.Messages readOnly />
          </Thread.Viewport>
        </Thread>
      </ChatProvider>
    </MarkdownHighlightProvider>
  )
}

function PreviewLoading(): JSX.Element {
  return (
    <div class="px-4 pt-3">
      <ConversationSkeleton label="Loading session preview" />
    </div>
  )
}

function EarlierMessages(props: {loading: boolean; failed: boolean; load: () => void}): JSX.Element {
  return (
    <>
      <Show when={props.loading}>
        <div class={EARLIER}>
          <ConversationSkeleton label="Loading earlier messages" />
        </div>
      </Show>
      <Show when={props.failed}>
        <div class={EARLIER}>
          <div class={FAILED} role="alert">
            <span class="flex-1 text-cap-box">Couldn’t load earlier messages.</span>
            <Button variant="outline-danger" onClick={() => props.load()}>
              Retry
            </Button>
          </div>
        </div>
      </Show>
    </>
  )
}
