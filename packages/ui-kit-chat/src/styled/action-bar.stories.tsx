import {type JSX, onMount} from 'solid-js'
import {createChat} from '@conciv/client/solid'
import {AssistantActionBar} from './action-bar.js'
import {storyConnection} from '@internal/test-utils'
import {ChatProvider} from '../store/chat-context.js'
import {Thread} from '../primitives/thread/thread.js'
import {Message} from '../primitives/message/message.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import type {ChatMessage} from '@conciv/types/chat-message-types'

const meta: Meta = {title: 'ui-kit-chat/styled/ActionBar'}
export default meta
type Story = StoryObj

const REPLY: ChatMessage = {
  id: 'a1',
  role: 'assistant',
  parts: [{type: 'text', content: 'Add the missing await on line 12.'}],
}

const FOLLOWING: ChatMessage = {
  id: 'u2',
  role: 'user',
  parts: [
    {type: 'text', content: 'Done — the await landed and the whole suite is green again, so nothing else is pending.'},
  ],
}

function UserMessage(): JSX.Element {
  return (
    <Message.Root class="color-base flex flex-col gap-1 w-full">
      <Message.Parts />
    </Message.Root>
  )
}

function AssistantMessage(): JSX.Element {
  return (
    <Message.Root class="color-base flex flex-col gap-1 self-start">
      <Message.Parts />
      <AssistantActionBar />
    </Message.Root>
  )
}

function Frame(): JSX.Element {
  const chat = createChat({threadId: 'action-bar', connection: storyConnection()})
  onMount(() => chat.setMessages([REPLY, FOLLOWING]))
  return (
    <div class="p-3 bg-secondary w-sm">
      <ChatProvider chat={chat}>
        <Thread.Root>
          <Thread.Viewport>
            <Thread.Messages components={{AssistantMessage, UserMessage}} />
          </Thread.Viewport>
        </Thread.Root>
      </ChatProvider>
    </div>
  )
}

export const CopyAndExport: Story = {
  render: () => <Frame />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await waitFor(() => expect(c.getByText('Add the missing await on line 12.')).toBeVisible())
    await userEvent.hover(c.getByText('Add the missing await on line 12.'))
    const copy = await waitFor(() => c.getByRole('button', {name: 'Copy'}))
    await waitFor(() => expect(copy).toBeVisible())
    await expect(copy).not.toHaveAttribute('data-copied')
    await userEvent.click(copy)

    await waitFor(() => expect(c.getByRole('button', {name: 'Copy failed'})).toHaveAttribute('data-copy-failed'))
    await waitFor(() => expect(c.getByRole('status')).toHaveTextContent('Could not copy the message'))

    await userEvent.unhover(c.getByRole('button', {name: 'Copy failed'}))
    const more = c.getByRole('button', {name: 'More message actions'})
    await userEvent.hover(more)
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent('More message actions'))

    await userEvent.click(more)
    await waitFor(() => expect(page.getByRole('menuitem', {name: 'Export as Markdown'})).toBeVisible())

    await expect(c.getByRole('button', {name: 'Refresh'})).toBeInTheDocument()
  },
}
