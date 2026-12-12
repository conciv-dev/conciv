import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {createChat} from '@conciv/client/chat'
import {ChatProvider} from '../../store/chat-context.js'
import {storyConnection, createTextChunks} from '@internal/test-utils'
import {AssistantModal} from './assistant-modal.js'

const meta: Meta = {title: 'ui-kit-chat/primitives/AssistantModal'}
export default meta
type Story = StoryObj

const TRIGGER = 'color-inverted rounded-pill bg-primary size-10'
const CONTENT = 'p-3 w-72'
const PANEL_TEXT = 'text-sm color-base'

export const TriggerOpensPanel: Story = {
  render: () => (
    <AssistantModal.Root>
      <AssistantModal.Trigger class={TRIGGER}>AI</AssistantModal.Trigger>
      <AssistantModal.Content class={CONTENT} aria-label="Assistant">
        <div class={PANEL_TEXT}>The chat panel lives here.</div>
      </AssistantModal.Content>
    </AssistantModal.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('AI'))
    await waitFor(() => expect(c.getByText('The chat panel lives here.')).toBeVisible())
  },
}

function RunStartFrame(): JSX.Element {
  const chat = createChat({
    threadId: 'assistant-modal',
    connection: storyConnection({chunks: createTextChunks('Working on it.'), chunkDelay: 5}),
  })
  return (
    <ChatProvider chat={chat}>
      <div class="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => void chat.sendMessage('go')}>
          start run
        </button>
        <AssistantModal.Root openOnRunStart>
          <AssistantModal.Trigger class={TRIGGER}>AI</AssistantModal.Trigger>
          <AssistantModal.Content class={CONTENT} aria-label="Assistant">
            <div class={PANEL_TEXT}>Panel opened by the run.</div>
          </AssistantModal.Content>
        </AssistantModal.Root>
      </div>
    </ChatProvider>
  )
}

export const OpensOnRunStart: Story = {
  render: () => <RunStartFrame />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)

    await expect(c.getByText('Panel opened by the run.')).not.toBeVisible()
    await userEvent.click(c.getByText('start run'))

    await waitFor(() => expect(c.getByText('Panel opened by the run.')).toBeVisible())
  },
}
