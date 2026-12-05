import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within} from 'storybook/test'
import {Anchor} from './anchor.js'
import {ClipboardCopyButton} from './clipboard-copy-button.js'
import {DataList} from './data-list.js'

const meta: Meta = {title: 'ui-kit-system/DataList'}
export default meta
type Story = StoryObj

const RUN_ID = 'run_01JD8X4Q2M7'

function Facts(props: {orientation: 'horizontal' | 'vertical'}) {
  return (
    <div class="w-100">
      <DataList.Root orientation={props.orientation}>
        <DataList.Item>
          <DataList.ItemLabel>Run</DataList.ItemLabel>
          <DataList.ItemValue class="font-chat-mono">
            <span>{RUN_ID}</span>
            <ClipboardCopyButton text={RUN_ID} tooltips={{idle: 'Copy run id'}} class="size-6" />
          </DataList.ItemValue>
        </DataList.Item>
        <DataList.Item>
          <DataList.ItemLabel>Session</DataList.ItemLabel>
          <DataList.ItemValue>
            <Anchor href="#session" class="text-chat-accent-link underline underline-offset-2">
              Fix the checkout total
            </Anchor>
          </DataList.ItemValue>
        </DataList.Item>
        <DataList.Item>
          <DataList.ItemLabel>Model</DataList.ItemLabel>
          <DataList.ItemValue>claude-sonnet</DataList.ItemValue>
        </DataList.Item>
      </DataList.Root>
    </div>
  )
}

async function readFacts(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  await expect(canvas.getAllByRole('term')).toHaveLength(3)
  await expect(canvas.getByText('Run')).toBeVisible()
  await expect(canvas.getByText(RUN_ID)).toBeVisible()
  await expect(canvas.getByRole('button', {name: 'Copy run id'})).toBeVisible()
  await expect(canvas.getByRole('link', {name: 'Fix the checkout total'})).toHaveAttribute('href', '#session')
  await expect(canvas.getByText('claude-sonnet')).toBeVisible()
}

export const Horizontal: Story = {
  render: () => <Facts orientation="horizontal" />,
  play: ({canvasElement}) => readFacts(canvasElement),
}

export const Vertical: Story = {
  render: () => <Facts orientation="vertical" />,
  play: ({canvasElement}) => readFacts(canvasElement),
}
