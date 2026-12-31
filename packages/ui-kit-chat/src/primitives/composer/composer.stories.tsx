import {Composer} from './composer.js'
import {createStore} from 'solid-js/store'
import {Thread} from '../thread/thread.js'
import {storyErrors} from '@conciv/errors'
import {Message} from '../message/message.js'
import {QueueItem} from '../queue-item/queue-item.js'
import {Attachment} from '../attachment/attachment.js'
import {ChatProvider} from '../../store/chat-context.js'
import type {ComposerDraft} from './composer-context.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {ComposerHandlersProvider} from './composer-handlers.js'
import type {SendContent} from '@conciv/types/chat-message-types'
import {expect, fn, userEvent, waitFor, within} from 'storybook/test'
import {createTextChunks, storyConnection} from '@internal/test-utils'
import {createMemo, For, type JSX, onMount, Show, untrack} from 'solid-js'
import {type ChatSessionConnection, createChat, createChatSession} from '@conciv/client/chat'
import {type DraftStorage, readComposerDraft} from '../../behaviors/composer-draft-storage.js'
import {
  type AttachmentAdapter,
  createSimpleImageAttachmentAdapter,
  createTextAttachmentAdapter,
} from '../attachment/attachment-adapter.js'

const meta: Meta = {title: 'ui-kit-chat/primitives/Composer'}
export default meta
type Story = StoryObj

function UserMessage(): JSX.Element {
  return (
    <Message.Root class="color-inverted px-3 py-1.5 rounded-lg bg-primary self-end">
      <Message.Parts />
    </Message.Root>
  )
}

function AssistantMessage(): JSX.Element {
  return (
    <Message.Root class="color-base self-start">
      <Message.Parts />
    </Message.Root>
  )
}

function ComposerApp(): JSX.Element {
  const chat = createChat({
    threadId: 'composer',
    connection: storyConnection({chunks: createTextChunks('Got it.'), chunkDelay: 2}),
  })
  return (
    <ChatProvider chat={chat}>
      <Thread.Root class="flex flex-col gap-2">
        <Thread.Viewport class="flex flex-col gap-2 min-h-20">
          <Thread.Messages components={{UserMessage, AssistantMessage}} />
        </Thread.Viewport>
        <Composer.Root class="flex gap-2 items-end">
          <Composer.Input placeholder="Message…" class="flex-1" aria-label="Message" />
          <Composer.Send class="text-[0.8125rem] color-inverted leading-5 px-3 py-1.5 rounded-lg bg-primary disabled:opacity-40">
            Send
          </Composer.Send>
          <Composer.Cancel class="text-[0.8125rem] color-base leading-5 px-3 py-1.5 rounded-lg bg-active">
            Stop
          </Composer.Cancel>
        </Composer.Root>
      </Thread.Root>
    </ChatProvider>
  )
}

export const TypeAndSend: Story = {
  render: () => <ComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const input = c.getByLabelText('Message')
    await userEvent.type(input, 'fix the bug')
    await userEvent.click(c.getByRole('button', {name: 'Send'}))
    await waitFor(() => expect(c.getByText('fix the bug')).toBeVisible())
    await waitFor(() => expect(c.getByText('Got it.')).toBeVisible(), {timeout: 4000})
  },
}

export const EnterSubmits: Story = {
  render: () => <ComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const input = c.getByLabelText('Message')
    await userEvent.type(input, 'ship it{Enter}')
    await waitFor(() => expect(c.getByText('ship it')).toBeVisible())
  },
}

function CancelApp(props: {onCancel: () => void}): JSX.Element {
  const chat = createChat({
    threadId: 'composer',
    connection: storyConnection({chunks: createTextChunks('Got it.'), chunkDelay: 2000}),
  })
  const handlers = untrack(() => ({onCancel: props.onCancel}))
  return (
    <ChatProvider chat={chat}>
      <ComposerHandlersProvider value={handlers}>
        <Composer.Root class="flex gap-2 items-end">
          <Composer.Input placeholder="Message…" class="flex-1" aria-label="Message" />
          <Composer.Send class="text-[0.8125rem] color-inverted leading-5 px-3 py-1.5 rounded-lg bg-primary disabled:opacity-40">
            Send
          </Composer.Send>
          <Composer.Cancel class="text-[0.8125rem] color-base leading-5 px-3 py-1.5 rounded-lg bg-active">
            Stop
          </Composer.Cancel>
        </Composer.Root>
      </ComposerHandlersProvider>
    </ChatProvider>
  )
}

type CancelArgs = {onCancel: () => void}

export const CancelButtonRoutesThroughHandler: StoryObj<CancelArgs> = {
  args: {onCancel: fn()},
  render: (args) => <CancelApp onCancel={args.onCancel} />,
  play: async ({args, canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.type(c.getByLabelText('Message'), 'run it{Enter}')
    const stop = await waitFor(() => c.getByRole('button', {name: 'Stop'}))
    await userEvent.click(stop)
    await waitFor(() => expect(args.onCancel).toHaveBeenCalledTimes(1))
  },
}

export const EscapeRoutesThroughHandler: StoryObj<CancelArgs> = {
  args: {onCancel: fn()},
  render: (args) => <CancelApp onCancel={args.onCancel} />,
  play: async ({args, canvasElement}) => {
    const c = within(canvasElement)
    const input = c.getByLabelText('Message')
    await userEvent.type(input, 'run it{Enter}')
    await waitFor(() => c.getByRole('button', {name: 'Stop'}))
    await userEvent.click(input)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(args.onCancel).toHaveBeenCalledTimes(1))
  },
}

function QueueApp(): JSX.Element {
  const chat = createChat({
    threadId: 'composer',
    connection: storyConnection({chunks: createTextChunks('Working.'), chunkDelay: 2000}),
    queue: {whenBusy: 'queue', drain: 'fifo'},
  })
  onMount(() => {
    void chat.sendMessage('active request')
    void chat.sendMessage('also add a test')
    void chat.sendMessage('and update the docs')
  })
  return (
    <ChatProvider chat={chat}>
      <div class="flex flex-col gap-1">
        <Composer.Queue>
          {() => (
            <div class="text-[0.75rem] color-muted flex gap-2 items-center">
              <QueueItem.Text class="flex-1" />
              <QueueItem.Remove class="color-faint">×</QueueItem.Remove>
            </div>
          )}
        </Composer.Queue>
      </div>
    </ChatProvider>
  )
}

export const QueueMapsPendingMessages: Story = {
  render: () => <QueueApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByText('also add a test')).toBeVisible())
    await expect(c.getByText('and update the docs')).toBeVisible()
    const [firstRemove] = c.getAllByRole('button', {name: 'Remove from queue'})
    if (firstRemove) await userEvent.click(firstRemove)
    await waitFor(() => expect(c.queryByText('also add a test')).toBeNull())
    await expect(c.getByText('and update the docs')).toBeVisible()
  },
}

const PLAIN_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsItlQHOaxQi+hcEKLNXzWgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELgsK0qF4o0pzFwAAAABJRU5ErkJggg=='

function imageFile(name: string): File {
  const bytes = Uint8Array.from(atob(PLAIN_IMAGE_BASE64), (character) => character.charCodeAt(0))
  return new File([bytes], name, {type: 'image/png'})
}

function AttachmentChip(): JSX.Element {
  return (
    <Attachment.Root class="flex gap-1 items-center">
      <Attachment.Name />
      <Attachment.Remove>Remove</Attachment.Remove>
    </Attachment.Root>
  )
}

function refusalText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function useRefusals(): {shown: () => readonly string[]; onAttachmentError: (error: unknown) => void} {
  const [refused, setRefused] = createStore<{shown: string[]}>({shown: []})
  return {
    shown: () => refused.shown,
    onAttachmentError: (error) => setRefused('shown', (shown) => [...shown, refusalText(error)]),
  }
}

function RefusalNotice(props: {shown: () => readonly string[]}): JSX.Element {
  return (
    <output aria-label="Attachment notice" class="color-danger text-sm flex flex-col">
      <For each={props.shown()}>{(text) => <span>{text}</span>}</For>
    </output>
  )
}

function AttachmentComposerApp(props: {
  adapter: AttachmentAdapter
  onSend?: (content: string | SendContent, draft: ComposerDraft) => void
}): JSX.Element {
  const chat = createChat({threadId: 'composer', connection: storyConnection({chunks: createTextChunks('unused')})})
  const refusals = useRefusals()
  const handlers = untrack(() => ({onSend: props.onSend, onAttachmentError: refusals.onAttachmentError}))
  return (
    <ChatProvider chat={chat}>
      <ComposerHandlersProvider value={handlers}>
        <Composer.Root attachmentAdapter={props.adapter} class="flex flex-col gap-2">
          <Composer.Attachments component={AttachmentChip} />
          <Composer.Input aria-label="Attachment message" addAttachmentOnPaste />
          <Composer.AddAttachment>Add file</Composer.AddAttachment>
          <Composer.Send>Send attachment</Composer.Send>
        </Composer.Root>
        <RefusalNotice shown={refusals.shown} />
      </ComposerHandlersProvider>
    </ChatProvider>
  )
}

type SendArgs = {onSend: (content: string | SendContent, draft: ComposerDraft) => void}
type LifecycleArgs = SendArgs & {onRemove: () => Promise<void>}

function trackedImageAdapter(remove: LifecycleArgs['onRemove']): AttachmentAdapter {
  return {...createSimpleImageAttachmentAdapter(), remove}
}

export const AttachmentAdapterLifecycle: StoryObj<LifecycleArgs> = {
  args: {onRemove: fn(async () => {}), onSend: fn()},
  render: (args) => <AttachmentComposerApp adapter={trackedImageAdapter(args.onRemove)} onSend={args.onSend} />,
  play: async ({args, canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await expect(fileInput).toHaveAttribute('accept', 'image/*')

    await userEvent.upload(fileInput, new File(['not an image'], 'notes.txt', {type: 'text/plain'}), {
      applyAccept: false,
    })
    await expect(c.queryByText('notes.txt')).toBeNull()
    await waitFor(() =>
      expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
        'File type text/plain is not accepted',
      ),
    )

    await userEvent.upload(fileInput, imageFile('photo.png'))
    await waitFor(() => expect(c.getByText('photo.png')).toBeVisible())
    await userEvent.click(c.getByRole('button', {name: 'Remove photo.png'}))
    await waitFor(() => expect(c.queryByText('photo.png')).toBeNull())
    await expect(args.onRemove).toHaveBeenCalledTimes(1)

    await userEvent.upload(fileInput, imageFile('send.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'describe this')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await waitFor(() => expect(args.onSend).toHaveBeenCalledTimes(1))
    await expect(args.onSend).toHaveBeenCalledWith(
      {
        content: [
          {type: 'text', content: 'describe this'},
          {type: 'image', source: {type: 'data', value: PLAIN_IMAGE_BASE64, mimeType: 'image/png'}},
        ],
      },
      {
        draft: 'describe this',
        attachments: [
          {
            id: expect.any(String),
            type: 'image',
            name: 'send.png',
            contentType: 'image/png',
            file: expect.any(File),
            status: {type: 'requires-action', reason: 'composer-send'},
          },
        ],
        quote: null,
        items: [],
      },
    )
    await expect(c.queryByText('send.png')).toBeNull()
  },
}

function failingImageAdapter(): AttachmentAdapter {
  return {
    ...createSimpleImageAttachmentAdapter(),
    send: async () => {
      throw storyErrors.SAMPLE_FAILURE({detail: 'upload unavailable'})
    },
  }
}

export const AttachmentSendFailureRestoresDraft: StoryObj<SendArgs> = {
  args: {onSend: fn()},
  render: (args) => <AttachmentComposerApp adapter={failingImageAdapter()} onSend={args.onSend} />,
  play: async ({args, canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('retry.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this draft')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('keep this draft'))
    await expect(c.getByText('retry.png').closest('[data-attachment]')).toHaveAttribute('data-status', 'incomplete')
    await expect(args.onSend).not.toHaveBeenCalled()
  },
}

function heldImageAdapter(upload: PromiseWithResolvers<void>): AttachmentAdapter {
  const base = createSimpleImageAttachmentAdapter()
  return {
    ...base,
    send: async (attachment) => {
      await upload.promise
      return base.send(attachment)
    },
  }
}

function HeldUploadComposerApp(): JSX.Element {
  const upload = Promise.withResolvers<void>()
  const adapter = heldImageAdapter(upload)
  const chat = createChat({threadId: 'composer', connection: storyConnection({chunks: createTextChunks('unused')})})
  return (
    <ChatProvider chat={chat}>
      <Thread.Root class="flex flex-col gap-2">
        <Thread.Viewport class="flex flex-col gap-2 min-h-20">
          <Thread.Messages components={{UserMessage, AssistantMessage}} />
        </Thread.Viewport>
      </Thread.Root>
      <Composer.Root attachmentAdapter={adapter} class="flex flex-col gap-2">
        <Composer.Attachments component={AttachmentChip} />
        <Composer.Input aria-label="Attachment message" />
        <Composer.AddAttachment>Add image</Composer.AddAttachment>
        <Composer.Send>Send attachment</Composer.Send>
      </Composer.Root>
      <button type="button" onClick={() => upload.resolve()}>
        Finish the upload
      </button>
      <button type="button" onClick={() => upload.reject(storyErrors.SAMPLE_FAILURE({detail: 'upload unavailable'}))}>
        Fail the upload
      </button>
    </ChatProvider>
  )
}

const longBody = 'describe this screenshot, every label and every colour in it, '.padEnd(240, 'in full. ')

export const AnUploadInFlightKeepsTheNextMessage: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, longBody)
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.clear(input)
    await userEvent.type(input, 'and the next question')
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))

    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await expect(input).toHaveValue('and the next question')
  },
}

export const EditingDuringAnUploadNeverRepeatsTheSentMessage: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, 'hi')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.type(input, 'history')
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))

    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await expect(input).toHaveValue('history')
  },
}

export const AFailedUploadPutsTheUnsentMessageBackOnce: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, 'first')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.type(input, 'plus more')
    await userEvent.click(c.getByRole('button', {name: 'Fail the upload'}))

    await waitFor(() => expect(input).toHaveValue('first\nplus more'))
    await expect(c.getByText('screen.png').closest('[data-attachment]')).toHaveAttribute('data-status', 'incomplete')
  },
}

export const RemovingAnAttachmentWhileItUploadsKeepsItOut: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, 'with the screenshot')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Remove screen.png'}))
    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await userEvent.click(c.getByRole('button', {name: 'Fail the upload'}))

    await waitFor(() => expect(input).toHaveValue('with the screenshot'))
    await expect(c.queryByText('screen.png')).toBeNull()
  },
}

const STORY_DRAFT_KEY = 'composer-story-draft'

function pastedFiles(files: readonly File[]): DataTransfer {
  const data = new DataTransfer()
  for (const file of files) data.items.add(file)
  return data
}

function pastedImages(count: number): DataTransfer {
  return pastedFiles(Array.from({length: count}, (_value, index) => imageFile(`shot-${index}.png`)))
}

export const APasteTheComposerRefusesTellsTheUser: Story = {
  render: () => <AttachmentComposerApp adapter={createTextAttachmentAdapter()} />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByLabelText('Attachment message'))
    await userEvent.paste(pastedImages(1))
    await waitFor(() =>
      expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
        'File type image/png is not accepted',
      ),
    )
    await expect(c.queryByText('shot-0.png')).toBeNull()
  },
}

export const APasteOfSeveralRefusedFilesIsCountedOnce: Story = {
  render: () => <AttachmentComposerApp adapter={createTextAttachmentAdapter()} />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByLabelText('Attachment message'))
    await userEvent.paste(pastedImages(5))
    await waitFor(() =>
      expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(/^5 files could not be attached$/),
    )
  },
}

export const AMixedPasteStillAddsTheAcceptedFile: Story = {
  render: () => <AttachmentComposerApp adapter={createSimpleImageAttachmentAdapter()} />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByLabelText('Attachment message'))
    await userEvent.paste(pastedFiles([new File(['notes'], 'notes.txt', {type: 'text/plain'}), imageFile('keep.png')]))
    await waitFor(() => expect(c.getByText('keep.png')).toBeVisible())
    await expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
      'File type text/plain is not accepted',
    )
  },
}

export const APickedFileTheComposerRefusesTellsTheUser: Story = {
  render: () => <AttachmentComposerApp adapter={createTextAttachmentAdapter()} />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('picked.png'), {
      applyAccept: false,
    })
    await waitFor(() =>
      expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
        'File type image/png is not accepted',
      ),
    )
    await expect(c.queryByText('picked.png')).toBeNull()
  },
}

function KilledPageComposerApp(): JSX.Element {
  const upload = Promise.withResolvers<void>()
  const adapter = heldImageAdapter(upload)
  const chat = createChat({threadId: 'composer', connection: storyConnection({chunks: createTextChunks('unused')})})
  const [page, setPage] = createStore<{open: boolean}>({open: true})
  const [saved, setSaved] = createStore<Record<string, string>>({})
  const refusals = useRefusals()
  const handlers = untrack(() => ({onAttachmentError: refusals.onAttachmentError}))
  const storage: DraftStorage = {
    getItem: (key) => saved[key] ?? null,
    setItem: (key, value) => setSaved(key, value),
  }
  const recoverable = createMemo(() => readComposerDraft(storage, STORY_DRAFT_KEY)?.draft ?? '')
  return (
    <ChatProvider chat={chat}>
      <Thread.Root class="flex flex-col gap-2">
        <Thread.Viewport class="flex flex-col gap-2 min-h-20">
          <Thread.Messages components={{UserMessage, AssistantMessage}} />
        </Thread.Viewport>
      </Thread.Root>
      <RefusalNotice shown={refusals.shown} />
      <Show when={page.open}>
        <ComposerHandlersProvider value={handlers}>
          <Composer.Root
            attachmentAdapter={adapter}
            draftStorage={storage}
            draftKey={STORY_DRAFT_KEY}
            class="flex flex-col gap-2"
          >
            <Composer.Attachments component={AttachmentChip} />
            <Composer.Input aria-label="Attachment message" />
            <Composer.AddAttachment>Add image</Composer.AddAttachment>
            <Composer.Send>Send attachment</Composer.Send>
          </Composer.Root>
        </ComposerHandlersProvider>
      </Show>
      <button type="button" onClick={() => upload.resolve()}>
        Finish the upload
      </button>
      <button type="button" onClick={() => setPage('open', false)}>
        Close the page
      </button>
      <button type="button" onClick={() => setPage('open', true)}>
        Open the page again
      </button>
      <Show when={!page.open}>
        <output aria-label="Saved draft">{recoverable()}</output>
      </Show>
    </ChatProvider>
  )
}

export const AnInterruptedUploadKeepsTheUnsentMessage: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, 'first')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await userEvent.type(input, 'plus more')

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('first plus more'))

    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('first\nplus more'))
    await expect(c.getByText('screen.png')).toBeVisible()
  },
}

export const ADeliveredMessageLeavesNothingToRestore: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'only once')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))
    await waitFor(() => expect(c.getByText('only once')).toBeVisible())

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toBeEmptyDOMElement())

    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('')
    await expect(c.queryByText('screen.png')).toBeNull()
  },
}

function ClosedPageWithoutStorageApp(): JSX.Element {
  const upload = Promise.withResolvers<void>()
  const adapter = heldImageAdapter(upload)
  const chat = createChat({threadId: 'composer', connection: storyConnection({chunks: createTextChunks('unused')})})
  const [page, setPage] = createStore<{open: boolean}>({open: true})
  return (
    <ChatProvider chat={chat}>
      <Show when={page.open}>
        <Composer.Root attachmentAdapter={adapter} class="flex flex-col gap-2">
          <Composer.Attachments component={AttachmentChip} />
          <Composer.Input aria-label="Attachment message" />
          <Composer.AddAttachment>Add image</Composer.AddAttachment>
          <Composer.Send>Send attachment</Composer.Send>
        </Composer.Root>
      </Show>
      <button type="button" onClick={() => upload.reject(storyErrors.SAMPLE_FAILURE({detail: 'upload unavailable'}))}>
        Fail the upload
      </button>
      <button type="button" onClick={() => setPage('open', false)}>
        Close the page
      </button>
      <button type="button" onClick={() => setPage('open', true)}>
        Open the page again
      </button>
    </ChatProvider>
  )
}

export const AnUploadThatFailsWhileTheComposerIsAwayKeepsTheMessage: Story = {
  render: () => <ClosedPageWithoutStorageApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await userEvent.click(c.getByRole('button', {name: 'Fail the upload'}))
    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))

    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('keep this'))
    await expect(c.getByText('screen.png').closest('[data-attachment]')).toHaveAttribute('data-status', 'incomplete')
  },
}

function overBudgetImage(): File {
  return new File([new Uint8Array(800_000)], 'huge.png', {type: 'image/png'})
}

export const ADraftTooSmallToKeepAnImageSaysSo: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, overBudgetImage())
    await waitFor(() => expect(c.getByText('huge.png')).toBeVisible())
    const input = c.getByLabelText('Attachment message')
    await userEvent.type(input, 'look at this')
    await waitFor(
      () =>
        expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
          'The saved draft could not keep huge.png',
        ),
      {timeout: 4000},
    )

    await userEvent.type(input, ' now')
    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('look at this now'))
    await expect(c.getByRole('status', {name: 'Attachment notice'})).toHaveTextContent(
      /^The saved draft could not keep huge\.png$/,
    )

    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('look at this now')
    await expect(c.queryByText('huge.png')).toBeNull()
  },
}

export const AnImageWithinTheBudgetComesBackWithTheDraft: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, new File([new Uint8Array(400_000)], 'small.png', {type: 'image/png'}))
    await waitFor(() => expect(c.getByText('small.png')).toBeVisible())
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this one')

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('keep this one'))
    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))

    await expect(c.getByLabelText('Attachment message')).toHaveValue('keep this one')
    await expect(c.getByText('small.png')).toBeVisible()
    await expect(c.getByRole('status', {name: 'Attachment notice'})).toBeEmptyDOMElement()
  },
}

export const AnImageOnItsWayIsNotChargedToTheDraftTwice: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, new File([new Uint8Array(400_000)], 'small.png', {type: 'image/png'}))
    await waitFor(() => expect(c.getByText('small.png')).toBeVisible())
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this one')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('keep this one'), {
      timeout: 4000,
    })

    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('keep this one')
    await expect(c.getByText('small.png')).toBeVisible()
    await expect(c.getByRole('status', {name: 'Attachment notice'})).toBeEmptyDOMElement()
  },
}

export const ARemovedAttachmentIsNotRestoredWithTheUnsentMessage: Story = {
  render: () => <KilledPageComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'without the screenshot')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Remove screen.png'}))
    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() =>
      expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('without the screenshot'),
    )

    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('without the screenshot')
    await expect(c.queryByText('screen.png')).toBeNull()
  },
}

export const RemovingAnAttachmentWhileItUploadsKeepsItOutOfTheMessage: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'with the screenshot')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Remove screen.png'}))
    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))

    await waitFor(() => expect(c.getByText('with the screenshot')).toBeVisible())
    await expect(c.queryByRole('img')).toBeNull()
  },
}

function heldChunks(): AsyncIterable<never> {
  return {[Symbol.asyncIterator]: () => ({next: () => new Promise<IteratorResult<never>>(() => undefined)})}
}

function heldDelivery(): {connect: () => ChatSessionConnection; fail: () => void} {
  const delivery = Promise.withResolvers<void>()
  return {
    connect: () => ({
      subscribe: heldChunks,
      send: () => delivery.promise,
      refresh: async () => ({messages: [], messageHarness: {}, lastRun: null}),
      close: () => undefined,
    }),
    fail: () => delivery.reject(storyErrors.SAMPLE_FAILURE({detail: 'delivery lost'})),
  }
}

function RunningSendComposerApp(): JSX.Element {
  const upload = Promise.withResolvers<void>()
  const adapter = heldImageAdapter(upload)
  const delivery = heldDelivery()
  const chat = createChatSession({
    sessionId: 'composer',
    connect: delivery.connect,
    stop: async () => undefined,
    decide: async () => undefined,
  })
  const [page, setPage] = createStore<{open: boolean}>({open: true})
  const [saved, setSaved] = createStore<Record<string, string>>({})
  const storage: DraftStorage = {
    getItem: (key) => saved[key] ?? null,
    setItem: (key, value) => setSaved(key, value),
  }
  const recoverable = createMemo(() => readComposerDraft(storage, STORY_DRAFT_KEY)?.draft ?? '')
  return (
    <ChatProvider chat={chat}>
      <Thread.Root class="flex flex-col gap-2">
        <Thread.Viewport class="flex flex-col gap-2 min-h-20">
          <Thread.Messages components={{UserMessage, AssistantMessage}} />
        </Thread.Viewport>
      </Thread.Root>
      <Show when={page.open}>
        <Composer.Root
          attachmentAdapter={adapter}
          draftStorage={storage}
          draftKey={STORY_DRAFT_KEY}
          class="flex flex-col gap-2"
        >
          <Composer.Attachments component={AttachmentChip} />
          <Composer.Input aria-label="Attachment message" />
          <Composer.AddAttachment>Add image</Composer.AddAttachment>
          <Composer.Send>Send attachment</Composer.Send>
          <Composer.Cancel>Stop</Composer.Cancel>
        </Composer.Root>
      </Show>
      <button type="button" onClick={() => upload.resolve()}>
        Finish the upload
      </button>
      <button type="button" onClick={delivery.fail}>
        Fail the send
      </button>
      <button type="button" onClick={() => setPage('open', false)}>
        Close the page
      </button>
      <button type="button" onClick={() => setPage('open', true)}>
        Open the page again
      </button>
      <output aria-label="Saved draft">{recoverable()}</output>
    </ChatProvider>
  )
}

export const AMessageTheRunAlreadyHasIsNotRestored: Story = {
  render: () => <RunningSendComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'only one copy')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('only one copy'))

    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent(/^$/))
    await expect(c.getByText('only one copy')).toBeVisible()
    await expect(c.getByRole('button', {name: 'Stop'})).toBeVisible()

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('')
    await expect(c.queryByText('screen.png')).toBeNull()
  },
}

export const ASendLostAfterTheHandoffComesBackOnce: Story = {
  render: () => <RunningSendComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this one')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent(/^$/))

    await userEvent.click(c.getByRole('button', {name: 'Fail the send'}))
    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('keep this one'))

    await userEvent.click(c.getByRole('button', {name: 'Close the page'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent('keep this one'))
    await userEvent.click(c.getByRole('button', {name: 'Open the page again'}))
    await expect(c.getByLabelText('Attachment message')).toHaveValue('keep this one')
    await expect(c.getByText('screen.png')).toBeVisible()
    await expect(c.getAllByText('keep this one')).toHaveLength(1)
  },
}

export const ARemovedAttachmentStaysOutWhenTheSendIsLost: Story = {
  render: () => <RunningSendComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, imageFile('screen.png'))
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep the words')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Remove screen.png'}))
    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))
    await waitFor(() => expect(c.getByRole('status', {name: 'Saved draft'})).toHaveTextContent(/^$/))

    await userEvent.click(c.getByRole('button', {name: 'Fail the send'}))
    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('keep the words'))
    await expect(c.queryByText('screen.png')).toBeNull()
  },
}
