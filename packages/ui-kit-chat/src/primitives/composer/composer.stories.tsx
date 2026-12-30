import {Composer} from './composer.js'
import {Thread} from '../thread/thread.js'
import {storyErrors} from '@conciv/errors'
import {Message} from '../message/message.js'
import {createChat} from '@conciv/client/chat'
import {type JSX, onMount, untrack} from 'solid-js'
import {QueueItem} from '../queue-item/queue-item.js'
import {Attachment} from '../attachment/attachment.js'
import {ChatProvider} from '../../store/chat-context.js'
import type {ComposerDraft} from './composer-context.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {ComposerHandlersProvider} from './composer-handlers.js'
import type {SendContent} from '@conciv/types/chat-message-types'
import {expect, fn, userEvent, waitFor, within} from 'storybook/test'
import {createTextChunks, storyConnection} from '@internal/test-utils'
import {type AttachmentAdapter, createSimpleImageAttachmentAdapter} from '../attachment/attachment-adapter.js'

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

function AttachmentChip(): JSX.Element {
  return (
    <Attachment.Root class="flex gap-1 items-center">
      <Attachment.Name />
      <Attachment.Remove>Remove</Attachment.Remove>
    </Attachment.Root>
  )
}

function AttachmentComposerApp(props: {
  adapter: AttachmentAdapter
  onSend: (content: string | SendContent, draft: ComposerDraft) => void
}): JSX.Element {
  const chat = createChat({threadId: 'composer', connection: storyConnection({chunks: createTextChunks('unused')})})
  const handlers = untrack(() => ({onSend: props.onSend}))
  return (
    <ChatProvider chat={chat}>
      <ComposerHandlersProvider value={handlers}>
        <Composer.Root attachmentAdapter={props.adapter} class="flex flex-col gap-2">
          <Composer.Attachments component={AttachmentChip} />
          <Composer.Input aria-label="Attachment message" />
          <Composer.AddAttachment>Add image</Composer.AddAttachment>
          <Composer.Send>Send attachment</Composer.Send>
        </Composer.Root>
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

    await userEvent.upload(fileInput, new File(['first'], 'photo.png', {type: 'image/png'}))
    await waitFor(() => expect(c.getByText('photo.png')).toBeVisible())
    await userEvent.click(c.getByRole('button', {name: 'Remove photo.png'}))
    await waitFor(() => expect(c.queryByText('photo.png')).toBeNull())
    await expect(args.onRemove).toHaveBeenCalledTimes(1)

    await userEvent.upload(fileInput, new File(['image bytes'], 'send.png', {type: 'image/png'}))
    await userEvent.type(c.getByLabelText('Attachment message'), 'describe this')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await waitFor(() => expect(args.onSend).toHaveBeenCalledTimes(1))
    await expect(args.onSend).toHaveBeenCalledWith(
      {
        content: [
          {type: 'text', content: 'describe this'},
          {type: 'image', source: {type: 'data', value: 'aW1hZ2UgYnl0ZXM=', mimeType: 'image/png'}},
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
    await userEvent.upload(fileInput, new File(['image'], 'retry.png', {type: 'image/png'}))
    await userEvent.type(c.getByLabelText('Attachment message'), 'keep this draft')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))
    await waitFor(() => expect(c.getByLabelText('Attachment message')).toHaveValue('keep this draft'))
    await expect(c.getByText('retry.png').closest('[data-attachment]')).toHaveAttribute('data-status', 'incomplete')
    await expect(args.onSend).not.toHaveBeenCalled()
  },
}

function HeldUploadComposerApp(): JSX.Element {
  const upload = Promise.withResolvers<void>()
  const base = createSimpleImageAttachmentAdapter()
  const adapter: AttachmentAdapter = {
    ...base,
    send: async (attachment) => {
      await upload.promise
      return base.send(attachment)
    },
  }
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
    await userEvent.upload(fileInput, new File(['image bytes'], 'screen.png', {type: 'image/png'}))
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
    await userEvent.upload(fileInput, new File(['image bytes'], 'screen.png', {type: 'image/png'}))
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
    await userEvent.upload(fileInput, new File(['image bytes'], 'screen.png', {type: 'image/png'}))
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
    await userEvent.upload(fileInput, new File(['image bytes'], 'screen.png', {type: 'image/png'}))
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

export const RemovingAnAttachmentWhileItUploadsKeepsItOutOfTheMessage: Story = {
  render: () => <HeldUploadComposerApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const fileInput = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')
    if (!fileInput) throw storyErrors.ELEMENT_MISSING({element: 'file input'})
    await userEvent.upload(fileInput, new File(['image bytes'], 'screen.png', {type: 'image/png'}))
    await userEvent.type(c.getByLabelText('Attachment message'), 'with the screenshot')
    await userEvent.click(c.getByRole('button', {name: 'Send attachment'}))

    await userEvent.click(c.getByRole('button', {name: 'Remove screen.png'}))
    await waitFor(() => expect(c.queryByText('screen.png')).toBeNull())
    await userEvent.click(c.getByRole('button', {name: 'Finish the upload'}))

    await waitFor(() => expect(c.getByText('with the screenshot')).toBeVisible())
    await expect(c.queryByRole('img')).toBeNull()
  },
}
