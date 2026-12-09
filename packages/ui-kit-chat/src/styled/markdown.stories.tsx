import {createSignal, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {Markdown, MarkdownProvider} from './markdown.js'

const meta: Meta = {title: 'ui-kit-chat/styled/Markdown'}
export default meta
type Story = StoryObj

const RAMP = [
  '## Scaffolded the panel',
  '',
  'It was scaling by a cached ratio. I now read `devicePixelRatio` on every resize and reset the transform before each paint, so it stays **sharp at 1x, 2x and fractional** scaling.',
  '',
  '### Files it touched',
  '',
  '- `FrameBackdrop.tsx` keeps the existing theme override',
  '- `PigCanvas.tsx` is a **standalone** component',
].join('\n')

function frame(child: JSX.Element): JSX.Element {
  return (
    <div class="w-[26rem] [background:var(--chat-bg)] [color:var(--chat-text)] [font-family:var(--chat-font)] p-4">
      {child}
    </div>
  )
}

export const ProseRamp: Story = {
  render: () => frame(<Markdown content={RAMP} />),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('heading', {name: 'Scaffolded the panel'})).toBeVisible())
    await waitFor(() => expect(canvas.getByRole('heading', {name: 'Files it touched'})).toBeVisible())
    await waitFor(() => expect(canvas.getByText('devicePixelRatio')).toBeVisible())
  },
}

const PROVIDED = [
  'The chart reads `src/sales.ts`.',
  '',
  '```chart',
  'sales by month',
  '```',
  '',
  '```chart',
  'a chart the provider declines',
  '```',
].join('\n')

const CONTENT_OFF = [
  'Below `codeBlocks={false}` the same fence stays code:',
  '',
  '```chart',
  'sales by month',
  '```',
].join('\n')

const chartBlocks = {
  current: () => ({render: new Set(['chart']), actions: new Set<string>()}),
  render: (target: HTMLElement, block: {code: string}) => {
    if (block.code !== 'sales by month') return undefined
    const figure = document.createElement('figure')
    figure.setAttribute('aria-label', 'Chart')
    figure.textContent = `Chart of ${block.code}`
    target.append(figure)
    return () => figure.remove()
  },
  actions: () => [],
}

function fenceText(group: HTMLElement): string {
  return group.querySelector('diffs-container')?.shadowRoot?.textContent ?? ''
}

const ignoreFailure = (): void => undefined

function ProvidedDemo(): JSX.Element {
  const [opened, setOpened] = createSignal('Nothing opened')
  return frame(
    <MarkdownProvider
      failed={ignoreFailure}
      openLocalFile={(path) => setOpened(`Opened ${path}`)}
      localFileExists={(path) => path === 'src/sales.ts'}
      codeBlocks={chartBlocks}
    >
      <section aria-label="Content on">
        <Markdown content={PROVIDED} />
      </section>
      <MarkdownProvider codeBlocks={false} failed={ignoreFailure}>
        <section aria-label="Content off">
          <Markdown content={CONTENT_OFF} />
        </section>
      </MarkdownProvider>
      <output aria-label="Opened file">{opened()}</output>
    </MarkdownProvider>,
  )
}

export const WithProvider: Story = {
  render: () => <ProvidedDemo />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const contentOn = within(canvas.getByRole('region', {name: 'Content on'}))
    const contentOff = within(canvas.getByRole('region', {name: 'Content off'}))
    await waitFor(() =>
      expect(contentOn.getByRole('figure', {name: 'Chart'})).toHaveTextContent('Chart of sales by month'),
    )
    await waitFor(() =>
      expect(fenceText(contentOn.getByRole('group', {name: 'chart'}))).toContain('a chart the provider declines'),
    )
    await waitFor(() => expect(fenceText(contentOff.getByRole('group', {name: 'chart'}))).toContain('sales by month'))
    await expect(contentOff.queryByRole('figure', {name: 'Chart'})).toBeNull()
    await userEvent.click(canvas.getByRole('link', {name: 'src/sales.ts'}))
    await expect(canvas.getByRole('status', {name: 'Opened file'})).toHaveTextContent('Opened src/sales.ts')
  },
}

const TS_FENCE = ['```ts', 'const total = orders.reduce((sum, order) => sum + order.price, 0)', '```'].join('\n')

const decliningBlocks = {
  current: () => ({render: new Set(['ts']), actions: new Set<string>()}),
  render: () => undefined,
  actions: () => [],
}

export const DeclinedClaimedFence: Story = {
  render: () =>
    frame(
      <>
        <MarkdownProvider codeBlocks={decliningBlocks} failed={ignoreFailure}>
          <section aria-label="Claimed and declined">
            <Markdown content={TS_FENCE} />
          </section>
        </MarkdownProvider>
        <section aria-label="Unclaimed">
          <Markdown content={TS_FENCE} />
        </section>
      </>,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const declined = within(canvas.getByRole('region', {name: 'Claimed and declined'}))
    const unclaimed = within(canvas.getByRole('region', {name: 'Unclaimed'}))
    await waitFor(() => expect(unclaimed.getByRole('group', {name: 'ts'})).toBeVisible())
    await waitFor(() => expect(declined.getByRole('group', {name: 'ts'})).toBeVisible())
    await waitFor(() => expect(unclaimed.getByRole('button', {name: 'Copy'})).toBeVisible())
    await waitFor(() => expect(declined.getByRole('button', {name: 'Copy'})).toBeVisible())
  },
}
