import {Thread} from './thread.js'
import {NowLine} from './now-line.js'
import {Composer} from './composer.js'
import {storyErrors} from '@conciv/errors'
import {type JSX, onMount, Show} from 'solid-js'
import {ToolCard} from '../tools/styled/tool-card.js'
import {ChatProvider} from '../store/chat-context.js'
import {type Chat, createChat} from '@conciv/client/solid'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import type {ToolCardEntry} from '../tools/primitives/define-toolkit.js'
import type {ChatMessage, ToolCallPart} from '@conciv/types/chat-message-types'
import {defaultGrouper, type GroupEntry, type Grouper, type GroupRenderProps} from '../store/grouping.js'
import {createReasoningChunks, createTextChunks, createToolCallChunks, storyConnection} from '@internal/test-utils'

const meta: Meta = {title: 'ui-kit-chat/styled/Thread'}
export default meta
type Story = StoryObj

const WIDE_ARGS = {command: `grep -rn "${'x'.repeat(160)}" packages/`}

function Welcome(): JSX.Element {
  return <div class="text-sm color-faint m-auto">Ask anything to begin.</div>
}

function ThreadApp(props: {expose: (chat: Chat) => void}): JSX.Element {
  const chat = createChat({
    threadId: 'thread',
    connection: storyConnection({
      chunks: [
        ...createReasoningChunks('Searching the codebase'),
        ...createToolCallChunks('shell', WIDE_ARGS, {result: 'no matches'}),
        ...createTextChunks('No matches: the symbol is unused and safe to delete.'),
      ],
      chunkDelay: 2,
    }),
  })
  onMount(() => props.expose(chat))
  return (
    <div class="rounded-xl bg-secondary h-sm w-sm overflow-hidden">
      <ChatProvider chat={chat}>
        <Thread>
          <Thread.Viewport>
            <Thread.Welcome>
              <Welcome />
            </Thread.Welcome>
            <Thread.Messages />
          </Thread.Viewport>
          <Thread.Composer>
            <Composer />
          </Thread.Composer>
        </Thread>
      </ChatProvider>
    </div>
  )
}

function play(): Story {
  return {
    render: () => {
      let chat: Chat | undefined
      return (
        <div>
          <button type="button" onClick={() => void chat?.sendMessage('search for the symbol')}>
            ask
          </button>
          <ThreadApp
            expose={(value) => {
              chat = value
            }}
          />
        </div>
      )
    },
    play: async ({canvasElement}) => {
      const c = within(canvasElement)
      await expect(c.getByText('Ask anything to begin.')).toBeVisible()
      await userEvent.click(c.getByText('ask'))
      await waitFor(() => expect(c.getByText('search for the symbol')).toBeVisible())
      const traceState = (): string | null =>
        c.getByText('1 shell').closest('button')?.getAttribute('data-state') ?? null
      await waitFor(() => expect(c.getByText(/No matches: the symbol is unused/)).toBeVisible(), {timeout: 5000})
      if (traceState() === null) throw storyErrors.ELEMENT_MISSING({element: 'trace header trigger'})

      await expect(traceState()).toBe('open')
      await expect(c.getByText('Called shell')).toBeVisible()

      await userEvent.click(c.getByText('1 shell'))
      await waitFor(() => expect(traceState()).toBe('closed'))
      await waitFor(() => expect(c.getByText('Called shell')).not.toBeVisible())
      await expect(c.getByText(/No matches: the symbol is unused/)).toBeVisible()
    },
  }
}

export const Neutral: Story = play()

function Divider(): JSX.Element {
  return (
    <div class="text-xs color-faint self-center" role="separator">
      New session
    </div>
  )
}

const renderDivider = (): JSX.Element => <Divider />

function SlotsApp(): JSX.Element {
  const chat = createChat({
    threadId: 'thread',
    connection: storyConnection({
      chunks: [...createTextChunks('On it.')],
      chunkDelay: 2,
    }),
  })
  return (
    <div class="rounded-xl bg-secondary h-sm w-sm overflow-hidden">
      <ChatProvider chat={chat}>
        <Thread>
          <Thread.Viewport>
            <Thread.Messages turnPrefix={renderDivider} />
            <NowLine title="Running pnpm test" onStop={() => chat.stop()} />
          </Thread.Viewport>
          <Thread.Composer>
            <Composer busy={<span class="text-cap-box text-xs color-faint">Compacting…</span>} />
          </Thread.Composer>
        </Thread>
      </ChatProvider>
    </div>
  )
}

const OLDER_REPLY = 'First reply, older.'
const LATEST_REPLY = 'Second reply, latest.'

function ShiftApp(): JSX.Element {
  const chat = createChat({threadId: 'thread', connection: storyConnection()})
  onMount(() =>
    chat.setMessages([
      {id: 'a1', role: 'assistant', parts: [{type: 'text', content: OLDER_REPLY}]},
      {id: 'u1', role: 'user', parts: [{type: 'text', content: 'and again'}]},
      {id: 'a2', role: 'assistant', parts: [{type: 'text', content: LATEST_REPLY}]},
    ]),
  )
  return (
    <div class="rounded-xl bg-secondary h-sm w-sm overflow-hidden">
      <ChatProvider chat={chat}>
        <Thread>
          <Thread.Viewport>
            <Thread.Messages />
          </Thread.Viewport>
          <Thread.Composer>
            <Composer />
          </Thread.Composer>
        </Thread>
      </ChatProvider>
    </div>
  )
}

function findAssistantMessage(node: HTMLElement): HTMLElement {
  const container = node.closest<HTMLElement>('[data-role="assistant"]')
  if (!container) throw storyErrors.ELEMENT_MISSING({element: 'assistant message container'})
  return container
}

async function restingOpacity(element: HTMLElement): Promise<void> {
  await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)))
}

export const PreviousTurnActionsRevealOnHover: Story = {
  render: () => <ShiftApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const assistantMessage = (text: string): HTMLElement => findAssistantMessage(c.getByText(text))
    const actionBar = (text: string): HTMLElement =>
      within(assistantMessage(text)).getByRole('toolbar', {name: 'Message actions'})
    const copyAction = (text: string): HTMLElement => within(assistantMessage(text)).getByRole('button', {name: 'Copy'})

    await waitFor(() => expect(actionBar(LATEST_REPLY)).not.toHaveAttribute('data-autohide'))
    await waitFor(() => expect(actionBar(OLDER_REPLY)).toHaveAttribute('data-autohide'))
    await restingOpacity(actionBar(LATEST_REPLY))
    await restingOpacity(actionBar(OLDER_REPLY))

    await userEvent.unhover(assistantMessage(OLDER_REPLY))
    await waitFor(() => expect(copyAction(OLDER_REPLY)).not.toBeVisible())
    await expect(copyAction(LATEST_REPLY)).toBeVisible()

    await userEvent.hover(assistantMessage(OLDER_REPLY))
    await waitFor(() => expect(copyAction(OLDER_REPLY)).toBeVisible())
    await expect(copyAction(LATEST_REPLY)).toBeVisible()

    await userEvent.unhover(assistantMessage(OLDER_REPLY))
    await waitFor(() => expect(copyAction(OLDER_REPLY)).not.toBeVisible())
    await expect(copyAction(LATEST_REPLY)).toBeVisible()
  },
}

export const Slots: Story = {
  render: () => <SlotsApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByText('Running pnpm test')).toBeVisible())
    await waitFor(() => expect(c.getByText('Compacting…')).toBeVisible())
  },
}

const OUTSIDE_CARD_KEY = 'group-story-page'
const OUTSIDE_CLIENT = {origin: 'hub', client: 'Claude Code'}

function outsideCall(id: string, name: string, run: string): ToolCallPart {
  return {
    type: 'tool-call',
    id,
    name,
    arguments: '{}',
    input: {},
    state: 'input-complete',
    metadata: {conciv: {...OUTSIDE_CLIENT, run}},
  }
}

function outsideTurn(id: string, name: string, run: string): ChatMessage {
  return {
    id: `call-${id}`,
    role: 'assistant',
    parts: [outsideCall(id, name, run), {type: 'tool-result', toolCallId: id, content: '{}', state: 'complete'}],
  }
}

const CONFIRM_CARD: ToolCardEntry = {
  names: ['confirm_ui'],
  render: () => <span>Confirm card</span>,
  hasEmbeddedBody: () => true,
  display: 'standalone',
}

const OUTSIDE_CARD_MESSAGES: ChatMessage[] = [
  {id: 'u1', role: 'user', parts: [{type: 'text', content: 'click the counter'}]},
  {
    id: 'a1',
    role: 'assistant',
    parts: [
      {type: 'text', content: 'Asking first.'},
      {type: 'tool-call', id: 'k1', name: 'confirm_ui', arguments: '{}', input: {}, state: 'input-complete'},
      {type: 'tool-result', toolCallId: 'k1', content: '{}', state: 'complete'},
    ],
  },
  outsideTurn('c1', 'page_click', 'r1'),
  {id: 'u2', role: 'user', parts: [{type: 'text', content: 'again, after a check'}]},
  outsideTurn('c4', 'page_click', 'r4'),
  outsideTurn('c5', 'page_click', 'r5'),
  outsideTurn('c2', 'shell', 'r2'),
  outsideTurn('c6', 'shell', 'r6'),
  outsideTurn('c3', 'page_click', 'r3'),
]

const groupPageClicks: Grouper = (parts, context) =>
  defaultGrouper(parts, context).map((path, index) => {
    const part = parts[index]
    const call =
      part?.type === 'tool-result'
        ? parts.find((item) => item.type === 'tool-call' && item.id === part.toolCallId)
        : part
    return call?.type === 'tool-call' && call.name === 'page_click' ? [OUTSIDE_CARD_KEY] : path
  })

function StoryPageCard(props: GroupRenderProps): JSX.Element {
  const call = (): ToolCallPart | undefined =>
    props.parts().find((part): part is ToolCallPart => part.type === 'tool-call' && part.name === 'page_click')
  return (
    <Show when={call()}>
      {(click) => (
        <ToolCard title="Clicked the counter" part={click()} result={props.resultFor(click().id)} folded>
          {props.children}
        </ToolCard>
      )}
    </Show>
  )
}

const OUTSIDE_CARD_ENTRIES: GroupEntry[] = [{key: OUTSIDE_CARD_KEY, render: StoryPageCard}]

function OutsideCardApp(): JSX.Element {
  const chat = createChat({threadId: 'thread', connection: storyConnection()})
  onMount(() => chat.setMessages(OUTSIDE_CARD_MESSAGES))
  return (
    <div class="rounded-lg bg-base h-md w-sm overflow-hidden">
      <ChatProvider chat={chat}>
        <Thread>
          <Thread.Viewport>
            <Thread.Messages
              tools={[CONFIRM_CARD]}
              grouping={{grouper: groupPageClicks, context: {toolEntries: [CONFIRM_CARD]}}}
              groupEntries={OUTSIDE_CARD_ENTRIES}
            />
          </Thread.Viewport>
        </Thread>
      </ChatProvider>
    </div>
  )
}

export const OutsideCardTurn: Story = {
  render: () => <OutsideCardApp />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getAllByText('Clicked the counter')).toHaveLength(4))
  },
}
