import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {INERT_ADD_RESULT, INERT_TOOL_CTX} from '@conciv/ui-kit-chat/tools'
import {BashCard} from './bash-card.js'

const meta: Meta = {title: 'ui-kit-chat-tools/styled/tools/BashCard'}
export default meta
type Story = StoryObj

function part(args: Record<string, unknown>, state: ToolCallPart['state'] = 'complete'): ToolCallPart {
  return {type: 'tool-call', id: 'b1', name: 'bash', arguments: JSON.stringify(args), state}
}
function result(payload: object, state: ToolResultPart['state'] = 'complete'): ToolResultPart {
  return {type: 'tool-result', toolCallId: 'b1', content: JSON.stringify(payload), state}
}

function frame(child: JSX.Element): JSX.Element {
  return <div class="font-sans p-4 bg-secondary w-[34rem]">{child}</div>
}

async function codeText(root: HTMLElement): Promise<string> {
  return Array.from(root.querySelectorAll('diffs-container'))
    .map((host) => host.shadowRoot?.textContent ?? '')
    .join('\n')
}

export const Complete: Story = {
  render: () =>
    frame(
      <BashCard
        part={part({command: 'pnpm test', description: 'Run the unit tests'})}
        result={result({stdout: '✓ 42 passed\n✓ all green', exitCode: 0})}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('bash')).toBeVisible()
    await expect(c.getByText('Run the unit tests')).toBeVisible()
    await userEvent.click(c.getByRole('button'))
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('42 passed'), {timeout: 5000})
    await expect(within(c.getByRole('group', {name: 'Output'})).getByText('pnpm test')).toBeVisible()
    await expect(c.getByRole('group', {name: 'Output'})).not.toHaveTextContent(/\d+ lines/)
  },
}

const LONG_COMMAND =
  'sqlite3 -readonly "$HOME/Library/Application Support/conciv/home.db" "select id, integration_id, label, active from credentials order by id"'

export const Error: Story = {
  render: () =>
    frame(
      <BashCard
        part={part({command: LONG_COMMAND})}
        result={result({stdout: '', stderr: 'error TS2345: type mismatch', exitCode: 1})}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const page = within(canvasElement.ownerDocument.body)
    const [subtitle] = within(canvasElement).getAllByText(LONG_COMMAND)
    if (subtitle === undefined) throw new globalThis.Error('the bash card shows no command')
    await userEvent.hover(subtitle)
    await expect(await page.findByRole('tooltip')).toHaveTextContent(LONG_COMMAND)
  },
}

export const Running: Story = {
  render: () =>
    frame(
      <BashCard
        part={part({command: 'sleep 5'}, 'input-complete')}
        result={undefined}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
}

const ANSI_STDOUT = '\x1b[32m✓ passed\x1b[0m\n\x1b[31m✗ failed\x1b[0m\n\x1b[1;34mINFO\x1b[0m building...'

export const AnsiOutput: Story = {
  render: () =>
    frame(
      <BashCard
        part={part({command: 'pnpm test'})}
        result={result({stdout: ANSI_STDOUT, exitCode: 0})}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('passed'), {timeout: 5000})
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('building'))
  },
}

const LONG_STDOUT = Array.from({length: 60}, (_, index) => `line ${index + 1}`).join('\n')

const PAST_THE_LAST_LINE = 10_000

export const LongOutput: Story = {
  render: () =>
    frame(
      <BashCard
        part={part({command: 'seq 60', description: 'Print sixty lines'})}
        result={result({stdout: LONG_STDOUT, exitCode: 0})}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('line 60'), {timeout: 5000})
    await expect(c.getByRole('group', {name: 'Output'})).toHaveTextContent('60 lines')
    await expect(c.queryByRole('button', {name: /^\d+ more lines?$/})).not.toBeInTheDocument()
    await expect(c.queryByRole('button', {name: 'Show less'})).not.toBeInTheDocument()
    const viewport = c.getByRole('group', {name: 'Output code'})
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- a reader scrolling a capped log is the subject: the cap is a class on the viewport and nothing in the product measures this block, so the one honest proof that it really caps is that the log starts at its top and moves when a reader drags it past the last line
    await expect(viewport.scrollTop).toBe(0)
    await expect(viewport).toHaveAttribute('data-code-capped')
    viewport.scrollTop = PAST_THE_LAST_LINE
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- a reader scrolling a capped log is the subject: the cap is a class on the viewport and nothing in the product measures this block, so the one honest proof that it really caps is that the log starts at its top and moves when a reader drags it past the last line
    await expect(viewport.scrollTop).toBeGreaterThan(0)
  },
}
