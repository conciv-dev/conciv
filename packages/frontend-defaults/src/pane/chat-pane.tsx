import {z} from 'zod'
import {compact, uniq} from 'es-toolkit'
import {PaneAlert} from './pane-alert.js'
import {QueueStrip} from './queue-strip.js'
import {chatKitErrors} from '@conciv/errors'
import {usePlatform} from '../app/platform.js'
import {PaneComposer} from './pane-composer.js'
import {CHAT_INSET_END} from './inset-classes.js'
import {nowTitle} from '@conciv/ui-kit-chat-tools'
import {StandingNotice} from '../shell/notices.js'
import {Button, Empty} from '@conciv/ui-kit-system'
import {PermissionStrip} from './permission-strip.js'
import {ComposerActions} from '../composer/actions.js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {coreToolCards} from '@conciv/ui-kit-chat-tools'
import {usePaneMessaging} from './use-pane-messaging.js'
import {concivToolCards} from '@conciv/ui-kit-chat-tools'
import {builtinToolCards} from '@conciv/ui-kit-chat-tools'
import {ComposerActionsPending} from '../shell/pending.js'
import {createToolRender} from './tool-registry-render.js'
import {usePanelComposerFocus} from '../app/panel-focus.js'
import {promptWithNotes} from '../composer/comment-note.js'
import type {ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import {threadScroll, usePane} from '../app/pane-context.js'
import {useComposerTriggerSources} from './trigger-sources.js'
import {RunErrorRow, sessionDeleted} from './run-error-row.js'
import {DeletedSessionPanel} from './deleted-session-panel.js'
import {ComposerNotes, SentNotes} from '../composer/note-card.js'
import type {ComposerInputHandle} from './composer-input-adapter.js'
import type {DeclaredToolGroup} from '../runtime/plugin/builtins.js'
import {Contribution} from '@internal/frontend-app-api/plugin/render'
import {SessionModelPrompt} from '../composer/session-model-prompt.js'
import {useHarnesses, useSessionHarness} from '../data/harness-meta.js'
import type {DraftItem, PermissionReply} from '@conciv/types/chat-types'
import {useAnnounce, useEngineNotices} from '../shell/notice-context.js'
import {type PaneDraftSinks, useLiveSessions} from '../app/live-sessions.js'
import type {ToolCatalogView, ToolViewCtx} from '@conciv/types/tool-view-types'
import {DraftRowSchema, type MarkerRow, type SessionMeta} from '@conciv/protocol'
import {SENDS_AS_YOU, useAgentSending, useOwnComposer} from '../agent/ui-agent.js'
import {viewTabPanelAttributes} from '@internal/frontend-app-api/lib/view-tab-ids'
import {type AgentActivity, ConnectedAgents} from '../composer/connected-agents.js'
import {CompactSpinner, ConversationSkeleton, Divider, Notice} from './indicators.js'
import {composerDraftSink, paneAttachments, returnQueueToDraft} from './pane-attachments.js'
import {useConnected, useEngine, useEngineReachability, useRpc} from '../app/engine-provider.js'
import {
  type ChatSession,
  type CreateMutationResult,
  useMutation,
  useMutationState,
  useQuery,
} from '@conciv/client/solid'
import {
  type DraftContent,
  makeDraftStorage,
  type PaneDraftStorage,
  sameContent,
  usePaneDrafts,
} from './draft-storage.js'
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
  Suspense,
  untrack,
} from 'solid-js'
import {
  type ChatMessage,
  type SendContent,
  SyntheticMetadataSchema,
  UiAgentOriginMetadataSchema,
} from '@conciv/types/chat-message-types'
import {
  createPaneSession,
  SessionComposerBinding,
  SessionComposerPills,
  SessionHeaderSlot,
  SessionLinks,
  SessionStatusSlot,
} from './plugin-session-parts.js'
import {
  activeToolCall,
  ChatProvider,
  type ComposerDraft,
  ComposerHandlersProvider,
  defaultGrouper,
  type GroupEntry,
  type Grouper,
  type Grouping,
  NowLine,
  readComposerDraft,
  readOutsideRun,
  Thread,
  type ThreadTurnProps,
  ToolProvider,
  type TurnItem,
  type TurnPrefixSource,
  useComposerContext,
  useMessage,
  useModelMenu,
  useThread,
  useThreadViewport,
} from '@conciv/ui-kit-chat'

const CHAT_DENSITY_NARROW =
  '[@container_(max-width:theme(container.narrow))]:[--chat-inset-step:var(--chat-inset-step-narrow)] [@container_(max-width:theme(container.narrow))]:[--chat-trace-gutter:var(--chat-trace-gutter-narrow)]'
const CHAT_DENSITY = `chat-density [--spacing:var(--chat-space,0.25rem)] [--optical-scale:tan(atan2(var(--chat-space,0.25rem),0.25rem))] ${CHAT_DENSITY_NARROW}`

const STARTERS = ['Explain this page', 'Change the primary color', "Why doesn't this layout fit?"]
const CONNECT_HEADLINE = 'Agent connected. It’s driving this page from your machine.'
const DEFAULT_HEADLINE = 'How can I help you today?'
const STARTER = 'rounded-pill anim-rise'

function EmptyState(props: {onStarter: (text: string) => void}): JSX.Element {
  const {servers, engine} = useEngine()
  const ownComposer = useOwnComposer()
  return (
    <Empty.Root>
      <Empty.Header>
        <Empty.Title>{servers && engine() !== undefined ? CONNECT_HEADLINE : DEFAULT_HEADLINE}</Empty.Title>
      </Empty.Header>
      <Empty.Content ref={(element) => ownComposer({element})} data-agent-confirm={SENDS_AS_YOU}>
        <div class="flex flex-col gap-2">
          <For each={STARTERS}>
            {(starter, index) => (
              <Button
                variant="outline"
                class={STARTER}
                style={{'animation-delay': `${100 + index() * 60}ms`}}
                onClick={() => props.onStarter(starter)}
              >
                {starter}
              </Button>
            )}
          </For>
        </div>
      </Empty.Content>
    </Empty.Root>
  )
}

type ToolViewCtxDeps = {
  catalog: ToolCatalogView
  decide: (approvalId: string, reply: PermissionReply) => Promise<void>
  onError: (error: unknown) => void
  addResult: ToolViewCtx['addResult']
  announce: (message: string) => void
}

const DECISION_ANNOUNCEMENT: Record<PermissionReply, string> = {
  once: 'Allowed the request',
  always: 'Allowed the request from now on',
  reject: 'Denied the request',
}

function makeToolViewCtx(deps: ToolViewCtxDeps): ToolViewCtx {
  return {
    catalog: deps.catalog,
    addResult: deps.addResult,
    respondApproval: (approvalId, reply) => {
      void deps.decide(approvalId, reply).then(() => deps.announce(DECISION_ANNOUNCEMENT[reply]), deps.onError)
    },
  }
}

const OVERLAY = 'absolute inset-inline-0 top-0 z-raised flex flex-col gap-2 px-chat-inset py-2.5 bg-secondary'
const DEFERRED = 'anim-msg animate-delay-200 animate-fill-mode-backwards'
const FAILED = 'flex items-center gap-2 color-error text-sm leading-inherit'

function createOlderMessages(sessionId: string, chat: ChatSession) {
  const load = useMutation(() => ({
    scope: {id: `older-messages:${sessionId}`},
    mutationFn: () => chat.loadOlderMessages(),
  }))
  return {
    load,
    reachedStart: () => {
      if (chat.hasOlderMessages() && !load.isPending && !load.isError) load.mutate()
    },
  }
}

function OlderMessages(props: {load: CreateMutationResult<void, Error, void>}): JSX.Element {
  return (
    <>
      <Show when={props.load.isPending}>
        <div class={`${OVERLAY} ${DEFERRED}`}>
          <ConversationSkeleton label="Loading earlier messages" />
        </div>
      </Show>
      <Show when={props.load.isError}>
        <div class={OVERLAY}>
          <div class={FAILED} role="alert">
            <span class="flex-1 text-cap-box">Couldn’t load earlier messages.</span>
            <Button variant="outline-danger" onClick={() => props.load.mutate()}>
              Retry
            </Button>
          </div>
        </div>
      </Show>
    </>
  )
}

const KEPT_HERE_MESSAGE =
  'conciv could not save your draft. It is kept in this browser, but the engine copy failed, so it is not on your other devices or in other browsers.'
const ENGINE_ONLY_MESSAGE = 'conciv could not save your draft. It is still in the composer, but a reload would lose it.'

function DraftUnsavedNotice(props: {
  sessionId: string
  retry: () => void
  keptHere: (draft: DraftContent) => boolean
}): JSX.Element {
  const {utils} = useRpc()
  const reachability = useEngineReachability()
  const saves = useMutationState(() => ({
    filters: {
      mutationKey: utils.drafts.set.mutationKey(),
      predicate: (mutation) => DraftRowSchema.safeParse(mutation.state.variables).data?.sessionId === props.sessionId,
    },
    select: (mutation) => ({
      failed: mutation.state.status === 'error',
      taken: mutation.state.status === 'success' && mutation.state.data !== null,
      draft: DraftRowSchema.parse(mutation.state.variables),
    }),
  }))
  const unsavedDraft = createMemo(() => {
    const failed = saves().findLast((save) => save.failed)
    if (!failed) return null
    const held = saves().findLast((save) => save.taken)
    return !held || !sameContent(failed.draft, held.draft) ? failed.draft : null
  })
  const message = createMemo(() => {
    const draft = unsavedDraft()
    return draft && props.keptHere(draft) ? KEPT_HERE_MESSAGE : ENGINE_ONLY_MESSAGE
  })
  return (
    <Show when={unsavedDraft() !== null && reachability.locked() === null}>
      <StandingNotice tone="warn" message={message()} action={{label: 'Retry', run: () => props.retry()}} />
    </Show>
  )
}

function OutsideTurn(props: Omit<ThreadTurnProps, 'turnKey'> & {callId: string}): JSX.Element {
  const thread = useThread()
  const turnKey = () => thread.turns.find((item) => readOutsideRun(item.turn()) === props.callId)?.key
  return <Show when={turnKey()}>{(key) => <Thread.Turn {...props} turnKey={key()} />}</Show>
}

function createToolGroups(declared: readonly DeclaredToolGroup[]): {grouper: Grouper; entries: GroupEntry[]} {
  const entries = declared.map((group): GroupEntry => ({
    key: group.entry.key,
    render: (props) => (
      <Contribution plugin={group.plugin} fallback={() => props.children}>
        {() => group.entry.render(props)}
      </Contribution>
    ),
  }))
  return {grouper: declared.at(-1)?.createGrouper() ?? defaultGrouper, entries}
}

type SyntheticTag = {description?: string; metadata?: Record<string, unknown>}

function shellResultFailed(metadata: Record<string, unknown>): boolean {
  return metadata.timeout === true || (typeof metadata.exit === 'number' && metadata.exit !== 0)
}

function timelineNoticeRequired(synthetic: SyntheticTag): boolean {
  const metadata = synthetic.metadata
  return (
    metadata?.state === 'error' ||
    (metadata?.source === 'shell' && metadata.state === 'completed' && shellResultFailed(metadata))
  )
}

function isNotice(synthetic: SyntheticTag): boolean {
  return !!synthetic.description?.trim() || timelineNoticeRequired(synthetic)
}

function SyntheticNotice(): JSX.Element {
  const message = useMessage()
  const label = () => {
    const synthetic = SyntheticMetadataSchema.safeParse(message.message().messages[0]?.metadata).data?.conciv.synthetic
    if (synthetic === undefined || !isNotice(synthetic)) return undefined
    return (
      synthetic.description ??
      message
        .message()
        .parts.flatMap((part) => (part.type === 'text' ? [part.content] : []))
        .join('\n\n')
    )
  }
  return <Show when={label()}>{(text) => <Notice label={text()} />}</Show>
}

const UI_AGENT_ORIGIN: z.infer<typeof UiAgentOriginMetadataSchema> = {conciv: {origin: 'ui-agent'}}

function createAgentDrafts() {
  const sending = useAgentSending()
  const drafts = new Set<string>()
  return {
    record: (draft: string) => {
      if (sending()) drafts.add(draft)
    },
    take: (draft: string) => drafts.delete(draft),
    attribute: (text: string) => (sending() ? sentByAgent(text) : text),
  }
}

function createSendOrRunCommand(
  commands: {runTyped: (content: string) => boolean},
  addItem: (item: DraftItem) => void,
  messaging: {onSend: (content: string | SendContent) => Promise<void>},
  agentDrafts: {take: (draft: string) => boolean},
): (content: string | SendContent, draft: ComposerDraft) => Promise<void> {
  return async (content, draft) => {
    const fromAgent = agentDrafts.take(draft.draft)
    if (typeof content === 'string' && commands.runTyped(content)) {
      draft.items.forEach(addItem)
      return
    }
    const prompt = promptWithNotes(content, draft)
    await messaging.onSend(fromAgent ? sentByAgent(prompt) : prompt)
  }
}

function sentByAgent(content: string | SendContent): SendContent {
  const sent = typeof content === 'string' ? {content} : content
  return {...sent, metadata: {...sent.metadata, ...UI_AGENT_ORIGIN}}
}

const THREAD_COMPONENTS = {SystemMessage: SyntheticNotice}

const ABOVE_COMPOSER = `flex flex-row flex-wrap items-center min-h-0 shrink max-h-40 overflow-y-auto ${CHAT_INSET_END} ps-chat-inset gap-x-2 bg-sunken shadow-chat-hairline-top color-faint font-mono text-xs leading-snug`
const STATUS_TEXTS =
  'flex flex-row flex-wrap items-center min-w-0 py-2 empty:hidden *:not-first:before:content-["·"] *:not-first:before:px-1 *:not-first:before:color-faint'
const PILL_GROUP = 'flex flex-row flex-wrap items-center gap-1.5 min-w-0 py-2 empty:hidden'
const NOW_ROW = 'shrink-0 self-stretch min-w-0'
const HEADER_SLOT = `flex flex-row flex-wrap items-center gap-x-2 shrink-0 min-w-0 ps-chat-inset ${CHAT_INSET_END} py-2 empty:hidden`
const THINKING_TITLE = 'Thinking…'
const RESPONDING_TITLE = 'Responding…'
const HARNESS_LABEL = 'self-start ps-chat-gutter text-xs leading-loose font-mono color-faint'
const LOAD_FAILED = 'Couldn’t load this conversation'

type ComposerApi = {
  addFiles: (files: readonly File[]) => Promise<void>
  addItem: (item: DraftItem) => void
}

function ChatThreadInPane(): JSX.Element {
  const pane = usePane()
  const viewport = useThreadViewport()
  onMount(() => pane.showChatScroll(threadScroll(viewport)))
  return <></>
}

function ComposerWiring(props: {onReady: (api: ComposerApi) => void}): JSX.Element {
  const pane = usePane()
  const context = useComposerContext()
  onMount(() => {
    props.onReady({addFiles: context.addFiles, addItem: context.addItem})
    void context.addFiles(pane.attachments.drain())
  })
  return <></>
}

function DraftRestore(props: {
  storage: PaneDraftStorage
  draftKey: string
  input: () => ComposerInputHandle | undefined
  onRestore: (restoring: Promise<void>) => void
}): JSX.Element {
  const log = useLog()
  const context = useComposerContext()
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  onMount(() => {
    const input = props.input
    const draftKey = props.draftKey
    const restoring = props.storage.restore((restored, mode) => {
      const draft = readComposerDraft(restored.snapshot, draftKey)
      if (!draft) return
      if (mode === 'replace') context.clearDraft()
      const untouched = mode !== 'merge' && context.snapshotDraft().draft === ''
      context.restoreDraft({...draft, attachments: [...restored.attachments, ...draft.attachments]})
      if (untouched) input()?.select(restored.selection)
    }, controller.signal)
    props.onRestore(restoring)
    restoring.catch((error: unknown) => {
      log.error({message: 'could not restore the draft', action: 'drafts', error})
    })
  })
  return <></>
}

function compactingIndicator(compacting: boolean): JSX.Element | undefined {
  return compacting ? <CompactSpinner /> : undefined
}

const StoppedMetadataSchema = z.object({tanstack: z.object({stopReason: z.literal('aborted')})})

function isStoppedTurn(message: ChatMessage | undefined): boolean {
  return message?.role === 'assistant' && StoppedMetadataSchema.safeParse(message.metadata).success
}

function sameEntries<T>(previous: readonly T[], next: readonly T[]): boolean {
  return previous.length === next.length && next.every((entry, index) => entry === previous[index])
}

function turnHarnessNames(
  chat: ChatSession,
  current: () => string | undefined,
  turns: () => readonly TurnItem[],
): (turn: TurnPrefixSource) => string | undefined {
  const harnesses = useHarnesses()
  const mixed = createMemo(() => {
    const harnessId = current()
    const replies = turns().filter((turn) => turn.role === 'assistant')
    return uniq(compact([harnessId, ...replies.map((turn) => chat.readHarness(turn.key) ?? harnessId)])).length > 1
  })
  return (turn) => {
    if (!mixed() || turn.role !== 'assistant') return undefined
    const harnessId = chat.readHarness(turn.key) ?? current()
    return harnessId === undefined ? undefined : harnesses.resolveName(harnessId)
  }
}

function markersAfter(chat: ChatSession, rows: () => MarkerRow[]): (messageId: string | undefined) => MarkerRow[] {
  return (messageId) => {
    if (messageId === undefined && chat.hasOlderMessages()) return []
    const anchor = messageId ?? null
    return rows().filter((row) => row.afterMessageId === anchor)
  }
}

type OpenedChat = {chat: ChatSession; reopened: boolean}

export function ChatPane(props: {sessionId: string; session: SessionMeta | undefined; viewTab?: string}): JSX.Element {
  const pane = usePane()
  const deleted = () => props.session?.hidden === true
  const opened = createMemo<OpenedChat | undefined>(
    (previous) => ({chat: pane.chat(), reopened: previous !== undefined}),
    undefined,
    {equals: (previous, next) => previous?.chat === next?.chat},
  )
  return (
    <Show when={!deleted()} fallback={<DeletedSessionPanel sessionId={props.sessionId} />}>
      <Show when={opened()} keyed>
        {(current) => (
          <OpenedChatPane
            opened={current}
            sessionId={props.sessionId}
            session={props.session}
            viewTab={props.viewTab}
          />
        )}
      </Show>
    </Show>
  )
}

function OpenedChatPane(props: {
  opened: OpenedChat
  sessionId: string
  session: SessionMeta | undefined
  viewTab?: string
}): JSX.Element {
  const {utils} = useRpc()
  const paneDrafts = usePaneDrafts()
  const announce = useAnnounce()
  const {reachability, notices} = useEngineNotices()
  const pane = usePane()
  const liveSessions = useLiveSessions()
  const sessionId = untrack(() => props.sessionId)
  const harness = useSessionHarness(() => sessionId)
  const chat = pane.chat()
  const older = createOlderMessages(sessionId, chat)
  let paneBody: HTMLDivElement | undefined

  const isThinking = () => chat.status() === 'submitted'
  const isStreaming = () => chat.status() === 'streaming'
  const working = () => isThinking() || isStreaming()
  const narrating = () => working() || chat.sessionRunning()

  const panelFocus = usePanelComposerFocus()
  const [inputHandle, setInputHandle] = createSignal<ComposerInputHandle>()
  createEffect(() => {
    const handle = inputHandle()
    if (!handle) return
    panelFocus?.register(handle)
    onCleanup(() => panelFocus?.release(handle))
  })
  const composerApi = {current: null as ComposerApi | null}
  const pluginSession = createPaneSession(sessionId)
  const restored = Promise.withResolvers<unknown>()
  restored.promise.catch(() => undefined)

  const markers = useQuery(() => utils.markers.list.queryOptions({input: {sessionId}}))
  const catalog = useToolCatalog()
  const draftStorage = makeDraftStorage(paneDrafts, liveSessions.keepDraft, sessionId, (names) =>
    messaging.onAttachmentError(chatKitErrors.DRAFT_ATTACHMENT_NOT_KEPT({names: names.join(', ')})),
  )
  const messaging = usePaneMessaging({
    sessionId,
    draft: draftStorage,
    chat,
    reachability,
    notices,
    refetchMarkers: () => markers.refetch(),
  })
  const agentDrafts = createAgentDrafts()
  const sendFromButton = (text: string): void => {
    void messaging.onSend(agentDrafts.attribute(text)).catch(messaging.onSendError)
  }

  const toolCtx = makeToolViewCtx({
    catalog,
    decide: chat.decide,
    onError: () => notices.notify('That permission request is no longer waiting for an answer.', {tone: 'warn'}),
    addResult: messaging.onAnswer,
    announce,
  })

  const toolRender = createToolRender()
  const tools = (): ToolCardEntry[] => [...concivToolCards, ...coreToolCards, ...builtinToolCards]
  const toolGroups = createToolGroups(usePlatform().builtins?.toolGroups ?? [])
  const grouping = (): Grouping => ({grouper: toolGroups.grouper, context: {toolEntries: tools()}})

  const compacting = messaging.compacting

  const modelMenu = useModelMenu(() => inputHandle()?.focus())
  const commandSources = useComposerTriggerSources({
    sessionId,
    openModelMenu: () => modelMenu.popover().setOpen(true),
  })
  const addItem = (item: DraftItem) => composerApi.current?.addItem(item)
  const sendOrRunCommand = createSendOrRunCommand(commandSources, addItem, messaging, agentDrafts)
  const insert = (text: string) => {
    inputHandle()?.append(text)
    inputHandle()?.focus()
  }
  const insertFirst = (text: string) => {
    inputHandle()?.select({start: 0, end: 0})
    inputHandle()?.insert(`${text}\n`)
    inputHandle()?.focus()
  }
  const attach = (file: File) => {
    const api = composerApi.current
    if (!api) {
      pane.attachments.enqueue(file)
      return
    }
    void api.addFiles([file])
    inputHandle()?.focus()
  }
  const imageInput = () => harness()?.imageInput
  const attachmentAdapter = createMemo(() => paneAttachments(imageInput(), paneDrafts.store))

  const renderDivider = (row: MarkerRow): JSX.Element => <Divider kind={row.kind} />
  const markerRowsAfter = markersAfter(chat, () => (markers.isPending ? [] : (markers.data ?? [])))

  const PaneBody = (): JSX.Element => {
    const thread = useThread()
    const lastTurn = () => thread.turns.at(-1)?.turn()
    const asks = createMemo(() => chat.pendingApprovals(), [], {equals: sameEntries})
    createEffect<number>((previous) => {
      const waiting = asks().length
      if (waiting > previous) announce('conciv is asking for permission.')
      return waiting
    }, 0)
    const NarrationRow = (): JSX.Element => {
      const title = createMemo(() => {
        const call = activeToolCall(lastTurn())
        if (call) return nowTitle(call)
        return isThinking() ? THINKING_TITLE : RESPONDING_TITLE
      })
      return (
        <div class={NOW_ROW}>
          <NowLine title={title()} />
        </div>
      )
    }
    const outsideCall = createMemo(() => chat.outsideCalls().findLast((call) => call.phase === 'running'))
    const actingAgent = createMemo((): AgentActivity | undefined => {
      const client = outsideCall()?.client
      if (client === null || client === undefined) return undefined
      return {
        harnessId: client,
        stop: () => {
          const call = outsideCall()
          if (call !== undefined) void chat.stopOutsideCall(call.runId)
        },
        card: () => (
          <Show when={outsideCall()}>
            {(call) => (
              <OutsideTurn
                callId={call().callId}
                sessionID={sessionId}
                tools={tools()}
                render={toolRender.render}
                renderPending={toolRender.pending()}
                grouping={grouping()}
                groupEntries={toolGroups.entries}
              />
            )}
          </Show>
        ),
      }
    })
    const composerPlaceholder = () => (thread.isEmpty ? 'Ask a question…' : 'Add an instruction…')
    const lastMessage = () => lastTurn()?.messages.at(-1)
    const lastMessageId = createMemo(() => lastMessage()?.id)
    const lastTurnStopped = () => !narrating() && (chat.stopped() || isStoppedTurn(lastMessage()))
    const turnHarnessName = turnHarnessNames(
      chat,
      () => harness()?.id,
      () => thread.turns,
    )
    const renderTurnPrefix = (source: TurnPrefixSource): JSX.Element => {
      const anchors = createMemo(
        () => {
          const turn = source.turn()
          return [turn.before, ...turn.messages.slice(0, -1)]
        },
        [],
        {equals: sameEntries},
      )
      return (
        <>
          <Show when={isStoppedTurn(anchors()[0])}>
            <Divider kind="stopped" />
          </Show>
          <For each={anchors().flatMap((message) => markerRowsAfter(message?.id))}>{renderDivider}</For>
          <Show when={turnHarnessName(source)}>{(name) => <span class={HARNESS_LABEL}>{name()}</span>}</Show>
        </>
      )
    }
    const renderPromptSuffix = (source: TurnPrefixSource): JSX.Element => (
      <SentNotes messages={() => source.turn().messages} session={pluginSession.view} />
    )
    return (
      <div class="contents">
        <div class={HEADER_SLOT}>
          <SessionHeaderSlot pane={pluginSession} />
        </div>
        <div
          ref={(element) => (paneBody = element)}
          {...viewTabPanelAttributes(props.viewTab)}
          class={`${CHAT_DENSITY} flex flex-1 flex-col min-h-0 ${pane.chatEntrance()}`}
        >
          <SessionLinks pane={pluginSession}>
            <Thread onNearStart={older.reachedStart}>
              <ChatThreadInPane />
              <Thread.Viewport>
                <Suspense fallback={<ConversationSkeleton />}>
                  <Show
                    when={!chat.isHydrating()}
                    fallback={<ConversationLoading reopened={props.opened.reopened} sessionId={sessionId} />}
                  >
                    <OlderMessages load={older.load} />
                    <Show when={!chat.loadFailed()}>
                      <Thread.Welcome>
                        <EmptyState onStarter={sendFromButton} />
                      </Thread.Welcome>
                    </Show>
                    <Thread.Messages
                      sessionID={sessionId}
                      components={THREAD_COMPONENTS}
                      tools={tools()}
                      render={toolRender.render}
                      renderPending={toolRender.pending()}
                      turnPrefix={renderTurnPrefix}
                      promptSuffix={renderPromptSuffix}
                      grouping={grouping()}
                      groupEntries={toolGroups.entries}
                      refreshDisabled={!messaging.resendAllowed()}
                    />
                    <Show when={lastTurnStopped()}>
                      <Divider kind="stopped" />
                    </Show>
                    <Show when={!chat.loadFailed()}>
                      <For each={markerRowsAfter(lastMessageId())}>{renderDivider}</For>
                    </Show>
                    <Show when={compacting()}>
                      <Divider kind="compact" pending />
                    </Show>
                    <Show when={narrating() && asks().length === 0}>
                      <NarrationRow />
                    </Show>
                    <Show when={messaging.visibleError()}>
                      {(error) => (
                        <Show
                          when={!chat.loadFailed() || sessionDeleted(error())}
                          fallback={<LoadFailedAlert busy={false} sessionId={sessionId} />}
                        >
                          <RunErrorRow
                            error={error()}
                            compacting={compacting()}
                            onRetry={
                              messaging.retryable() && messaging.resendAllowed() ? () => void chat.reload() : undefined
                            }
                            onCompact={() => messaging.compact.mutate({sessionId})}
                          />
                        </Show>
                      )}
                    </Show>
                  </Show>
                </Suspense>
              </Thread.Viewport>
              <Thread.Composer>
                <div class={ABOVE_COMPOSER}>
                  <div class={STATUS_TEXTS}>
                    <SessionStatusSlot pane={pluginSession} />
                  </div>
                  <div class={PILL_GROUP}>
                    <Suspense>
                      <ConnectedAgents acting={actingAgent()} onDisconnected={() => inputHandle()?.focus()} />
                    </Suspense>
                    <SessionComposerPills pane={pluginSession} />
                  </div>
                </div>
                <PermissionStrip asks={asks()} ctx={toolCtx} />
                <QueueStrip queue={chat.queue()} />
                <DraftUnsavedNotice sessionId={sessionId} retry={draftStorage.retry} keptHere={draftStorage.keptHere} />
                <Suspense>
                  <PaneComposer
                    draftStorage={draftStorage.storage}
                    draftWriter={draftStorage.writer}
                    draftKey={sessionId}
                    placeholder={composerPlaceholder()}
                    inputLabel="Message the conciv agent"
                    onSubmitted={agentDrafts.record}
                    attachmentAdapter={attachmentAdapter()}
                    notes={<ComposerNotes session={pluginSession.view} onRemoved={() => inputHandle()?.focus()} />}
                    onInputReady={setInputHandle}
                    onSelectionChange={draftStorage.noteSelection}
                    busy={compactingIndicator(compacting())}
                    triggers={commandSources.triggers}
                    menuBoundary={() => paneBody}
                    prompt={
                      <SessionModelPrompt
                        sessionId={sessionId}
                        session={props.session}
                        draft={draftStorage}
                        menu={modelMenu}
                        running={narrating()}
                      />
                    }
                  >
                    <SessionComposerBinding
                      pane={pluginSession}
                      input={inputHandle}
                      focus={() => inputHandle()?.focus()}
                      restored={restored.promise}
                    />
                    <DraftRestore
                      storage={draftStorage}
                      draftKey={sessionId}
                      input={inputHandle}
                      onRestore={restored.resolve}
                    />
                    <DraftReturnReceiver
                      sessionId={sessionId}
                      sinks={{
                        queue: composerDraftSink({insert, addFile: attach, addItem}),
                        steered: composerDraftSink({insert: insertFirst, addFile: attach, addItem}),
                      }}
                    />
                    <Suspense fallback={<ComposerActionsPending />}>
                      <ComposerActions
                        compacting={compacting()}
                        onCompact={() => messaging.compact.mutate({sessionId})}
                        onNewSession={() => pane.newSession()}
                        onGrabbed={() => inputHandle()?.focus()}
                      />
                      <ComposerWiring
                        onReady={(api) => {
                          composerApi.current = api
                        }}
                      />
                    </Suspense>
                  </PaneComposer>
                </Suspense>
              </Thread.Composer>
            </Thread>
          </SessionLinks>
        </div>
      </div>
    )
  }

  return (
    <ChatProvider chat={chat}>
      <ToolProvider value={toolCtx}>
        <ComposerHandlersProvider
          value={{
            draftReady: restored.promise,
            onSend: sendOrRunCommand,
            onSendError: messaging.onSendError,
            onAttachmentError: messaging.onAttachmentError,
            onSteer: messaging.onSteer,
            onSteerError: messaging.onSteerError,
            onCancel: () => {
              returnQueueToDraft(chat, composerDraftSink({insert, addFile: attach, addItem}))
              void chat.stop()
            },
          }}
        >
          <PaneBody />
        </ComposerHandlersProvider>
      </ToolProvider>
    </ChatProvider>
  )
}

function ConversationLoading(props: {reopened: boolean; sessionId: string}): JSX.Element {
  return (
    <Show when={props.reopened} fallback={<ConversationSkeleton />}>
      <LoadFailedAlert busy sessionId={props.sessionId} />
    </Show>
  )
}

function useToolCatalog(): ToolCatalogView {
  const {utils} = useRpc()
  const connected = useConnected()
  const registryCatalog = useQuery(() => ({...utils.registry.catalog.queryOptions(), enabled: connected()}))
  return {
    loaded: () => registryCatalog.data !== undefined,
    meta: (name) => registryCatalog.data?.find((signature) => signature.name === name),
  }
}

function DraftReturnReceiver(props: {sessionId: string; sinks: PaneDraftSinks}): JSX.Element {
  const liveSessions = useLiveSessions()
  onMount(() => liveSessions.receiveDraftReturns(props.sessionId, props.sinks))
  return <></>
}

function LoadFailedAlert(props: {busy: boolean; sessionId: string}): JSX.Element {
  const liveSessions = useLiveSessions()
  return <PaneAlert message={LOAD_FAILED} busy={props.busy} onRetry={() => liveSessions.reopen(props.sessionId)} />
}
