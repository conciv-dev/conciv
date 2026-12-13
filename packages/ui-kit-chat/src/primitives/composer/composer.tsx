import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  splitProps,
  type JSX,
  type ParentProps,
  type ValidComponent,
} from 'solid-js'
import {createStore} from 'solid-js/store'
import {differenceWith, isEqual, uniqBy} from 'es-toolkit'
import {Dynamic} from 'solid-js/web'
import type {SendContent} from '@conciv/types/chat-message-types'
import {TextArea, type TextAreaProps} from '@conciv/ui-kit-system'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {runClick} from '../util/run-click.js'
import {useChatContext, useComposer} from '../../store/chat-context.js'
import {readComposerDraft, type DraftStorage} from '../../behaviors/composer-draft-storage.js'
import {useComposerDraftPersistence, type ComposerDraftWriter} from '../../behaviors/use-composer-draft.js'
import {Primitive} from '../util/primitive.js'
import type {DraftItem} from '@conciv/types/chat-types'
import {ComposerProvider, useComposerContext, type ComposerDraft} from './composer-context.js'
import {AttachmentProvider} from '../attachment/attachment.js'
import {
  fileMatchesAccept,
  isCompleteAttachment,
  type Attachment,
  type AttachmentAdapter,
  type CompleteAttachment,
  type PendingAttachment,
} from '../attachment/attachment-adapter.js'
import {QueueItemProvider, type QueuedMessage} from '../queue-item/queue-item.js'
import {createActionButton, type ActionButtonState} from '../util/create-action-button.js'
import {useComposerHandlers} from './composer-handlers.js'
import {useSendFromUser} from '../thread/viewport-context.js'
import {causeFrom, chatKitErrors} from '@conciv/errors'

type FormProps = JSX.HTMLAttributes<HTMLFormElement> & {
  attachmentAdapter?: AttachmentAdapter
  draftStorage?: DraftStorage
  draftWriter?: ComposerDraftWriter
  draftKey?: string
  draft?: ComposerDraft
  onDraftChange?: (draft: ComposerDraft) => void
}

type ComposerState = {
  attachments: Attachment[]
  quote: string | null
  items: DraftItem[]
  editing: boolean
  dictating: boolean
  sendingAttachments: boolean
}

const DEFAULT_DRAFT_KEY = 'conciv-composer-draft'

type SubmitEvent = globalThis.SubmitEvent & {currentTarget: HTMLFormElement; target: Element}

function buildContent(text: string, attachments: Attachment[]): string | SendContent {
  if (attachments.length === 0) return text
  const parts = [
    ...(text ? [{type: 'text', content: text} as const] : []),
    ...attachments.flatMap((attachment) => (isCompleteAttachment(attachment) ? attachment.content : [])),
  ]
  const firstText = parts.findIndex((part) => part.type === 'text')
  return {
    content: parts.map((part, index) =>
      part.type === 'text' && index > firstText ? {...part, content: `\n\n${part.content}`} : part,
    ),
  }
}

function invokeSubmit(handler: FormProps['onSubmit'], event: SubmitEvent): void {
  if (typeof handler === 'function') handler(event)
}

function canSubmit(canSend: boolean, stagedCount: number, unavailable: boolean): boolean {
  return !unavailable && (canSend || stagedCount > 0)
}

async function sendContent(
  handler: ((content: string | SendContent, draft: ComposerDraft) => void | Promise<unknown>) | undefined,
  fallback: (content: string | SendContent) => Promise<unknown>,
  content: string | SendContent,
  draft: ComposerDraft,
): Promise<void> {
  if (handler) await handler(content, draft)
  else await fallback(content)
}

function sendFailure(error: unknown): unknown {
  return error ?? chatKitErrors.SEND_FAILED()
}

type SendOutcome = {failure: unknown; left: boolean}

function isAsyncGenerator(
  value: Promise<PendingAttachment> | AsyncGenerator<PendingAttachment, void>,
): value is AsyncGenerator<PendingAttachment, void> {
  return Symbol.asyncIterator in value
}

function requireAttachmentAdapter(adapter: AttachmentAdapter | undefined): AttachmentAdapter {
  if (!adapter) throw chatKitErrors.ATTACHMENTS_UNSUPPORTED()
  return adapter
}

function assertAcceptedFile(file: File, adapter: AttachmentAdapter): void {
  if (fileMatchesAccept(file, adapter.accept)) return
  throw chatKitErrors.FILE_TYPE_NOT_ACCEPTED({type: file.type || 'unknown', accept: adapter.accept})
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function failedAttachment(attachment: PendingAttachment, error: unknown): PendingAttachment {
  return {...attachment, status: {type: 'incomplete', reason: 'error', message: errorMessage(error)}}
}

async function consumeAddedAttachments(
  pending: Promise<PendingAttachment> | AsyncGenerator<PendingAttachment, void>,
  update: (attachment: PendingAttachment) => void,
): Promise<void> {
  if (!isAsyncGenerator(pending)) {
    update(await pending)
    return
  }
  for await (const attachment of pending) update(attachment)
}

async function addAdapterAttachment(
  adapter: AttachmentAdapter,
  file: File,
  upsert: (attachment: PendingAttachment) => void,
): Promise<string | undefined> {
  let latest: PendingAttachment | undefined
  const update = (attachment: PendingAttachment) => {
    latest = attachment
    upsert(attachment)
  }
  try {
    await consumeAddedAttachments(adapter.add({file}), update)
  } catch (error) {
    if (latest) upsert(failedAttachment(latest, error))
    throw error
  }
  return latest?.id
}

function requireAttachment(attachments: Attachment[], id: string): Attachment {
  const attachment = attachments.find((value) => value.id === id)
  if (!attachment) throw chatKitErrors.ATTACHMENT_NOT_FOUND()
  return attachment
}

async function removeAdapterAttachment(adapter: AttachmentAdapter | undefined, attachment: Attachment): Promise<void> {
  if (!adapter && isCompleteAttachment(attachment)) return
  await requireAttachmentAdapter(adapter).remove(attachment)
}

function restoredAttachments(attachments: Attachment[], error: unknown): Attachment[] {
  return attachments.map((attachment) =>
    isCompleteAttachment(attachment) ? attachment : failedAttachment(attachment, error),
  )
}

async function completeAll(
  adapter: AttachmentAdapter | undefined,
  attachments: Attachment[],
): Promise<CompleteAttachment[]> {
  return Promise.all(
    attachments.map(async (attachment) => {
      if (isCompleteAttachment(attachment)) return attachment
      return requireAttachmentAdapter(adapter).send(attachment)
    }),
  )
}

function pastedFiles(event: ClipboardEvent): File[] {
  const files = Array.from(event.clipboardData?.files ?? [])
  if (files.length > 0) event.preventDefault()
  return files
}

async function addPastedFiles(
  event: ClipboardEvent,
  enabled: boolean | undefined,
  add: (file: File) => Promise<unknown>,
): Promise<void> {
  if (!enabled) return
  await Promise.allSettled(pastedFiles(event).map((file) => add(file)))
}

function Root(props: FormProps): JSX.Element {
  const chat = useChatContext()
  const composer = useComposer()
  const handlers = useComposerHandlers()
  const [state, setState] = createStore<ComposerState>({
    attachments: [],
    quote: null,
    items: [],
    editing: false,
    dictating: false,
    sendingAttachments: false,
  })
  const [local, rest] = splitProps(props, [
    'onSubmit',
    'attachmentAdapter',
    'draftStorage',
    'draftWriter',
    'draftKey',
    'draft',
    'onDraftChange',
  ])
  const sendFromUser = useSendFromUser()
  const removedIds = new Set<string>()
  const attachmentAdapter = () => local.attachmentAdapter
  const text = () => local.draft?.draft ?? chat.view.draft
  const attachments = () => local.draft?.attachments ?? state.attachments
  const quote = () => (local.draft ? local.draft.quote : state.quote)
  const items = () => local.draft?.items ?? state.items
  const deliversItems = () => handlers.onSend !== undefined
  const staged = createMemo(() => attachments().length + (deliversItems() ? items().length : 0))
  const draftKey = () => local.draftKey ?? DEFAULT_DRAFT_KEY
  const snapshotDraft = (): ComposerDraft => ({
    draft: text(),
    attachments: [...attachments()],
    quote: quote(),
    items: [...items()],
  })
  const writeOwnDraft = (current: ComposerDraft, next: ComposerDraft) => {
    batch(() => {
      if (next.draft !== current.draft) chat.setView('draft', next.draft)
      if (next.attachments !== current.attachments) setState('attachments', next.attachments)
      if (next.quote !== current.quote) setState('quote', next.quote)
      if (next.items !== current.items) setState('items', next.items)
    })
  }
  const updateDraft = (change: (current: ComposerDraft) => ComposerDraft) => {
    const current = snapshotDraft()
    const next = change(current)
    if (next === current) return
    if (local.draft) local.onDraftChange?.(next)
    else writeOwnDraft(current, next)
  }
  const setText = (value: string) => {
    if (value !== text()) updateDraft((current) => ({...current, draft: value}))
  }
  onCleanup(chat.registerComposer({text, setText}))
  const upsertAttachment = (attachment: PendingAttachment) => {
    if (removedIds.has(attachment.id)) return
    updateDraft((current) => {
      const index = current.attachments.findIndex((value) => value.id === attachment.id)
      if (index < 0) return {...current, attachments: [...current.attachments, attachment]}
      return {...current, attachments: current.attachments.toSpliced(index, 1, attachment)}
    })
  }
  const addAttachment = async (file: File): Promise<string | null> => {
    const adapter = requireAttachmentAdapter(attachmentAdapter())
    assertAcceptedFile(file, adapter)
    const id = await addAdapterAttachment(adapter, file, upsertAttachment)
    if (id) removedIds.delete(id)
    return id ?? null
  }
  const hasAttachment = (id: string): boolean => attachments().some((entry) => entry.id === id)
  const replaceAttachment = async (id: string, file: File): Promise<string | null> => {
    if (!hasAttachment(id)) return null
    const adapter = requireAttachmentAdapter(attachmentAdapter())
    assertAcceptedFile(file, adapter)
    const staged: PendingAttachment[] = []
    const collect = (attachment: PendingAttachment): void => {
      const index = staged.findIndex((entry) => entry.id === attachment.id)
      if (index < 0) staged.push(attachment)
      if (index >= 0) staged.splice(index, 1, attachment)
    }
    const added = await addAdapterAttachment(adapter, file, collect).catch(async (error: unknown) => {
      const orphan = staged.at(-1)
      if (orphan) await removeAdapterAttachment(adapter, orphan).catch(() => {})
      throw error
    })
    const replacement = staged.find((entry) => entry.id === added)
    if (!added || !replacement) return null
    const displaced = attachments().find((entry) => entry.id === id)
    if (!displaced) {
      await removeAdapterAttachment(adapter, replacement).catch(() => {})
      return null
    }
    updateDraft((current) => {
      const position = current.attachments.findIndex((entry) => entry.id === id)
      if (position < 0) return current
      return {...current, attachments: current.attachments.toSpliced(position, 1, replacement)}
    })
    removedIds.add(id)
    await removeAdapterAttachment(adapter, displaced).catch(() => {})
    return added
  }
  const removeAttachment = async (id: string) => {
    const attachment = requireAttachment(attachments(), id)
    removedIds.add(id)
    try {
      await removeAdapterAttachment(attachmentAdapter(), attachment)
    } catch (error) {
      removedIds.delete(id)
      throw error
    }
    updateDraft((current) => ({...current, attachments: current.attachments.filter((value) => value.id !== id)}))
  }
  const mergeStaged = (current: ComposerDraft, original: ComposerDraft): ComposerDraft => {
    const currentIds = new Set(current.attachments.map((value) => value.id))
    return {
      ...current,
      attachments: [...current.attachments, ...original.attachments.filter((value) => !currentIds.has(value.id))],
      items: uniqBy([...current.items, ...original.items], (item) => item.key),
    }
  }
  const restoreDraft = (original: ComposerDraft) => {
    updateDraft((current) => {
      const merged = mergeStaged(current, original)
      if (current.draft !== '' || current.quote !== null) return merged
      return {...merged, draft: original.draft, quote: original.quote}
    })
  }
  const putBackUnsentMessage = (original: ComposerDraft) => {
    updateDraft((current) => ({
      ...mergeStaged(current, original),
      draft: [original.draft, current.draft].filter((value) => value !== '').join('\n'),
      quote: current.quote ?? original.quote,
    }))
  }
  const clearSent = (sent: ComposerDraft) => {
    updateDraft((current) => ({
      draft: '',
      attachments: [],
      quote: null,
      items: differenceWith(current.items, sent.items, isEqual),
    }))
  }
  const clearDraft = () => clearSent(snapshotDraft())
  const addItem = (item: DraftItem) => {
    updateDraft((current) =>
      current.items.some((value) => value.key === item.key) ? current : {...current, items: [...current.items, item]},
    )
  }
  const removeItem = (key: string) => {
    updateDraft((current) => ({...current, items: current.items.filter((value) => value.key !== key)}))
  }
  const updateItem = (key: string, value: DraftItem['value']) => {
    updateDraft((current) => ({
      ...current,
      items: current.items.map((item) => (item.key === key ? {key, value} : item)),
    }))
  }
  onMount(() => {
    const storage = local.draftStorage
    const restored = storage ? readComposerDraft(storage, draftKey()) : null
    if (restored) updateDraft(() => restored)
  })
  const flushDraft = useComposerDraftPersistence({
    storage: () => local.draftStorage,
    writer: () => local.draftWriter,
    key: draftKey,
    draft: snapshotDraft,
  })
  const markSendFailed = (error: unknown) => {
    updateDraft((current) => ({...current, attachments: restoredAttachments(current.attachments, error)}))
  }
  const completedContent = async (
    original: ComposerDraft,
  ): Promise<{content: string | SendContent} | {failure: unknown}> => {
    try {
      const complete = await completeAll(attachmentAdapter(), original.attachments)
      return {content: buildContent(original.draft.trim(), complete)}
    } catch (error) {
      markSendFailed(error)
      return {failure: error}
    } finally {
      setState('sendingAttachments', false)
    }
  }
  const runSend = async (content: string | SendContent, original: ComposerDraft): Promise<SendOutcome> => {
    const before = chat.error()
    try {
      await sendContent(handlers.onSend, (value) => chat.sendMessage(value), content, original)
    } catch (error) {
      return {failure: sendFailure(error), left: false}
    }
    const after = chat.error()
    return {failure: after === before ? undefined : after, left: true}
  }
  const deliverDraft = async (): Promise<unknown> => {
    const original = snapshotDraft()
    setState('sendingAttachments', true)
    const prepared = await completedContent(original)
    if ('failure' in prepared) return prepared.failure
    clearSent(deliversItems() ? original : {...original, items: []})
    const outcome = await runSend(prepared.content, original)
    if (!outcome.failure) return undefined
    if (!outcome.left) putBackUnsentMessage(original)
    handlers.onSendError?.(outcome.failure)
    return outcome.failure
  }
  const send = async (): Promise<void> => {
    if (!canSubmit(composer.canSend(), staged(), state.sendingAttachments || composer.isStopping())) return
    const failure = await sendFromUser(deliverDraft)
    if (failure !== undefined) throw chatKitErrors.SEND_FAILED(causeFrom(failure))
  }
  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    invokeSubmit(local.onSubmit, event)
    await send().catch(() => undefined)
  }
  return (
    <ComposerProvider
      value={{
        attachments,
        attachmentAdapter,
        addAttachment,
        hasAttachment,
        replaceAttachment,
        removeAttachment,
        sendingAttachments: () => state.sendingAttachments,
        snapshotDraft,
        restoreDraft,
        clearDraft,
        quote,
        setQuote: (value) => updateDraft((current) => ({...current, quote: value})),
        items,
        staged,
        addItem,
        removeItem,
        updateItem,
        editing: () => state.editing,
        setEditing: (value) => setState('editing', value),
        dictating: () => state.dictating,
        setDictating: (value) => setState('dictating', value),
        submit: send,
      }}
    >
      <Primitive.form onSubmit={(event) => void submit(event)} {...rest} on:focusout={flushDraft} />
    </ComposerProvider>
  )
}

type InputProps = TextAreaProps & {
  submitMode?: 'enter' | 'ctrlEnter' | 'none'
  cancelOnEscape?: boolean
  focusOnRunStart?: boolean
  focusOnThreadSwitched?: boolean
  addAttachmentOnPaste?: boolean
}

type ComposerKeyboardEvent = KeyboardEvent & {currentTarget: HTMLTextAreaElement; target: Element}

function forwardKeyDown(event: ComposerKeyboardEvent, handler: InputProps['onKeyDown']): void {
  if (typeof handler === 'function') handler(event)
}

function shouldCancelOnEscape(event: ComposerKeyboardEvent, cancelOnEscape: boolean, canCancel: boolean): boolean {
  return cancelOnEscape && event.key === 'Escape' && canCancel
}

function wantsEnterSubmit(event: ComposerKeyboardEvent, mode: 'enter' | 'ctrlEnter' | 'none'): boolean {
  if (mode === 'enter') return !event.shiftKey
  if (mode === 'ctrlEnter') return event.ctrlKey || event.metaKey
  return false
}

function Input(props: InputProps): JSX.Element {
  const chat = useChatContext()
  const composer = useComposer()
  const handlers = useComposerHandlers()
  const context = useComposerContext()
  const [local, rest] = splitProps(props, [
    'submitMode',
    'cancelOnEscape',
    'focusOnRunStart',
    'focusOnThreadSwitched',
    'addAttachmentOnPaste',
    'onKeyDown',
    'onPaste',
    'ref',
  ])
  let element: HTMLTextAreaElement | undefined
  const isRunning = () => chat.status() === 'streaming' || chat.status() === 'submitted'

  createEffect<boolean>((wasRunning) => {
    const running = isRunning()
    if (local.focusOnRunStart && running && !wasRunning) element?.focus()
    return running
  }, false)

  onMount(() => {
    if (local.focusOnThreadSwitched) element?.focus()
  })
  const cancelViaHandlers = () => (handlers.onCancel ? handlers.onCancel() : composer.cancel())
  const onKeyDown = (event: ComposerKeyboardEvent) => {
    forwardKeyDown(event, local.onKeyDown)
    if (event.isComposing) return
    if (shouldCancelOnEscape(event, local.cancelOnEscape ?? true, composer.canCancel())) {
      event.preventDefault()
      cancelViaHandlers()
      return
    }
    if (event.key !== 'Enter') return
    if (!wantsEnterSubmit(event, local.submitMode ?? 'enter')) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }
  const onPaste = (event: ClipboardEvent & {currentTarget: HTMLTextAreaElement; target: Element}) => {
    if (typeof local.onPaste === 'function') local.onPaste(event)
    void addPastedFiles(event, local.addAttachmentOnPaste, context.addAttachment)
  }
  return (
    <TextArea
      ref={(node) => {
        element = node
        const forwardRef = local.ref
        if (typeof forwardRef === 'function') forwardRef(node)
      }}
      value={composer.text()}
      onInput={(event) => composer.setText(event.currentTarget.value)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      {...rest}
    />
  )
}

function Send(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const composer = useComposer()
  const context = useComposerContext()
  const [local, rest] = splitProps(props, ['disabled', 'id', 'type', 'onClick'])
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return local.id
      },
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
      type: 'submit',
      get disabled() {
        return (
          local.disabled ||
          context.sendingAttachments() ||
          composer.isStopping() ||
          (!composer.canSend() && context.staged() === 0)
        )
      },
      action: (event) => runClick({handler: local.onClick, event}),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return <button {...api().getRootProps()} {...rest} />
}

function Cancel(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const composer = useComposer()
  return (
    <Show when={composer.isRunning()}>
      <CancelButton {...props} />
    </Show>
  )
}

function CancelButton(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const composer = useComposer()
  const handlers = useComposerHandlers()
  const cancel = () => (handlers.onCancel ? handlers.onCancel() : composer.cancel())
  const [machine, rest] = splitProps(props, ['id', 'type', 'disabled', 'onClick'])
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return machine.id
      },
      get ids() {
        return machine.id === undefined ? undefined : {root: machine.id}
      },
      get type() {
        return machine.type ?? 'button'
      },
      get disabled() {
        return composer.isStopping()
      },
      action: (event) => runClick({handler: machine.onClick, event, fallback: cancel}),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return <button {...api().getRootProps()} aria-label="Stop" {...rest} />
}

type AddAttachmentProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {multiple?: boolean; accept?: string}

function attachmentMultiple(value: boolean | undefined): boolean {
  return value ?? true
}

function attachmentAccept(value: string | undefined, adapter: AttachmentAdapter | undefined): string | undefined {
  return value ?? adapter?.accept
}

function attachmentDisabled(value: boolean | undefined, adapter: AttachmentAdapter | undefined): boolean {
  return Boolean(value) || adapter === undefined
}

function AddAttachment(props: AddAttachmentProps): JSX.Element {
  const context = useComposerContext()
  const [local, machine, rest] = splitProps(props, ['multiple', 'accept', 'disabled'], ['id', 'type', 'onClick'])
  let input: HTMLInputElement | undefined
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return machine.id
      },
      get ids() {
        return machine.id === undefined ? undefined : {root: machine.id}
      },
      get type() {
        return machine.type ?? 'button'
      },
      get disabled() {
        return attachmentDisabled(local.disabled, context.attachmentAdapter())
      },
      action: (event) => {
        runClick({handler: machine.onClick, event})
        if (!event.defaultPrevented) input?.click()
      },
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  const onPick = async (event: Event & {currentTarget: HTMLInputElement}) => {
    const inputElement = event.currentTarget
    const files = Array.from(inputElement.files ?? [])
    await Promise.allSettled(files.map((file) => context.addAttachment(file)))
    inputElement.value = ''
  }
  return (
    <>
      <input
        ref={(node) => {
          input = node
        }}
        type="file"
        class="hidden"
        multiple={attachmentMultiple(local.multiple)}
        accept={attachmentAccept(local.accept, context.attachmentAdapter())}
        onChange={(event) => void onPick(event)}
      />
      <button {...api().getRootProps()} aria-label="Add attachment" {...rest} />
    </>
  )
}

type AttachmentsProps = {component?: ValidComponent}

function Attachments(props: AttachmentsProps): JSX.Element {
  const context = useComposerContext()
  return (
    <For each={context.attachments()}>
      {(draft) => (
        <AttachmentProvider value={draft}>
          <Show when={props.component} fallback={<span data-attachment>{draft.name}</span>}>
            {(component) => <Dynamic component={component()} />}
          </Show>
        </AttachmentProvider>
      )}
    </For>
  )
}

type DropzoneProps = JSX.HTMLAttributes<HTMLDivElement> & {disabled?: boolean}

function AttachmentDropzone(props: DropzoneProps): JSX.Element {
  const context = useComposerContext()
  const [dragging, setDragging] = createSignal(false)
  const [local, rest] = splitProps(props, ['disabled', 'onDrop', 'onDragOver', 'onDragLeave'])
  const onDrop = async (event: DragEvent & {currentTarget: HTMLDivElement}) => {
    event.preventDefault()
    setDragging(false)
    if (local.disabled) return
    const files = Array.from(event.dataTransfer?.files ?? [])
    await Promise.allSettled(files.map((file) => context.addAttachment(file)))
  }
  return (
    <Primitive.div
      data-dragging={dragging() ? '' : undefined}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => void onDrop(event)}
      {...rest}
    />
  )
}

function If(props: ParentProps<{editing?: boolean; dictation?: boolean}>): JSX.Element {
  const context = useComposerContext()
  const matches = () => {
    const checks: boolean[] = []
    if (props.editing !== undefined) checks.push(context.editing() === props.editing)
    if (props.dictation !== undefined) checks.push(context.dictating() === props.dictation)
    return checks.every(Boolean)
  }
  return <Show when={matches()}>{props.children}</Show>
}

function Quote(props: JSX.HTMLAttributes<HTMLDivElement>): JSX.Element {
  const context = useComposerContext()
  return (
    <Show when={context.quote()}>{(text) => <Primitive.div {...props}>{props.children ?? text()}</Primitive.div>}</Show>
  )
}

function QuoteDismiss(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const context = useComposerContext()
  return (
    <Show when={context.quote()}>
      <QuoteDismissButton {...props} />
    </Show>
  )
}

function QuoteDismissButton(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const context = useComposerContext()
  const [machine, rest] = splitProps(props, ['id', 'type', 'disabled', 'onClick'])
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return machine.id
      },
      get ids() {
        return machine.id === undefined ? undefined : {root: machine.id}
      },
      get type() {
        return machine.type ?? 'button'
      },
      get disabled() {
        return machine.disabled
      },
      action: (event) => runClick({handler: machine.onClick, event, fallback: () => context.setQuote(null)}),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return <button {...api().getRootProps()} aria-label="Dismiss quote" {...rest} />
}

const Dictate = createActionButton('Dictate', () => {
  const context = useComposerContext()
  const handlers = useComposerHandlers()
  return (): ActionButtonState | null =>
    handlers.onStartDictation
      ? {
          run: () => {
            context.setDictating(true)
            handlers.onStartDictation?.()
          },
        }
      : null
})

const StopDictation = createActionButton('Stop dictation', () => {
  const context = useComposerContext()
  const handlers = useComposerHandlers()
  return (): ActionButtonState | null =>
    context.dictating()
      ? {
          run: () => {
            context.setDictating(false)
            handlers.onStopDictation?.()
          },
        }
      : null
})

function DictationTranscript(props: JSX.HTMLAttributes<HTMLSpanElement>): JSX.Element {
  const handlers = useComposerHandlers()
  return (
    <Show when={handlers.transcript}>
      {(transcript) => <Primitive.span {...props}>{transcript()()}</Primitive.span>}
    </Show>
  )
}

function Queue(props: {children: (item: () => QueuedMessage) => JSX.Element}): JSX.Element {
  const chat = useChatContext()
  return (
    <For each={chat.queue()}>
      {(item) => <QueueItemProvider value={item}>{props.children(() => item)}</QueueItemProvider>}
    </For>
  )
}

export const Composer = Object.assign(Root, {
  Root,
  Input,
  Send,
  Cancel,
  AddAttachment,
  Attachments,
  AttachmentDropzone,
  If,
  Quote,
  QuoteDismiss,
  Dictate,
  StopDictation,
  DictationTranscript,
  Queue,
})
