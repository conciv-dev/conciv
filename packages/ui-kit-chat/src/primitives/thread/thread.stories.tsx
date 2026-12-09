import {createSignal, onMount, untrack, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {createChat, type Chat} from '@conciv/client/chat'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import {ChatProvider} from '../../store/chat-context.js'
import {
  storyConnection,
  createTextChunks,
  createReasoningChunks,
  createToolCallChunks,
  type StoryConnectionOptions,
} from '@internal/test-utils'
import {Thread} from './thread.js'
import {Message} from '../message/message.js'
import {Suggestion, type SuggestionData} from '../suggestion/suggestion.js'

const meta: Meta = {title: 'ui-kit-chat/primitives/Thread'}
export default meta
type Story = StoryObj

function FallbackTool(props: ToolCardProps): JSX.Element {
  return (
    <div class="text-[0.6875rem] text-chat-text-2 px-2 py-1 border border-chat-line rounded-chat-surface-sm">
      tool {props.part.name} → {props.result?.content ? String(props.result.content) : '…'}
    </div>
  )
}

function UserMessage(): JSX.Element {
  return (
    <Message.Root class="max-w-[80%] text-chat-on-accent px-3 py-1.5 rounded-chat-surface-md bg-chat-accent self-end">
      <Message.Parts />
    </Message.Root>
  )
}

function AssistantMessage(): JSX.Element {
  return (
    <Message.Root class="text-chat-text flex flex-col gap-1 max-w-full self-start">
      <Message.Parts components={{tools: {Fallback: FallbackTool}}} />
      <Message.Error />
    </Message.Root>
  )
}

function ThreadHarness(props: {options: StoryConnectionOptions; expose: (chat: Chat) => void}): JSX.Element {
  const chat = createChat({threadId: 'thread', connection: storyConnection(untrack(() => props.options))})
  onMount(() => props.expose(chat))
  return (
    <ChatProvider chat={chat}>
      <Thread.Root class="flex flex-col gap-2">
        <Thread.Viewport
          class="flex flex-col gap-2 max-h-80 overflow-y-auto focus-visible:outline-focus focus-visible:-outline-offset-2"
          role="region"
          aria-label="Messages"
          tabIndex={0}
        >
          <Thread.Empty>
            <div class="text-[0.8125rem] text-chat-text-3">Ask anything to begin.</div>
          </Thread.Empty>
          <Thread.Messages components={{UserMessage, AssistantMessage}} />
        </Thread.Viewport>
      </Thread.Root>
    </ChatProvider>
  )
}

export const StreamsAFullTurn: Story = {
  render: () => {
    const [chat, setChat] = createSignal<Chat>()
    const options: StoryConnectionOptions = {
      chunks: [
        ...createReasoningChunks('Checking the handler'),
        ...createToolCallChunks('read', {path: 'app.ts'}, {result: 'ok'}),
        ...createTextChunks('Found it. Add the missing await.'),
      ],
      chunkDelay: 2,
    }
    return (
      <div>
        <button type="button" data-send onClick={() => void chat()?.sendMessage('why is it broken?')}>
          ask
        </button>
        <ThreadHarness options={options} expose={setChat} />
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('ask'))
    await waitFor(() => expect(c.getByText('why is it broken?')).toBeVisible())
    await waitFor(() => expect(c.getByText(/Found it\. Add the missing await\./)).toBeVisible(), {timeout: 4000})
    await waitFor(() => expect(c.getByText(/tool read/)).toBeVisible())
  },
}

export const EmptyState: Story = {
  render: () => <ThreadHarness options={{}} expose={() => {}} />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Ask anything to begin.')).toBeVisible()
  },
}

const STARTERS: SuggestionData[] = [
  {title: 'Explain', label: 'this error', prompt: 'Explain this error'},
  {title: 'Add a test', label: 'for the bug', prompt: 'Add a test for the bug'},
]

function StarterChip(): JSX.Element {
  return (
    <Suggestion.Trigger
      send
      class="text-[0.75rem] text-chat-text-2 px-2 py-1 border border-chat-line rounded-chat-surface-md flex gap-1"
    >
      <Suggestion.Title class="text-chat-text" />
      <Suggestion.Description />
    </Suggestion.Trigger>
  )
}

export const SuggestionsSendOnClick: Story = {
  render: () => {
    const chat = createChat({
      threadId: 'thread',
      connection: storyConnection({chunks: createTextChunks('On it.'), chunkDelay: 1}),
    })
    return (
      <ChatProvider chat={chat}>
        <Thread.Root class="flex flex-col gap-2">
          <Thread.Viewport class="flex flex-col gap-2">
            <Thread.Empty>
              <div class="flex gap-2">
                <Thread.Suggestions each={STARTERS} components={{Suggestion: StarterChip}} />
              </div>
            </Thread.Empty>
            <Thread.Messages components={{UserMessage, AssistantMessage}} />
          </Thread.Viewport>
        </Thread.Root>
      </ChatProvider>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('Explain'))
    await waitFor(() => expect(c.getByText('Explain this error')).toBeVisible())
    await waitFor(() => expect(c.getByText('On it.')).toBeVisible(), {timeout: 4000})
  },
}
