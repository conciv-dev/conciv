import {onMount, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor, spyOn} from 'storybook/test'
import {createChat} from '@conciv/client/chat'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {ChatProvider} from '../store/chat-context.js'
import {storyConnection} from '@internal/test-utils'
import {Thread} from '../primitives/thread/thread.js'
import {Message} from '../primitives/message/message.js'
import {AssistantActionBar} from './action-bar.js'

const meta: Meta = {title: 'ui-kit-chat/styled/ActionBar'}
export default meta
type Story = StoryObj

const REPLY: ChatMessage = {
  id: 'a1',
  role: 'assistant',
  parts: [{type: 'text', content: 'Add the missing await on line 12.'}],
}

function AssistantMessage(): JSX.Element {
  return (
    <Message.Root class="[color:var(--chat-text)] flex flex-col gap-1 self-start">
      <Message.Parts />
      <AssistantActionBar />
    </Message.Root>
  )
}

function Frame(): JSX.Element {
  const chat = createChat({threadId: 'action-bar', connection: storyConnection()})
  onMount(() => chat.setMessages([REPLY]))
  return (
    <div class="[background:var(--chat-bg)] p-3 w-96">
      <ChatProvider chat={chat}>
        <Thread.Root>
          <Thread.Viewport>
            <Thread.Messages components={{AssistantMessage}} />
          </Thread.Viewport>
        </Thread.Root>
      </ChatProvider>
    </div>
  )
}

export const CopyAndExport: Story = {
  beforeEach: () => {
    const refusedWrite = spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new DOMException('Document is not focused.', 'NotAllowedError'),
    )
    return () => refusedWrite.mockRestore()
  },
  render: () => <Frame />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)

    await waitFor(() => expect(c.getByText('Add the missing await on line 12.')).toBeVisible())
    await userEvent.hover(c.getByText('Add the missing await on line 12.'))
    const copy = await waitFor(() => c.getByRole('button', {name: 'Copy'}))
    await waitFor(() => expect(copy).toBeVisible())
    await expect(copy).not.toHaveAttribute('data-copied')
    await userEvent.click(copy)

    await waitFor(() => expect(c.getByRole('button', {name: 'Copy failed'})).toHaveAttribute('data-copy-failed'))
    await waitFor(() => expect(c.getByRole('status')).toHaveTextContent('Could not copy the message'))

    const more = c.getByRole('button', {name: 'More message actions'})
    await userEvent.hover(more)
    await waitFor(() => expect(c.getByRole('tooltip')).toHaveTextContent('More message actions'))

    await userEvent.click(more)
    await waitFor(() => expect(c.getByText('Export as Markdown')).toBeVisible())

    await expect(c.getByRole('button', {name: 'Refresh'})).toBeInTheDocument()
  },
}
