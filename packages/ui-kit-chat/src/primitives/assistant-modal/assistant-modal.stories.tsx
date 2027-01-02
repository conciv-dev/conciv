import {type JSX} from 'solid-js'
import {createChat} from '@conciv/client/solid'
import {AssistantModal} from './assistant-modal.js'
import {ChatProvider} from '../../store/chat-context.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {createTextChunks, storyConnection} from '@internal/test-utils'

const meta: Meta = {title: 'ui-kit-chat/primitives/AssistantModal'}
export default meta
type Story = StoryObj

export const TriggerOpensPanel: Story = {
  render: () => (
    <AssistantModal.Root>
      <AssistantModal.Trigger class="color-inverted rounded-pill bg-primary size-10">AI</AssistantModal.Trigger>
      <AssistantModal.Content class="p-3 w-2xs" aria-label="Assistant">
        <div class="text-[0.8125rem] color-base">The chat panel lives here.</div>
      </AssistantModal.Content>
    </AssistantModal.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(c.getByText('AI'))
    const surface = await page.findByRole('dialog', {name: 'Assistant'})
    await waitFor(() => expect(within(surface).getByText('The chat panel lives here.')).toBeVisible())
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
          <AssistantModal.Trigger class="color-inverted rounded-pill bg-primary size-10">AI</AssistantModal.Trigger>
          <AssistantModal.Content class="p-3 w-2xs" aria-label="Assistant">
            <div class="text-[0.8125rem] color-base">Panel opened by the run.</div>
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
    const page = within(canvasElement.ownerDocument.body)

    await expect(page.getByText('Panel opened by the run.')).not.toBeVisible()
    await userEvent.click(c.getByText('start run'))

    await waitFor(() => expect(page.getByText('Panel opened by the run.')).toBeVisible())
  },
}
