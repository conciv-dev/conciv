import {untrack, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, fn, userEvent, waitFor, within} from 'storybook/test'
import type {ApprovalAsk} from '@conciv/types/chat-event-types'
import type {PermissionReply} from '@conciv/types/chat-types'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {PermissionStrip} from './permission-strip.js'

type StripArgs = {respond: (approvalId: string, reply: PermissionReply) => void}

const meta: Meta<StripArgs> = {title: 'conciv/pane/PermissionStrip', args: {respond: fn()}}
export default meta
type Story = StoryObj<StripArgs>

const BRANCHES = ['main', 'next', 'beta', 'rc']

function ask(index: number, always: boolean): ApprovalAsk {
  const branch = BRANCHES[index] ?? `branch-${index}`
  return {
    approvalId: `approval-${index + 1}`,
    toolCallId: `call-${index + 1}`,
    toolName: `release_ship ${branch}`,
    input: {branch},
    permission: {always},
  }
}

function asks(count: number, always: boolean): ApprovalAsk[] {
  return Array.from({length: count}, (_, index) => ask(index, always))
}

function nth(elements: HTMLElement[], index: number): HTMLElement {
  const element = elements[index]
  if (element === undefined) throw new Error(`no element at ${index}`)
  return element
}

function HostedStrip(props: {asks: ApprovalAsk[]; respond: StripArgs['respond']}): JSX.Element {
  const [host, setHost] = createStore({asks: untrack(() => props.asks)})
  const ctx: ToolViewCtx = {
    catalog: {loaded: () => true, meta: () => ({summary: 'Ships the branch to production.', mutating: true})},
    addResult: () => Promise.resolve(),
    respondApproval: (approvalId, reply) => {
      props.respond(approvalId, reply)
      setHost('asks', (waiting) => waiting.filter((entry) => entry.approvalId !== approvalId))
    },
  }
  return (
    <div class="container-size flex flex-col h-120 overflow-hidden border border-chat-line rounded-chat-sm bg-chat-bg">
      <p class="flex-1 min-h-0 p-3 text-chat-sm text-chat-text-2">The thread</p>
      <PermissionStrip asks={host.asks} ctx={ctx} />
      <p class="p-3 border-bs border-chat-line-soft text-chat-sm text-chat-text-3">Message the conciv agent</p>
    </div>
  )
}

export const OneAsk: Story = {
  render: (args) => <HostedStrip asks={asks(1, true)} respond={args.respond} />,
  play: async ({canvasElement, args}) => {
    const canvas = within(canvasElement)
    const card = canvas.getByRole('group', {name: 'Permission request'})
    await expect(within(card).getByText('release_ship main')).toBeVisible()
    await expect(within(card).getByText('Ships the branch to production.')).toBeVisible()
    await expect(within(card).getByRole('button', {name: 'Allow once'})).toBeVisible()
    await expect(within(card).getByRole('button', {name: 'Allow always'})).toBeVisible()
    await expect(within(card).getByRole('button', {name: 'Deny'})).toBeVisible()
    await userEvent.click(within(card).getByRole('button', {name: 'Allow once'}))
    await expect(args.respond).toHaveBeenCalledWith('approval-1', 'once')
    await waitFor(() => expect(canvas.queryByRole('list', {name: 'Permission requests'})).toBeNull())
    await expect(canvas.getByText('Message the conciv agent')).toBeVisible()
  },
}

export const SeveralAsks: Story = {
  render: (args) => <HostedStrip asks={asks(4, false)} respond={args.respond} />,
  play: async ({canvasElement, args}) => {
    const canvas = within(canvasElement)
    const cards = canvas.getAllByRole('group', {name: 'Permission request'})
    await expect(cards).toHaveLength(4)
    await expect(canvas.queryByRole('button', {name: 'Allow always'})).toBeNull()
    await expect(canvas.getByText('Message the conciv agent')).toBeVisible()
    await userEvent.click(canvas.getByText('release_ship main'))
    await expect(nth(cards, 0)).toHaveFocus()
    await userEvent.keyboard('{Tab}'.repeat(9))
    await expect(nth(cards, 3)).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect(args.respond).toHaveBeenCalledWith('approval-4', 'reject')
    await waitFor(() => expect(canvas.getAllByRole('group', {name: 'Permission request'})).toHaveLength(3))
    await userEvent.click(canvas.getByText('release_ship main'))
    await expect(nth(cards, 0)).toHaveFocus()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    await expect(args.respond).toHaveBeenCalledWith('approval-1', 'once')
    await waitFor(() => expect(canvas.getAllByRole('group', {name: 'Permission request'})).toHaveLength(2))
  },
}

export const HostDropsAnsweredAsks: Story = {
  render: (args) => <HostedStrip asks={asks(2, true)} respond={args.respond} />,
  play: async ({canvasElement, args}) => {
    const canvas = within(canvasElement)
    const list = canvas.getByRole('list', {name: 'Permission requests'})
    await userEvent.click(nth(within(list).getAllByRole('button', {name: 'Deny'}), 0))
    await expect(args.respond).toHaveBeenCalledWith('approval-1', 'reject')
    await waitFor(() => expect(canvas.getAllByRole('group', {name: 'Permission request'})).toHaveLength(1))
    await expect(canvas.getByText('release_ship next')).toBeVisible()
    await waitFor(() => expect(canvas.queryByText('release_ship main')).toBeNull())
    await userEvent.click(canvas.getByRole('button', {name: 'Allow always'}))
    await expect(args.respond).toHaveBeenCalledWith('approval-2', 'always')
    await waitFor(() => expect(canvas.queryByRole('list', {name: 'Permission requests'})).toBeNull())
    await expect(canvas.queryByRole('group', {name: 'Permission request'})).toBeNull()
  },
}
