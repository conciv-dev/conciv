import {Dynamic} from 'solid-js/web'
import {createStore} from 'solid-js/store'
import {runClick} from '../util/run-click.js'
import {Primitive} from '../util/primitive.js'
import {differenceWith, isEqual} from 'es-toolkit'
import type {DraftItem} from '@conciv/types/chat-types'
import {causeFrom, chatKitErrors} from '@conciv/errors'
import {useSendFromUser} from '../thread/viewport-context.js'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {AttachmentProvider} from '../attachment/attachment.js'
import type {SendContent} from '@conciv/types/chat-message-types'
import {TextArea, type TextAreaProps} from '@conciv/ui-kit-system'
import {useChatContext, useComposer} from '../../store/chat-context.js'
import {reportUnsent, useComposerHandlers} from './composer-handlers.js'
import {type QueuedMessage, QueueItemProvider} from '../queue-item/queue-item.js'
import {type ActionButtonState, createActionButton} from '../util/create-action-button.js'
import {type ComposerDraft, ComposerProvider, useComposerContext} from './composer-context.js'
import {type ComposerDraftWriter, useComposerDraftPersistence} from '../../behaviors/use-composer-draft.js'
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  type ParentProps,
  Show,
  splitProps,
  type ValidComponent,
} from 'solid-js'
import {
  decodeHandoff,
  type DraftStorage,
  mergeStaged,
  mergeUnsentMessage,
  readComposerDraft,
  savedAttachments,
  serializeMessage,
} from '../../behaviors/composer-draft-storage.js'
import {
  type Attachment,
  type AttachmentAdapter,
  type CompleteAttachment,
  fileMatchesAccept,
  isCompleteAttachment,
  type PendingAttachment,
} from '../attachment/attachment-adapter.js'

type FormProps = JSX.HTMLAttributes<HTMLFormElement> & {
  attachmentAdapter?: AttachmentAdapter
  draftStorage?: DraftStorage
  draftWriter?: ComposerDraftWriter
  draftKey?: string
}

type ComposerState = {
  editing: boolean
  dictating: boolean
  uploading: boolean
  element: HTMLFormElement | undefined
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
): Promise<PendingAttachment | undefined> {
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
  return latest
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

function failedAttachments(attachments: Attachment[], error: unknown): Attachment[] {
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
  add: (files: readonly File[]) => Promise<void>,
): Promise<void> {
  if (!enabled) return
  await add(pastedFiles(event))
}

function refusedReasons(settled: readonly PromiseSettledResult<unknown>[]): unknown[] {
  return settled.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []))
}

const LIVE_DRAFT = Symbol('composer draft')

function isLiveDraft(value: object): value is {[LIVE_DRAFT]: ComposerDraft} {
  return LIVE_DRAFT in value
}

function Root(props: FormProps): JSX.Element {
  const chat = useChatContext()
  const composer = useComposer()
  const handlers = useComposerHandlers()
  const [state, setState] = createStore<ComposerState>({
    editing: false,
    dictating: false,
    uploading: false,
    element: undefined,
  })
  const [local, rest] = splitProps(props, [
    'onSubmit',
    'attachmentAdapter',
    'draftStorage',
    'draftWriter',
    'draftKey',
    'ref',
  ])
  const takeElement = (element: HTMLFormElement) => {
    setState('element', element)
    const forwardRef = local.ref
    if (typeof forwardRef === 'function') forwardRef(element)
  }
  const sendFromUser = useSendFromUser()
  const removedIds = new Set<string>()
  let disposed = false
  onCleanup(() => {
    disposed = true
  })
  const attachmentAdapter = () => local.attachmentAdapter
  const updateDraft = (change: (current: ComposerDraft) => ComposerDraft) => {
    if (!disposed) chat.updateDraft(change)
  }
  const recoverDraft = (change: (current: ComposerDraft) => ComposerDraft) => chat.updateDraft(change)
  const handoff = chat.handoff
  const sendingAttachments = () => state.uploading || handoff?.busy() === true
  const stillWanted = <TEntry extends {id: string}>(entries: readonly TEntry[]): TEntry[] =>
    entries.filter((entry) => !removedIds.has(entry.id))
  const attachments = () => chat.draft().attachments
  const quote = () => chat.draft().quote
  const items = () => chat.draft().items
  const deliversItems = () => handlers.onSend !== undefined
  const staged = createMemo(() => attachments().length + (deliversItems() ? items().length : 0))
  const draftKey = () => local.draftKey ?? DEFAULT_DRAFT_KEY
  const snapshotDraft = (): ComposerDraft => ({
    draft: chat.draft().draft,
    attachments: [...attachments()],
    quote: quote(),
    items: [...items()],
  })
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
    const added = await addAdapterAttachment(adapter, file, upsertAttachment)
    if (!added) return null
    if (disposed) {
      await removeAdapterAttachment(adapter, added).catch(() => {})
      return null
    }
    removedIds.delete(added.id)
    return added.id
  }
  const reportAttachmentFailure = (error: unknown) => (handlers.onAttachmentError ?? reportUnsent)(error)
  const addFiles = async (files: readonly File[]): Promise<void> => {
    const refused = refusedReasons(await Promise.allSettled(files.map((file) => addAttachment(file))))
    const [first] = refused
    if (refused.length === 0) return
    if (refused.length === 1) {
      reportAttachmentFailure(first)
      return
    }
    reportAttachmentFailure(chatKitErrors.FILES_NOT_ATTACHED({count: refused.length}))
  }
  const hasAttachment = (id: string): boolean => attachments().some((entry) => entry.id === id)
  const replaceAttachment = async (id: string, file: File): Promise<string | null> => {
    if (!hasAttachment(id)) return null
    const adapter = requireAttachmentAdapter(attachmentAdapter())
    assertAcceptedFile(file, adapter)
    const collected: PendingAttachment[] = []
    const collect = (attachment: PendingAttachment): void => {
      const index = collected.findIndex((entry) => entry.id === attachment.id)
      if (index < 0) collected.push(attachment)
      if (index >= 0) collected.splice(index, 1, attachment)
    }
    const replacement = await addAdapterAttachment(adapter, file, collect).catch(async (error: unknown) => {
      const orphan = collected.at(-1)
      if (orphan) await removeAdapterAttachment(adapter, orphan).catch(() => {})
      throw error
    })
    if (!replacement) return null
    const displaced = disposed ? undefined : attachments().find((entry) => entry.id === id)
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
    return replacement.id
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
  const restoreDraft = (stored: ComposerDraft) => {
    updateDraft((current) => {
      const merged = mergeStaged(current, stored)
      if (current.draft !== '' || current.quote !== null) return merged
      return {...merged, draft: stored.draft, quote: stored.quote}
    })
  }
  const putBackTextAndQuote = (unsent: ComposerDraft) => {
    recoverDraft((current) => ({
      ...current,
      draft: [unsent.draft, current.draft].filter((value) => value !== '').join('\n'),
      quote: current.quote ?? unsent.quote,
    }))
  }
  const removeSentStaged = (sent: ComposerDraft) => {
    updateDraft((current) => ({
      ...current,
      attachments: differenceWith(current.attachments, sent.attachments, (left, right) => left.id === right.id),
      items: differenceWith(current.items, sent.items, isEqual),
    }))
  }
  const clearDraft = () => updateDraft(() => ({draft: '', attachments: [], quote: null, items: []}))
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
    onDropped: (names) => reportAttachmentFailure(chatKitErrors.DRAFT_ATTACHMENT_NOT_KEPT({names: names.join(', ')})),
  })
  onMount(() => {
    if (!handoff) return
    let stop: (() => void) | undefined
    const listen = () => {
      if (disposed) return
      stop = handoff.listen((message, live) => {
        const unsent = live && isLiveDraft(live) ? live[LIVE_DRAFT] : decodeHandoff(message)
        updateDraft((current) => mergeUnsentMessage(current, unsent))
        flushDraft()
      })
    }
    if (handlers.draftReady) void handlers.draftReady.then(listen, listen)
    else listen()
    onCleanup(() => stop?.())
  })
  const prepareDelivery = async (sent: ComposerDraft, id: string | undefined) => {
    const uploaded = await completeAll(attachmentAdapter(), sent.attachments)
    const {kept, dropped} = id ? await savedAttachments(stillWanted(sent.attachments)) : {kept: [], dropped: []}
    if (dropped.length) reportAttachmentFailure(chatKitErrors.DRAFT_ATTACHMENT_NOT_KEPT({names: dropped.join(', ')}))
    const message = {...sent, attachments: stillWanted(sent.attachments)}
    if (id && handoff) {
      const stored = serializeMessage(message, stillWanted(kept))
      if (!handoff.prepare(id, stored, {[LIVE_DRAFT]: message})) return undefined
    }
    return {uploaded, message}
  }
  const deliverDraft = async (): Promise<unknown> => {
    const sent = snapshotDraft()
    const id = chat.busy()
      ? undefined
      : handoff?.hold(serializeMessage(sent), {[LIVE_DRAFT]: {...sent, attachments: []}})
    setState('uploading', true)
    updateDraft((current) => ({...current, draft: '', quote: null}))
    let prepared: Awaited<ReturnType<typeof prepareDelivery>>
    try {
      prepared = await prepareDelivery(sent, id)
      if (!prepared) return chatKitErrors.SEND_FAILED()
    } catch (error) {
      recoverDraft((current) => ({...current, attachments: failedAttachments(current.attachments, error)}))
      if (id) handoff?.finish(id, true)
      else putBackTextAndQuote(sent)
      return error
    } finally {
      setState('uploading', false)
    }
    const {message, uploaded} = prepared
    removeSentStaged({...message, items: deliversItems() ? sent.items : []})
    const before = chat.error()
    try {
      const content = buildContent(sent.draft.trim(), stillWanted(uploaded))
      await sendContent(handlers.onSend, (value) => chat.sendMessage(value), content, message)
      if (id) handoff?.finish(id, false)
    } catch (error) {
      if (id) handoff?.finish(id, true)
      else recoverDraft((current) => mergeUnsentMessage(current, message))
      const failure = error ?? chatKitErrors.SEND_FAILED()
      handlers.onSendError?.(failure)
      return failure
    }
    const after = chat.error()
    if (after === before || after === undefined) return undefined
    handlers.onSendError?.(after)
    return after
  }
  const send = async (): Promise<void> => {
    if (!canSubmit(composer.canSend(), staged(), sendingAttachments() || composer.isStopping())) return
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
        addFiles,
        hasAttachment,
        replaceAttachment,
        removeAttachment,
        sendingAttachments,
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
        element: () => state.element,
        submit: send,
      }}
    >
      <Primitive.form onSubmit={(event) => void submit(event)} {...rest} ref={takeElement} on:focusout={flushDraft} />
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
    void addPastedFiles(event, local.addAttachmentOnPaste, context.addFiles)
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
    await context.addFiles(files)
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
    await context.addFiles(files)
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
