import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {DiscoveredApisCard} from './discovered-apis-card.js'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {INERT_ADD_RESULT, INERT_TOOL_CTX} from '@conciv/ui-kit-chat/tools'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'

const meta: Meta = {title: 'ui-kit-chat-tools/styled/tools/DiscoveredApisCard'}
export default meta
type Story = StoryObj

function part(state: ToolCallPart['state'] = 'complete'): ToolCallPart {
  return {
    type: 'tool-call',
    id: 'd1',
    name: 'discover_tools',
    arguments: JSON.stringify({toolNames: ['external_canvas_draw']}),
    state,
  }
}

function result(payload: object): ToolResultPart {
  return {type: 'tool-result', toolCallId: 'd1', content: JSON.stringify(payload), state: 'complete'}
}

const oneResult = result({
  tools: [
    {
      name: 'external_canvas_draw',
      description: 'Draw elements onto the agent draft.',
      typeStub: 'declare function external_canvas_draw(input: {elements: Skeleton[]}): Promise<{ids: string[]}>',
    },
  ],
})

const manyResult = result({
  tools: [
    {
      name: 'external_canvas_draw',
      description: 'Draw elements onto the agent draft.',
      typeStub: 'declare function external_canvas_draw(input: {elements: Skeleton[]}): Promise<{ids: string[]}>',
    },
    {
      name: 'external_canvas_read',
      description: 'Read the current canvas.',
      typeStub: 'declare function external_canvas_read(): Promise<{elements: Skeleton[]}>',
    },
  ],
})

const errorsResult = result({tools: [], errors: ["Unknown tool: 'canvas_zap'"]})

const emptyResult = result({tools: []})

function fenceText(group: HTMLElement): string {
  return group.querySelector('diffs-container')?.shadowRoot?.textContent ?? ''
}

function frame(child: JSX.Element): JSX.Element {
  return <div class="font-sans p-4 bg-secondary w-[34rem]">{child}</div>
}

export const Discovered: Story = {
  render: () =>
    frame(<DiscoveredApisCard part={part()} result={oneResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Discovered 1 capability')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: /Discovered/}))
    await waitFor(() => expect(c.getAllByText('external_canvas_draw').length).toBeGreaterThan(0))
    await waitFor(() => expect(fenceText(c.getByRole('group', {name: 'ts'}))).toContain('Promise<{ids: string[]}>'))
    await expect(c.getByLabelText('complete')).toBeInTheDocument()
  },
}

export const Many: Story = {
  render: () =>
    frame(<DiscoveredApisCard part={part()} result={manyResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Discovered 2 capabilities')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: /Discovered/}))
    await waitFor(() => expect(c.getAllByText('Read the current canvas.').length).toBeGreaterThan(0))
  },
}

export const Unknown: Story = {
  render: () =>
    frame(<DiscoveredApisCard part={part()} result={errorsResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Discovered 0 capabilities')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: /Discovered/}))
    await waitFor(() => expect(c.getAllByText("Unknown tool: 'canvas_zap'").length).toBeGreaterThan(0))
    await expect(c.queryByText('no APIs returned')).not.toBeInTheDocument()
  },
}

export const Empty: Story = {
  render: () =>
    frame(<DiscoveredApisCard part={part()} result={emptyResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Discovered 0 capabilities')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: /Discovered/}))
    await waitFor(() => expect(c.getByText('no APIs returned')).toBeVisible())
  },
}

export const Unrecognized: Story = {
  render: () =>
    frame(
      <DiscoveredApisCard
        part={part()}
        result={result({unexpected: true})}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('Discovered capabilities')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: /Discovered capabilities/}))
    await waitFor(() => expect(c.getByText('no APIs returned')).toBeVisible())
  },
}

export const Waiting: Story = {
  render: () =>
    frame(
      <DiscoveredApisCard
        part={part('input-complete')}
        result={undefined}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', {name: /Discovered capabilities/}))
    await waitFor(() => expect(c.getByText('waiting for the signatures')).toBeVisible())
    await expect(c.queryByText('no APIs returned')).not.toBeInTheDocument()
  },
}

export const Terminal: Story = {
  render: () =>
    frame(<DiscoveredApisCard part={part()} result={manyResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
}
