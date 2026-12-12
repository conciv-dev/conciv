import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, waitFor, within, userEvent} from 'storybook/test'
import type {JSX} from 'solid-js'
import type {ChatPart, ToolCallPart, ChatMessage} from '@conciv/types/chat-message-types'
import {STORY_CHAT_FRAME} from '../story-classes.fixtures.js'
import {Activity} from './activity.js'

const meta: Meta = {title: 'ui-kit-chat/styled/Activity'}
export default meta
type Story = StoryObj

function user(id: string, text: string): ChatMessage {
  return {id, role: 'user', parts: [{type: 'text', content: text}]}
}

function assistant(id: string, parts: ChatPart[]): ChatMessage {
  return {id, role: 'assistant', parts}
}

function call(id: string, name: string, state: ToolCallPart['state']): ChatPart {
  return {type: 'tool-call', id, name, arguments: '{}', state}
}

function result(toolCallId: string, state: 'complete' | 'error'): ChatPart {
  return {type: 'tool-result', toolCallId, content: 'ok', state}
}

const label = (part: ToolCallPart): string => part.name.replace(/^mcp__.+?__/, '').replaceAll('_', ' ')

function frame(children: JSX.Element): JSX.Element {
  return <div class={`${STORY_CHAT_FRAME} flex flex-col h-96 w-96`}>{children}</div>
}

const settledMessages: ChatMessage[] = [
  user('u1', 'please draw an eagle'),
  assistant('a1', [
    {type: 'thinking', content: 'Sketch style, layered SVG paths.'},
    call('t1', 'mcp__tanstack__canvas_svg', 'complete'),
    result('t1', 'complete'),
    call('t2', 'mcp__tanstack__canvas_commit', 'complete'),
    {type: 'text', content: 'Eagle drawn, committed to canvas.'},
  ]),
  assistant('a2', [result('t2', 'complete')]),
]

export const SettledTurn: Story = {
  render: () =>
    frame(
      <Activity.Root messages={settledMessages} label={label}>
        <Activity.Timeline />
      </Activity.Root>,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByText('please draw an eagle')).toBeVisible())
    await expect(c.getByText('Eagle drawn, committed to canvas.')).toBeVisible()
    const trigger = c.getByRole('button', {name: '3 steps'})
    await expect(trigger).toBeVisible()
    await userEvent.click(trigger)
    await waitFor(() => expect(c.getByRole('button', {name: 'canvas svg'})).toBeVisible())
    await expect(c.getByRole('button', {name: 'canvas commit'})).toBeVisible()
    await expect(c.getByRole('button', {name: 'Reasoning'})).toBeVisible()
    await expect(c.queryByRole('button', {name: '0 steps'})).toBeNull()
  },
}

const liveMessages: ChatMessage[] = [
  user('u1', 'please draw an eagle'),
  assistant('a1', [
    call('t1', 'mcp__tanstack__canvas_svg', 'complete'),
    result('t1', 'complete'),
    call('t2', 'mcp__tanstack__canvas_preview', 'input-complete'),
  ]),
]

export const LiveTurn: Story = {
  render: () =>
    frame(
      <Activity.Root messages={liveMessages} live label={label}>
        <Activity.Timeline />
      </Activity.Root>,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByRole('button', {name: 'canvas svg'})).toBeVisible())
    await waitFor(() => expect(c.getAllByRole('button', {name: 'canvas preview'})).toHaveLength(2))
  },
}

function subCall(id: string, name: string, parent: string, state: ToolCallPart['state']): ChatPart {
  const part: ToolCallPart & {metadata?: {parentToolCallId?: string}} = {
    type: 'tool-call',
    id,
    name,
    arguments: '{}',
    state,
    metadata: {parentToolCallId: parent},
  }
  return part
}

const nestedMessages: ChatMessage[] = [
  user('u1', 'draw and commit via script'),
  assistant('a1', [
    call('p1', 'execute_typescript', 'complete'),
    subCall('c1', 'canvas_svg', 'p1', 'complete'),
    result('c1', 'complete'),
    subCall('c2', 'canvas_commit', 'p1', 'complete'),
    result('c2', 'complete'),
    result('p1', 'complete'),
    {type: 'text', content: 'Script ran.'},
  ]),
]

export const NestedSubCalls: Story = {
  render: () =>
    frame(
      <Activity.Root messages={nestedMessages} label={label}>
        <Activity.Timeline />
      </Activity.Root>,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const chain = await waitFor(() => c.getByRole('button', {name: '1 step'}))
    await userEvent.click(chain)
    const parent = await waitFor(() => c.getByRole('button', {name: 'execute typescript'}))
    await expect(c.queryByRole('button', {name: 'canvas svg'})).toBeNull()
    await userEvent.click(parent)
    const group = await waitFor(() => c.getByRole('button', {name: '2 tool calls'}))
    await userEvent.click(group)
    await waitFor(() => expect(c.getByRole('button', {name: 'canvas svg'})).toBeVisible())
    await expect(c.getByRole('button', {name: 'canvas commit'})).toBeVisible()
  },
}

export const ErrorStep: Story = {
  render: () =>
    frame(
      <Activity.Root
        messages={[
          user('u1', 'run the tests'),
          assistant('a1', [
            call('t1', 'Bash', 'complete'),
            result('t1', 'error'),
            {type: 'text', content: 'Tests failed.'},
          ]),
        ]}
        label={label}
      >
        <Activity.Timeline />
      </Activity.Root>,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = await waitFor(() => c.getByRole('button', {name: '1 step'}))
    await userEvent.click(trigger)
    await waitFor(() => expect(c.getByRole('button', {name: 'Bash'})).toBeVisible())
  },
}
